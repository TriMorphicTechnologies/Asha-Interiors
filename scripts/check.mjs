import { spawnSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { mkdtempSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
for(const name of ['build','validate-artifact','test','cloud-test']){
  const r=spawnSync(process.execPath,['scripts/'+name+'.mjs'],{stdio:'inherit'});
  if(r.status!==0)process.exit(1);
}
const reserve=createServer();
reserve.listen(0,'127.0.0.1');
await once(reserve,'listening');
const port=reserve.address().port;
await new Promise(resolve=>reserve.close(resolve));
const temp=realpathSync(tmpdir());
const dir=mkdtempSync(join(temp,'asha-check-'));
const base='http://127.0.0.1:'+port;
let child;
async function start(){
  child=fork('server.mjs',[],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),NODE_ENV:'test',TRUST_PROXY_GEO:'0',
    SITE_URL:'',DATA_DIR:dir,STUDIO_KEY:'',ADMIN_PASSWORD:''},stdio:['ignore','ignore','inherit','ipc']});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Startup timed out')),15000);
    child.once('message',m=>{clearTimeout(timer);if(m==='ready')resolve();else reject(Error('Startup failed'))});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('Server exited'))});
  });
}
async function stop(){
  if(child && child.exitCode===null && child.signalCode===null){
    const done=once(child,'exit');
    if(child.connected)child.send('shutdown');
    const timer=setTimeout(()=>child.kill(),5000);
    await done;
    clearTimeout(timer);
  }
}
try{
  await start();
  const pwd=readFileSync(join(dir,'admin-password.txt'),'utf8').trim();
  const admin={Authorization:'Basic '+Buffer.from('admin:'+pwd).toString('base64'),'X-Studio':'1'};
  const get=async path=>{const r=await fetch(base+path,{headers:admin});assert.equal(r.status,200);return r.json()};
  const post=(path,data,headers={})=>fetch(base+path,{method:'POST',headers:{origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  assert.equal((await fetch(base+'/admin')).status,401);
  assert.equal((await fetch(base+'/api/admin/quotations')).status,401);
  const panel=await fetch(base+'/admin',{headers:admin});
  assert.equal(panel.status,200);
  const ui=await panel.text();
  assert.match(ui,/Google App Password/);
  assert.match(ui,/Send test email/);
  assert.doesNotMatch(ui,/Resend API key/);
  assert.equal((await post('/api/admin/test-email',{})).status,401);
  assert.equal((await post('/api/admin/test-email',{revision:0,email:'test@example.org',from:'demo@gmail.com',mailKey:'bad'},admin)).status,422);
  const html=await (await fetch(base+'/')).text();
  assert.match(html,/Asha Interiors/);
  assert.ok(!html.includes('Studio admin')&&!html.includes('/*DYNAMIC_STUDIO*/'));
  const q={id:crypto.randomUUID(),name:'Sample request',phone:'+91 00000 00001',email:'test@example.org',city:'Pune',
    spaces:['Bedroom'],budget:'Not Mentioned',amount:'150000',timing:'Flexible',notes:'Test only',ids:[12]};
  assert.equal((await post('/api/quotations',q)).status,201);
  assert.equal((await post('/api/quotations',q)).status,200);
  for(const event of ['call','whatsapp'])assert.equal((await post('/api/activity',{event,source:'Consultation'})).status,200);
  let s=await get('/api/admin/settings');
  assert.equal(s.designs.length,28);
  const fd=new FormData();
  fd.set('title','Test photo');fd.set('room','Study');fd.set('hero','0');fd.set('cover','1');
  fd.set('revision',String(s.revision));
  const image=readFileSync('public/0.jpg');
  fd.set('image',new Blob([image],{type:'image/jpeg'}),'sample.jpg');
  const up=await fetch(base+'/api/admin/upload',{method:'POST',headers:{...admin,origin:base},body:fd});
  assert.equal(up.status,200);
  s=await up.json();
  const photo=s.designs[0];
  assert.equal(photo.id,s.covers.Study);
  await stop();
  await start();
  const counts=(await get('/api/admin/overview')).counts;
  assert.equal(counts.quotes,1);
  assert.equal(counts.call,1);assert.equal(counts.whatsapp,1);assert.equal(counts.view,1);
  assert.equal((await get('/api/admin/quotations')).items[0].id,q.id);
  assert.equal((await get('/api/admin/settings')).covers.Study,photo.id);
  assert.deepEqual(Buffer.from(await (await fetch(base+photo.src)).arrayBuffer()),image);
  assert.equal((await post('/api/admin/settings',{action:'removePhoto',id:photo.id,revision:s.revision},admin)).status,200);
  assert.equal((await fetch(base+photo.src)).status,404);
  console.log('Node HTTP and restart checks passed for login, quotations, traffic, uploads, covers and deletion.');
}finally{
  await stop();
  const actual=realpathSync(dir);
  if(actual===dir&&dirname(actual)===temp&&basename(actual).startsWith('asha-check-'))
    rmSync(actual,{recursive:true,force:true,maxRetries:4});
}
