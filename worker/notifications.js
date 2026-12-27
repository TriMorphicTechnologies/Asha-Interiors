// Only the Worker can access the wrapping key. The dashboard receives presence flags.
const enc=new TextEncoder();
function fromHex(str){return Uint8Array.from(str.match(/../g),v=>parseInt(v,16))}
function toHex(bytes){return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')}
async function vault(env,channel,value,save=false){
 if(!env.STUDIO_KEY)throw problem(503,'Secure storage is not available.');
 const key=await crypto.subtle.importKey('raw',fromHex(env.STUDIO_KEY),'AES-GCM',false,['encrypt','decrypt']);
 const iv=save?crypto.getRandomValues(new Uint8Array(12)):fromHex(value.slice(0,24));
 const params={name:'AES-GCM',iv,additionalData:enc.encode(channel)};
 if(save)return toHex(iv)+toHex(await crypto.subtle.encrypt(params,key,enc.encode(value)));
 return new TextDecoder().decode(await crypto.subtle.decrypt(params,key,fromHex(value.slice(24))))
}
function gmailDraft(s,d) {
 const email=d.email,from=d.from||'';
 if(!cleanMail(email)|| (from && !cleanMail(from)))throw problem(422,'Check the sender and recipient email addresses.');
 const a={...s.alerts,emailProvider:'gmail',email,from,emailEnabled:!!d.emailEnabled};
 const changed=s.alerts.from.toLowerCase()!==from.toLowerCase();
 if(d.mailClear||changed)delete a.gmailSecret;
 const key=d.mailKey;
 if(key && typeof key!=='string')throw problem(422,'Invalid Google App Password.');
 const password=(key||'').replaceAll(' ','');
 if(d.mailClear&&password)throw problem(422,'Choose either remove or replace the App Password.');
 if(password && !/^[a-zA-Z0-9]{16}$/.test(password))
   throw problem(422,'Enter the 16-character App Password from Google. Spaces are optional.');
 if((a.emailEnabled||password)&&!from)throw problem(422,'Enter the Gmail address used to create the App Password.');
 if((a.emailEnabled||changed&&s.alerts.gmailSecret&&!d.mailClear)&&!password&&!a.gmailSecret)
   throw problem(422,'Enter a Google App Password for this Gmail address or turn off alerts and remove the saved password.');
 return {a,password}
}
async function mailSignIn(a,env,password) {
 if(!a.from||(!password&&!a.gmailSecret))throw problem(422,'Add a Gmail sender address and its Google App Password first.');
 if(!env.gmail)throw problem(503,'Gmail needs the Node.js server. Start it with node server.mjs.');
 return {from:a.from,recipient:a.email,password:password||await vault(env,'gmail',a.gmailSecret)}
}
async function testMail(s,d,env) {
 const {a,password}=gmailDraft(s,d);
 const config=await mailSignIn(a,env,password);
 const result=await env.gmail({...config,link:env.SITE_URL+'/admin#alerts'});
 if(result.status!=='Accepted')throw problem(502,result.message||'Check Gmail settings.');
 return json({status:'Accepted'})
}
async function updateAlerts(s,d,env){
 if((d.wa||d.waEnabled)&&!cleanNumber(d.wa))throw problem(422,'Check your WhatsApp number, including the country code.');
 const {a,password}=gmailDraft(s,d);
 Object.assign(a,{wa:d.wa||'',template:d.template||'',language:d.language||'',sender:d.sender||'',waEnabled:!!d.waEnabled});
 if(d.waClear)delete a.waSecret;
 else if(d.waKey){
   if(typeof d.waKey!=='string'||d.waKey.length<15||d.waKey.length>4096||/\s/.test(d.waKey))throw problem(422,'Check your WhatsApp access token.');
   a.waSecret=await vault(env,'wa',d.waKey,true)
 }
 if(a.waEnabled&&(!a.waSecret||!/^\d{5,25}$/.test(a.sender)||!/^[a-z0-9_]{1,120}$/.test(a.template)||!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(a.language)))throw problem(422,'Add the Meta phone number ID, token, approved template and language first.');
 if(a.emailEnabled&&(password||!s.alerts.emailEnabled)){
   const config=await mailSignIn(a,env,password);
   const result=await env.gmail({...config,verify:true});
   if(result.status!=='Verified')throw problem(502,result.message||'Could not verify Gmail.')
 }
 if(password)a.gmailSecret=await vault(env,'gmail',password,true);
 s.alerts=a
}
const amountLabel=q=>q.amount_inr?'\u20b9'+q.amount_inr.toLocaleString('en-IN'):q.budget;
async function sendNotice(env,s,q,ch){
 const a=s.alerts;
 const fields=[['Name',q.name],['Phone',q.phone],['Email',q.email],['City',q.city],['Spaces',q.spaces],['Budget',amountLabel(q)],['Start',q.start_time],['Notes',q.notes||'None'],['Designs',q.designs||'None']];
 if(ch==='mail'){
   const config=await mailSignIn(a,env);
   const result=await env.gmail({...config,link:env.SITE_URL+'/admin#quotations',quote:{fields,id:q.id,email:q.email}});
   return result.status
 }
 const token=await vault(env,'wa',a.waSecret);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const sizes=[70,26,105,50,105,32,25,210,110];
 const params=fields.map(([,v],i)=>{
   const raw=String(v).replace(/\s+/g,' ').trim()||'None';
   return {type:'text',text:raw.length>sizes[i]?raw.slice(0,sizes[i]-1)+'\u2026':raw}
 });
 const body={messaging_product:'whatsapp',to:phoneDigits(a.wa),type:'template',template:{name:a.template,language:{code:a.language},components:[{type:'body',parameters:params}]}};
 const url='https://graph.facebook.com/v23.0/'+a.sender+'/messages';
 const res=await fetch(url,{method:'POST',body:JSON.stringify(body),headers,redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)return 'Failed';
 const result=await res.json();
 return result.messages?.[0]?.id?'Accepted':'Unconfirmed'
}
async function dispatchOne(env,s,id,ch){
 if(!['mail','wa'].includes(ch))throw problem(400,'Unknown channel.');
 const enabled=ch==='mail'?s.alerts.emailEnabled:s.alerts.waEnabled;
 const col=ch+'_status',stamp=ch+'_date';
 const claim=enabled?'Sending':'Setup needed';
 const changes=env.DB.rpc?await env.DB.rpc('claim',{ch,id,status:claim}):
   (await env.DB.prepare('UPDATE quotation_requests SET '+col+'=?, '+stamp+'=CURRENT_TIMESTAMP WHERE id=? AND ('+col+" IN ('Not sent','Setup needed','Failed','Unconfirmed') OR ("+col+"='Sending' AND "+stamp+"<datetime('now','-2 minutes')))").bind(claim,id).run()).meta.changes;
 if(!changes||!enabled)return;
 const q=env.DB.rpc?await env.DB.rpc('quote_get',{id}):await env.DB.prepare('SELECT * FROM quotation_requests WHERE id=?').bind(id).first();
 let status;
 try{status=await sendNotice(env,s,q,ch)}catch{status='Unconfirmed'}
 if(env.DB.rpc)await env.DB.rpc('finish',{ch,id,status});
 else await env.DB.prepare('UPDATE quotation_requests SET '+col+'=?, '+stamp+'=CURRENT_TIMESTAMP WHERE id=?').bind(status,id).run()
}
async function notifyBoth(env,s,id){
 await Promise.allSettled(['mail','wa'].map(channel=>dispatchOne(env,s,id,channel)))
}
