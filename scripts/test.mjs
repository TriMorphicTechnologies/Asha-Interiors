import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';

import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Script} from 'node:vm';
import { localMail } from './smtp-fixture.mjs';
import { createGmail } from './gmail.mjs';
import worker from '../dist/server/index.js';
const host='http://127.0.0.1:4196';
function database(){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+file,'utf8'));
 const DB={prepare(command){
   const stmt=sql.prepare(command);
   return {first:()=>stmt.get(),bind(...args){return {
     run:()=>({success:true,meta:stmt.run(...args)}),
     first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})
   }}}
 }};
 return {DB,sql}
}
// In-memory owner and media fixtures, never published.
const owner={'X-Studio':'1'};
const local=worker;
function environment(db){
 const files=new Map();
 return {DB:db,STUDIO_KEY:randomBytes(32).toString('hex'),BUCKET:{put:async(k,v,opts)=>files.set(k,{body:v,...opts}),get:async k=>files.get(k),delete:async k=>files.delete(k)}}
}

const {sql,DB}=database();
const data={id:crypto.randomUUID(),name:'Demo Design',phone:'+91 00000 00001',email:'demo@example.org',city:'Pune',spaces:['Bedroom','Kids’ room'],budget:'Not Mentioned',amount:'750000',timing:'Flexible',notes:'Wall unit & storage',ids:[12,20]};
const send=(change={},env={DB},origin=host)=>worker.fetch(new Request(host+'/api/quotations',{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify({...data,...change})}),env);
const read=path=>worker.fetch(new Request(host+path),{DB});
assert.equal((await read('/')).status,200);
assert.equal((await read('/quotations')).status,404);
assert.equal((await read('/api/quotations')).status,405);
assert.equal((await send({}, {DB},'https://example.org')).status,403);
assert.equal((await send({},{})).status,503);
for(const change of [{name:' '},{email:'wrong'},{phone:'11'},{spaces:[]},{ids:[222]},{amount:''},{amount:'-1'},{amount:'1e3'},{amount:'0'},{budget:'Still deciding'}])assert.equal((await send(change)).status,422);
assert.equal((await send()).status,201);
assert.equal((await send()).status,200);
assert.equal((await send({notes:'unexpected change'})).status,409);
const rows=sql.prepare('select * from quotation_requests').all();
assert.equal(rows.length,1);assert.equal(rows[0].amount_inr,750000);assert.equal(rows[0].email,data.email);
assert.equal(rows[0].designs,'Teal & Blush, Animal Parade');
assert.equal((await send({id:crypto.randomUUID(),amount:'',budget:'₹5–10 lakh'})).status,201);
assert.equal(sql.prepare('SELECT amount_inr FROM quotation_requests ORDER BY rowid DESC LIMIT 1').get().amount_inr,null);
const html=await (await read('/')).text();
const paths=JSON.parse(html.match(/const images=(\[.*?\]);/)[1]);
for(const path of paths)assert.ok(readFileSync('public/'+path).equals(Buffer.from(await (await read('/'+path)).arrayBuffer())));
const env={...environment(DB),isStudioOwner:true,SITE_URL:host};
const asOwner=(path,body,headers={})=>local.fetch(new Request(host+path,{headers:{...owner,origin:host,...(body instanceof FormData?{}:{'content-type':'application/json'}),...headers},method:body?'POST':'GET',body:body instanceof FormData?body:body?JSON.stringify(body):undefined}),env);
const get=async path=>(await asOwner('/api/admin/'+path)).json();
assert.equal((await read('/admin')).status,404);
assert.equal((await read('/api/admin/quotations')).status,404);
assert.equal((await asOwner('/api/admin/settings',{}, {'X-Studio':'0'})).status,403);
assert.equal((await asOwner('/api/admin/settings',{}, {origin:'https://example.org'})).status,403);
const admin=await (await asOwner('/admin')).text();
assert.match(admin,/Studio admin/);new Script(admin.split('<script>')[1].split('</script>')[0]);
assert.ok(!html.includes('Studio admin'));assert.ok(!html.includes('mailSecret'));new Script(html.split('<script>')[1].split('</script>')[0]);
for(const event of ['call','whatsapp'])assert.equal((await asOwner('/api/activity',{source:'Footer',event})).status,200);
const counts=(await get('overview?days=7')).counts;assert.equal(counts.whatsapp,1);assert.equal(counts.call,1);assert.equal(counts.quotes,2);
assert.equal((await get('traffic?filter=call')).items.length,1);assert.equal((await get('quotations?q=Pune')).total,2);
assert.equal((await asOwner('/api/admin/quotations',{action:'stage',id:data.id,stage:'Contacted'})).status,200);
assert.equal((await get('quotations?filter=Contacted')).total,1);
let s=await get('settings');
assert.equal(s.designs.length,28);assert.equal(s.alerts.wa,'');
const change=async(action,update={})=>{
 const response=await asOwner('/api/admin/settings',{action,revision:s.revision,...update});
 const body=await response.json();assert.equal(response.status,200,body.error);s=body
};
await change('contact',{...s.contact,phone:'+91 00000 00002',email:'test@example.org'});
assert.match(await (await read('/')).text(),/tel:\+910000000002/);
await change('cover',{id:28});assert.equal(s.covers.Bedroom,28);
await change('removePhoto',{id:28});assert.ok(!s.designs.find(d=>d.id===28));
await change('restore',{id:28});assert.ok(s.designs.find(d=>d.id===28));
await change('addSlide',{id:12});await change('moveSlide',{id:12,by:-1});assert.equal(s.hero[2],12);await change('removeSlide',{id:12});
const upload=async hero=>{
 const form=new FormData();form.set('image',new Blob([readFileSync('public/0.jpg')]),'sample.jpg');form.set('room','Bedroom');form.set('title','Room sample');form.set('hero',hero);form.set('revision',s.revision);
 const res=await asOwner('/api/admin/upload',form);assert.equal(res.status,200);s=await res.json();
 const item=s.designs[0];assert.equal(item.heroOnly,hero==='1');assert.equal((await asOwner(item.src)).status,200);
 assert.match(await (await read('/')).text(),/Room sample/);
 await change(hero==='1'?'removeSlide':'removePhoto',{id:item.id});assert.equal((await asOwner(item.src)).status,404)
};
await upload('0');await upload('1');
const testMail=await localMail();
env.gmail=testMail.gmail;
const gmailConfig={...s.alerts,email:'owner@example.org',from:'studio@gmail.com',mailKey:'abcd efgh ijkl mnop'};
const probe='/api/admin/test-email';
assert.equal((await read(probe)).status,404);
assert.equal((await asOwner(probe,{...gmailConfig,revision:s.revision,mailKey:'wrong'})).status,422);
assert.equal((await asOwner(probe,{...gmailConfig,revision:s.revision})).status,200);
assert.equal((await get('settings')).alerts.hasMail,false);
assert.equal(testMail.messages.length,1);
assert.deepEqual(testMail.messages[0].recipients,['<owner@example.org>']);
assert.match(testMail.messages[0].body,/Gmail test/);
assert.ok(!testMail.messages[0].body.includes('Demo Design'));
assert.ok(!testMail.messages[0].body.includes('abcdefghijklmnop'));
const stubKey='example-testing-only-token-00001';
const active={...gmailConfig,wa:'+91 00000 00001',waKey:stubKey,sender:'12345678',emailEnabled:true,waEnabled:true};
const authFailure=createGmail(()=>({verify:async()=>{throw Object.assign(Error('secret not shown'),{code:'EAUTH'})}}));
env.gmail=authFailure;
const rejected=await asOwner('/api/admin/settings',{action:'alerts',revision:s.revision,...active});
assert.equal(rejected.status,502);
assert.doesNotMatch(await rejected.text(),/secret not shown/);
assert.equal((await get('settings')).alerts.emailEnabled,false);
env.gmail=testMail.gmail;
await change('alerts',active);
assert.ok(s.alerts.hasMail&&s.alerts.hasWA);
for(const text of [JSON.stringify(s),sql.prepare('SELECT data FROM studio_settings').get().data]){
  for(const item of [stubKey,'abcdefghijklmnop',gmailConfig.mailKey])assert.ok(!text.includes(item));
}
assert.ok(!JSON.stringify(s).includes('gmailSecret'));
assert.equal((await asOwner('/api/admin/settings',{action:'alerts',revision:s.revision,...s.alerts,from:'new@example.org'})).status,422);
const pending=[],mockCalls=[];
const original=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{mockCalls.push([url,JSON.parse(opts.body)]);return Response.json({messages:[{id:'example'}]})};
const payload={...data,id:crypto.randomUUID(),notes:'<b>Extra storage</b>\nsecond line'};
const submit=()=>local.fetch(new Request(host+'/api/quotations',{method:'POST',headers:{'Content-Type':'application/json',origin:host},body:JSON.stringify(payload)}),env,{waitUntil:p=>pending.push(p)});
assert.equal((await submit()).status,201);await Promise.all(pending);assert.equal((await submit()).status,200);
assert.equal(mockCalls.length,1);
assert.equal(mockCalls[0][1].to,'910000000001');
assert.equal(testMail.messages.length,2);
const message=testMail.messages[1];
assert.deepEqual(message.recipients,['<owner@example.org>']);
assert.match(message.body,/Reply-To: demo@example.org/i);
assert.match(message.body,/Content-Type: multipart\/alternative/i);
assert.match(message.body,/Asha Interiors \| Quotation #/);
assert.match(message.body,/7,50,000/);
assert.match(message.body.replace(/=\r\n/g,''),/&lt;b&gt;Extra storage&lt;\/b&gt;/);
assert.deepEqual(testMail.connections,Array(3).fill(['smtp.gmail.com',465,true,true,16]));
assert.equal((await get('quotations')).items[0].mail_status,'Accepted');
assert.equal((await get('quotations')).items[0].wa_status,'Accepted');
const retry=async()=>asOwner('/api/admin/quotations',{action:'retry',channel:'mail',id:payload.id});
await retry();assert.equal(testMail.messages.length,2);
payload.id=crypto.randomUUID();
env.gmail=createGmail(()=>({sendMail:async()=>{throw Object.assign(Error('rejected'),{code:'EAUTH'})}}));
assert.equal((await submit()).status,201);
await Promise.all(pending);
assert.equal((await get('quotations')).items[0].mail_status,'Failed');
assert.equal((await get('quotations')).items[0].wa_status,'Accepted');
env.gmail=testMail.gmail;
await Promise.all([retry(),retry()]);
assert.equal(testMail.messages.length,3);
assert.equal((await get('quotations')).items[0].mail_status,'Accepted');
await change('alerts',{...s.alerts,mailClear:true,emailEnabled:false});
assert.equal(s.alerts.hasMail,false);
assert.equal(s.alerts.hasWA,true);
assert.equal((await asOwner(probe,{...s.alerts,revision:s.revision})).status,422);
testMail.close();
globalThis.fetch=original;
console.log('Passed dashboard, contacts, gallery and mocked WhatsApp checks.');
console.log('Passed Nodemailer loopback SMTP, verification, test mail, encrypted credentials, error and retry checks.');
sql.close();console.log('Passed form validation, retries, failure handling, storage, inbox access and all '+paths.length+' images.');
