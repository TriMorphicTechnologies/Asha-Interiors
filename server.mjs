// Run with Node 24+ from the extracted project. Install the pinned dependencies with npm ci first.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGmail } from './scripts/gmail.mjs';
import { storage } from './scripts/storage.mjs';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
if (existsSync('.env')) process.loadEnvFile('.env');
const e=process.env;
const host=e.HOST||'127.0.0.1', port=Number(e.PORT||4196);
if (!Number.isInteger(port)||port<1||port>65535) throw new Error('Invalid PORT');
const local=host==='127.0.0.1' && e.NODE_ENV!=='production' && !e.SITE_URL;
if (!local && !(e.ADMIN_PASSWORD && e.STUDIO_KEY && e.DATA_DIR && e.SITE_URL))
  throw new Error('Set SITE_URL, ADMIN_PASSWORD, STUDIO_KEY and DATA_DIR for hosting. See README.md.');
const url=new URL(e.SITE_URL||'http://127.0.0.1:'+port);
if ((!local&&url.protocol!=='https:') || url.username || url.password || url.pathname!=='/' || url.search || url.hash)
  throw new Error('SITE_URL must be your HTTPS origin without a path.');
const id=createHash('sha256').update(process.cwd()).digest('hex').slice(0,12);
const dir=resolve(e.DATA_DIR||join(homedir(),'.asha-interiors',id));
mkdirSync(dir,{recursive:true,mode:0o700});

function localSecret(filename,bytes) {
  if (!local) throw new Error('Missing private configuration');
  const location=join(dir,filename);
  if (!existsSync(location))writeFileSync(location,randomBytes(bytes).toString('hex')+'\n',{flag:'wx',mode:0o600});
  return readFileSync(location,'utf8').trim();
}
const password=e.ADMIN_PASSWORD||localSecret('admin-password.txt',18);
const key=e.STUDIO_KEY||localSecret('studio-key.txt',32);
if(!/^[a-fA-F0-9]{64}$/.test(key) || !/^[!-~]{20,256}$/.test(password))
  throw new Error('Use a 64-character hex STUDIO_KEY and 20 to 256 printable ASCII characters without spaces for ADMIN_PASSWORD.');
const expected=Buffer.from('Basic '+Buffer.from('admin:'+password).toString('base64'));
function authenticated(header='') {
  const actual=Buffer.from(header);
  return actual.length===expected.length && timingSafeEqual(actual,expected);
}
await import('./scripts/build.mjs');
const {default:worker}=await import('./dist/server/index.js');
const {DB,BUCKET,close}=storage(dir);
const gmail=createGmail();
const tasks=new Set();
const ctx={waitUntil(p){tasks.add(p);p.then(()=>tasks.delete(p),()=>tasks.delete(p))}};
const maxBody=7*1024*1024;

const server=createServer(async (req,res)=>{
  const fail=(status,msg)=>{
    res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    res.end(msg);
  };
  try {
    if (!req.url.startsWith('/') || req.url.startsWith('//'))return fail(400,'Invalid path');
    if(local&&req.headers.host!==url.host&&req.headers.host!=='localhost:'+port)
      return fail(403,'Use the local address printed by the server.');
    const target=new URL(req.url,url);
    if (local && req.headers.host==='localhost:'+port) target.hostname='localhost';
    if(target.host!==(local?req.headers.host:url.host))return fail(400,'Invalid host');
    if (!['GET','POST','HEAD'].includes(req.method))return fail(405,'Method not allowed');
    const owner=authenticated(req.headers.authorization);
    if(/^\/(?:admin|quotations|api\/admin)(?:\/|$)/.test(target.pathname) && !owner) {
      res.setHeader('WWW-Authenticate','Basic realm="Asha Interiors Studio", charset="UTF-8"');
      return fail(401,'Studio access requires the administrator password.');
    }
    const headers=new Headers();
    for(const name of ['origin','content-type','content-length','user-agent','sec-purpose','sec-fetch-site','x-studio'])
      if(req.headers[name])headers.set(name,req.headers[name]);
    const limit=target.pathname==='/api/admin/upload'?maxBody:16384;
    const chunks=[];
    if (req.method==='POST') {
      if(Number(req.headers['content-length'])>limit)return fail(413,'Request too large');
      let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if(size>limit)return fail(413,'Request too large');
        chunks.push(chunk);
      }
    }
    const request=new Request(target,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});
    if(e.TRUST_PROXY_GEO==='1'){
      const hdr=k=>String(req.headers[k]||'').slice(0,64);
      request.cf={country:hdr('cf-ipcountry'),city:hdr('cf-ipcity'),region:hdr('cf-region')};
    }
    const response=await worker.fetch(request,{DB,BUCKET,gmail,STUDIO_KEY:key,SITE_URL:url.origin,isStudioOwner:owner},ctx);
    const body=Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(body);
  } catch {
    if(!res.headersSent)fail(500,'Unable to serve this request.');
    else res.end();
  }
});
server.requestTimeout=60000;
server.listen(port,host,()=>{
  console.log('Website  '+url.origin+'/');
  console.log('Admin    '+url.origin+'/admin   (username admin)');
  console.log('Data     '+dir);
  if(local&&!e.ADMIN_PASSWORD)console.log('Read your local admin password in '+join(dir,'admin-password.txt'));
  if(process.send)process.send('ready');
});
let stopping=false;
function stop(){
  if(stopping)return;
  stopping=true;
  server.close(async()=>{
    await Promise.allSettled([...tasks]);
    close();
    if(process.connected)process.disconnect();
  });
}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
if(process.send)process.on('message',msg=>{if(msg==='shutdown')stop()});
