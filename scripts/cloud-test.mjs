// Execute the deployment SQL on real, in-process PostgreSQL. Use the Supabase SDK
// with a local Data API/Storage transport. No production keys or network needed.
import {PGlite} from '@electric-sql/pglite';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createSite} from './cloud.mjs';
import {localMail} from './smtp-fixture.mjs';
import entry from '../api/site.js';

assert.equal(typeof entry.fetch,'function');
const db=new PGlite();
const smtp=await localMail();
try{
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  const sql=readFileSync('supabase/setup.sql','utf8');
  await db.exec(sql);
  await db.exec(sql);
  assert.equal((await db.query('select * from storage.buckets')).rows[0].public,false);
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(db.query("select public.asha_studio('settings_read','{}')"),/permission denied/);
    await assert.rejects(db.query('select * from asha_private.quotation_requests'),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  const files=new Map();
  const base='https://studio.example.org';
  const config={SITE_URL:base,ADMIN_PASSWORD:randomBytes(16).toString('hex'),
    STUDIO_KEY:randomBytes(32).toString('hex'),SUPABASE_SECRET_KEY:'sb_secret_'+randomBytes(24).toString('hex'),
    SUPABASE_URL:'https://local-test.supabase.co'};
  const headers={authorization:'Basic '+Buffer.from('admin:'+config.ADMIN_PASSWORD).toString('base64'),'x-studio':'1'};
  const pending=[];
  const fetcher=async(resource,opts)=>{
    const request=new Request(resource,opts);
    assert.equal(request.headers.get('apikey'),config.SUPABASE_SECRET_KEY);
    assert.equal(new URL(request.url).origin,config.SUPABASE_URL);
    const path=new URL(request.url).pathname;
    if(path==='/rest/v1/rpc/asha_studio'){
      const {op,args}=await request.json();
      const res=await db.query('select public.asha_studio($1,$2::jsonb) as value',[op,JSON.stringify(args)]);
      return Response.json(res.rows[0].value);
    }
    const folder='/storage/v1/object/asha-media';
    const key=path.replace('/object/authenticated/','/object/').slice(folder.length+1);
    if(request.method==='POST' && path.startsWith(folder+'/')){
      const bytes=Buffer.from(await request.arrayBuffer());
      files.set(key,bytes);
      return Response.json({Key:'asha-media/'+key});
    }
    if(request.method==='GET'&&path.startsWith('/storage/v1/object/')){
      if(!files.has(key))return Response.json({statusCode:'404',message:'Object not found',error:'not_found'},{status:404});
      return new Response(files.get(key),{headers:{'content-type':'image/jpeg'}});
    }
    if(request.method==='DELETE'&&path===folder){
      const {prefixes}=await request.json();
      for(const k of prefixes)files.delete(k);
      return Response.json(prefixes.map(name=>({name})));
    }
    throw Error('Unexpected SDK path '+path);
  };
  const deps={fetcher,gmail:smtp.gmail,waitUntil:p=>pending.push(p)};
  const settle=()=>Promise.all(pending.splice(0));
  assert.throws(()=>createSite({},deps));
  let handle=createSite(config,deps);
  const geo={'x-vercel-ip-country':'IN','x-vercel-ip-country-region':'WB','x-vercel-ip-city':'New%20Town',
    'user-agent':'Mozilla/5.0 Android Mobile Chrome/121.0'};
  function call(path,data,admin=false,extra={}){
    const form=data instanceof FormData;
    return handle(new Request(base+path,{method:data?'POST':'GET',headers:{...geo,
      ...(data?{origin:base}:{}),...(data&&!form?{'content-type':'application/json'}:{}),
      ...(admin?headers:{}),...extra},body:!data?undefined:form?data:JSON.stringify(data)}));
  }
  async function studio(action,data) {
    const res=await call('/api/admin/'+action,data,true);
    const result=await res.json();
    assert.equal(res.status,200,action+' '+JSON.stringify(result.error));
    return result;
  }
  assert.equal((await call('/admin')).status,401);
  assert.equal((await call('/api/site?_asha=api/admin/settings')).status,401);
  assert.equal((await call('/api/site?_asha=admin',null,true)).status,200);
  assert.equal((await call('/api/admin/settings',{},true,{origin:'https://other.example.org'})).status,403);
  assert.equal((await call('/api/admin/settings',{},true,{'x-studio':'0'})).status,403);
  const home=await (await call('/api/site?_asha=home')).text();
  assert.match(home,/Asha Interiors/);
  assert.doesNotMatch(home,/__BUSINESS_EMAIL__|DYNAMIC_STUDIO|sb_secret_|gmailSecret|Studio admin/);
  await settle();
  let s=await studio('settings');
  assert.equal(s.revision,0);
  async function change(action,args){
    s=await studio('settings',{action,revision:s.revision,...args});
  }
  await change('contact',{...s.contact,phone:'+91 00000 00002'});
  assert.equal(s.revision,1);
  assert.equal((await call('/api/admin/settings',{action:'contact',...s.contact,revision:0},true)).status,409);
  const settings={...s.alerts,from:'sender@example.org',email:'owner@example.org',emailEnabled:true,
    mailKey:'abcd efgh ijkl mnop'};
  await change('alerts',settings);
  assert.ok(s.alerts.hasMail);
  assert.ok(!JSON.stringify(s).includes('gmailSecret'));
  const record=(await db.query('select data from asha_private.studio_settings')).rows[0].data;
  assert.ok(!record.includes('abcdefghijklmnop'));
  const q={id:crypto.randomUUID(),name:'Studio Sample',phone:'+91 00000 00001',email:'demo@example.org',
    city:'Kolkata',spaces:['Bedroom'],budget:'Not Mentioned',amount:'450000',timing:'Flexible',
    notes:'Test',ids:[12]};
  assert.equal((await call('/api/site?_asha=api/quotations',q)).status,201);
  await settle();
  assert.equal((await call('/api/quotations',q)).status,200);
  assert.equal((await call('/api/quotations',{...q,notes:'changed'})).status,409);
  assert.equal(smtp.messages.length,1);
  assert.deepEqual(smtp.messages[0].recipients,['<owner@example.org>']);
  await studio('quotations',{action:'retry',channel:'mail',id:q.id});
  assert.equal(smtp.messages.length,1);
  for(const event of ['call','whatsapp'])assert.equal((await call('/api/activity',{event,source:'Consultation'})).status,200);
  const dash=await studio('overview?days=7');
  assert.deepEqual(dash.counts,{view:1,call:1,whatsapp:1,quotes:1,fresh:1});
  assert.ok(dash.days[0].day.match(/^\d{4}-\d\d-\d\d$/));
  assert.equal(dash.places[0].label,'New Town, WB, IN');
  assert.equal(dash.browsers[0].label,'Chrome');
  assert.equal(dash.devices[0].label,'Mobile');
  await studio('quotations',{action:'stage',id:q.id,stage:'Contacted'});
  const lead=(await studio('quotations?filter=Contacted&q=kolKata')).items[0];
  assert.equal(lead.amount_inr,450000);
  assert.equal(lead.mail_status,'Accepted');
  assert.equal(lead.wa_status,'Setup needed');
  assert.equal((await studio('traffic?filter=whatsapp&q=new')).total,1);
  assert.equal((await studio('traffic?page=1')).items.length,0);
  assert.equal((await studio('overview')).counts.fresh,0);
  const bytes=readFileSync('public/0.jpg');
  for(const isSlide of [false,true]){
    const fd=new FormData();
    fd.set('image',new Blob([bytes],{type:'image/jpeg'}),'test.jpg');
    fd.set('room','Study');fd.set('title','Cloud upload');fd.set('revision',String(s.revision));
    fd.set('hero',isSlide?'1':'0');fd.set('cover',isSlide?'0':'1');
    s=await studio('upload',fd);
    const item=s.designs[0];
    assert.equal(isSlide?s.hero.at(-1):s.covers.Study,item.id);
    handle=createSite(config,deps);
    assert.equal((await studio('settings')).revision,s.revision);
    assert.deepEqual(Buffer.from(await (await call(item.src)).arrayBuffer()),bytes);
    assert.match(await (await call('/')).text(),/Cloud upload/);
    await settle();
    await change(isSlide?'removeSlide':'removePhoto',{id:item.id});
    assert.equal(files.size,0);
    assert.equal((await call(item.src)).status,404);
  }
  console.log('Passed cloud handler, PostgreSQL setup, role restrictions, SDK, analytics, quotes, test SMTP and simulated Storage.');
}finally{
  smtp.close();
  await db.close();
}
