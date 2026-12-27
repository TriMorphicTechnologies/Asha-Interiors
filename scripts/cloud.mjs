import {timingSafeEqual} from 'node:crypto';
import {geolocation} from '@vercel/functions';
import {createClient} from '@supabase/supabase-js';
import worker from '../dist/server/cloud.js';
import {createGmail} from './gmail.mjs';

const privateHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const refusal=(status,text,extra={})=>new Response(text,{status,headers:{...privateHeaders,...extra}});

function storage(client) {
  const bucket=client.storage.from('asha-media');
  function validate(path) {
    if(!/^media\/[a-f0-9-]{36}\.(webp|jpg|png)$/.test(path))throw Error('Invalid image path');
  }
  function checked({data,error}) {
    if(error)throw Error('Storage request failed');
    return data;
  }
  const DB={async rpc(op,args={}) {
    const {data,error}=await client.rpc('asha_studio',{op,args});
    if(error)throw Error('Database request failed');
    return data;
  }};
  const BUCKET={
    async put(path,bytes,{httpMetadata}) {
      validate(path);
      checked(await bucket.upload(path,bytes,{upsert:false,contentType:httpMetadata.contentType}));
    },
    async get(path) {
      validate(path);
      const result=await bucket.download(path);
      const err=result.error;
      if(err && (Number(err.statusCode)===404 || Number(err.status)===404 ||
        ['NoSuchKey','not_found'].includes(err.code) || /object not found/i.test(err.message)))return null;
      const body=checked(result);
      const ext=path.split('.').pop();
      return {body,httpMetadata:{contentType:'image/'+(ext==='jpg'?'jpeg':ext)}};
    },
    async delete(path) {
      validate(path);
      checked(await bucket.remove([path]));
    }
  };
  return {DB,BUCKET};
}

// The platform may supply the original URL or the rewrite destination.
function routeUrl(req) {
  const url=new URL(req.url);
  if(url.pathname==='/api/site'){
    const route=url.searchParams.get('_asha');
    if(!route || !/^(home|admin|quotations|api\/(activity|quotations|admin\/[a-z-]+)|media\/[a-f0-9-]{36}\.(jpg|png|webp))$/.test(route))return null;
    url.pathname=route==='home'?'/':'/'+route;
  }
  url.searchParams.delete('_asha');
  return url;
}

export function createSite(env, {waitUntil, gmail=createGmail(), fetcher=globalThis.fetch}={}) {
  const {ADMIN_PASSWORD:password,STUDIO_KEY:key,SUPABASE_URL:project,SUPABASE_SECRET_KEY:secret}=env;
  if (!password || !/^[!-~]{20,256}$/.test(password) || !/^[a-f0-9]{64}$/i.test(key||'') ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(project||'') ||
      !secret || !/^(sb_secret_|eyJ)/.test(secret))throw Error('Missing server settings');
  const expected=Buffer.from('Basic '+Buffer.from('admin:'+password).toString('base64'));
  const client=createClient(project,secret,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:(resource,opts={})=>fetcher(resource,{...opts,redirect:'error',
      signal:opts.signal?AbortSignal.any([opts.signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)})}
  });
  const bindings=storage(client);
  const hostedDomain=env.VERCEL_PROJECT_PRODUCTION_URL||env.VERCEL_URL;
  const site=new URL(env.SITE_URL || (hostedDomain?'https://'+hostedDomain:'https://localhost'));
  if(site.protocol!=='https:' || site.username || site.password || site.pathname!=='/' || site.hash || site.search)
    throw Error('Invalid SITE_URL');
  return async incoming=>{
    const url=routeUrl(incoming);
    if(!url)return refusal(404,'Not found');
    const {method,headers}=incoming;
    if(!['GET','HEAD','POST'].includes(method))return refusal(405,'Method not allowed');
    const actual=Buffer.from(headers.get('authorization')||'');
    const owner=actual.length===expected.length && timingSafeEqual(actual,expected);
    if(/^\/(?:admin|quotations|api\/admin)(?:\/|$)/.test(url.pathname)&&!owner)
      return refusal(401,'Admin sign-in required',{'WWW-Authenticate':'Basic realm="Asha Interiors Studio", charset="UTF-8"'});
    const clean=new Headers();
    for(const k of ['origin','content-type','content-length','user-agent','sec-purpose','sec-fetch-site','x-studio'])
      if(headers.has(k))clean.set(k,headers.get(k));
    let body;
    if(method==='POST'){
      const limit=url.pathname==='/api/admin/upload'?4*1024*1024+32768:16384;
      if(Number(headers.get('content-length'))>limit)return refusal(413,'Request too large');
      body=await incoming.arrayBuffer();
      if(body.byteLength>limit)return refusal(413,'Request too large');
    }
    const request=new Request(url,{method,headers:clean,body});
    const geo=geolocation(incoming);
    request.cf={city:geo.city,region:geo.countryRegion,country:geo.country};
    const tasks=[];
    const response=await worker.fetch(request,{...bindings,gmail,STUDIO_KEY:key,
      SITE_URL:site.hostname==='localhost'?url.origin:site.origin,isStudioOwner:owner},
      {waitUntil:waitUntil || (p=>tasks.push(p))});
    if(tasks.length)await Promise.allSettled(tasks);
    return response;
  };
}
