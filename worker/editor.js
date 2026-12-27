const photo=id=>S.designs.find(d=>d.id===id);
const image=d=>`<img loading="lazy" alt="${h(d.title)}" src="${h(d.src)}">`;
const folders=()=>Object.keys(S.covers).filter(r=>r!=='All');
function catalogue(){
 const all=S.designs.filter(d=>!d.heroOnly);
 if(folder!=='Removed'&&folder!=='All'&&!folders().includes(folder))folder='All';
 const list=folder==='Removed'?S.hidden:folder==='All'?all:all.filter(p=>p.room===folder);
 $('subtitle').textContent=fmt(all.length)+' photos · '+folders().length+' folders';
 actions.innerHTML=button('upload',icon('plus')+'Upload photo','primary')+refreshButton();
 content.innerHTML=`<div class="flex split wrap"><label class="flex">Folder<select id="folder" aria-label="Catalogue folder">${option('All','All folders',folder)}${folders().map(x=>option(x,x+' ('+all.filter(d=>d.room===x).length+')',folder)).join('')}${option('Removed','Removed originals',folder)}</select></label><span class="muted">${fmt(list.length)} ${list.length===1?'photo':'photos'}</span></div>
 ${!list.length?'<div class="panel">'+empty('catalogue','No photos here yet.')+'</div>':'<div class="album">'+list.map(d=>{
   const removed=folder==='Removed',cover=!removed&&(all.find(p=>p.room===d.room&&p.id===S.covers[d.room])||all.find(p=>p.room===d.room))?.id===d.id;
   return `<article class="photo">${image(d)}${cover?'<span class="badge">Folder cover</span>':''}<div class="photoinfo"><small>${h(d.room)}${S.hero.includes(d.id)?' · In carousel':''}</small><h3>${h(d.title)}</h3><div class="flex split wrap">
   ${removed?button('restore','Restore photo','',d.id):(cover?'<span class="muted">Current cover</span>':button('cover','Set as cover','',d.id))+square('removePhoto','delete','Delete '+d.title,d.id)}</div></div></article>`
 }).join('')+'</div>'}`;
 $('folder').onchange=e=>{folder=e.target.value;catalogue()}
}
function carousel(){
 $('subtitle').textContent=S.hero.length+(S.hero.length===1?' slide':' slides')+' · Changes every 4 seconds';
 actions.innerHTML=(S.hero.length<12?button('slideUpload',icon('plus')+'Upload slide','primary')+button('choose','From catalogue'):'')+refreshButton();
 content.innerHTML=S.hero.map((id,i)=>{
   const d=photo(id);
   return `<article class="slide">${image(d)}<div class="grow"><small>Slide ${i+1} · ${h(d.room)}</small><h3>${h(d.title)}</h3><small>${h(d.detail)}</small></div><div class="flex">
   ${square('earlier','up','Move earlier',id,!i)}${square('later','down','Move later',id,i===S.hero.length-1)}${square('removeSlide','delete','Remove '+d.title+' from carousel',id,S.hero.length===1)}</div></article>`
 }).join('')+'<p class="note">Keep at least one slide. Wide landscape photos work best. Removing a catalogue slide keeps the photo in its folder.</p>'
}
const saveBar=label=>`<div class="flex savebar"><span class="error" role="alert"></span><button class="btn primary">${label}</button></div>`;
function contact(){
 const c=S.contact;
 $('subtitle').textContent='Details shown on the website and in quotation PDFs';
 content.innerHTML=`<form class="settings stack" id="contact"><div class="panel padded"><h2>Business contact</h2><p>Use the country code on both numbers. Notification recipients are managed separately.</p>
 <div class="editgrid">${field('phone','Phone number',c.phone,'tel','maxlength="24" required')}${field('wa','WhatsApp number',c.wa,'tel','maxlength="24" required')}<div class="long">${field('email','Email address',c.email,'email','required')}</div></div></div>
 <div class="panel padded"><h2>Social links</h2><div class="stack" style="margin-top:18px">${field('instagram','Instagram',c.instagram,'url','required')}${field('facebook','Facebook',c.facebook,'url','required')}</div></div>${saveBar('Save contact details')}</form>`
}
function alerts(){
 const a=S.alerts;
 $('subtitle').textContent='Private alerts for new quotation requests';
 const keyField=(k,title,present)=>field(k+'Key',title,'','password','autocomplete="new-password" placeholder="'+(present?'Saved securely · enter to replace':'Enter once to connect')+'"')+(present?check(k+'Clear','Remove saved key'):'');
 const badge=on=>`<span class="badge ${on?'green':'copper'}">${on?'Enabled':'Off'}</span>`;
 content.innerHTML=`<form id="alerts" class="settings stack">
 <div class="panel padded"><div class="flex split"><h2>Gmail</h2>${badge(a.emailEnabled)}</div>
 <p>Receive a copy of each new quotation by email. You can use the same Gmail address to send and receive alerts.</p>
 <div class="editgrid">
 ${field('from','Sender Gmail address',a.from,'email','autocomplete="off" maxlength="160" placeholder="name@gmail.com"')}
 ${field('email','Send quotations to',a.email,'email','required maxlength="160"')}
 <div class="long">${field('mailKey','Google App Password','','password','autocomplete="new-password" spellcheck="false" maxlength="32" placeholder="'+(a.hasMail?'Saved securely. Leave blank to keep it.':'16 characters from Google')+'"')}
 ${a.hasMail?check('mailClear','Remove saved App Password'):''}</div></div>
 <p class="note">Turn on <a class="under" target="_blank" rel="noopener noreferrer" href="https://myaccount.google.com/signinoptions/two-step-verification">2-Step Verification</a> for the sender. Then <a class="under" target="_blank" rel="noopener noreferrer" href="https://myaccount.google.com/apppasswords">create an App Password</a> named Asha Interiors. Keep your regular Gmail password private.</p>
 ${check('emailEnabled','Enable automatic email alerts',a.emailEnabled)}
 <div class="flex wrap mailActions">${button('testMail','Send test email')}<button type="submit" class="btn primary">Save notification settings</button></div>
 <p class="note" id="testResult" role="status">Testing sends a sample without customer data. Save to keep your changes.</p></div>
 <div class="panel padded"><div class="flex split"><h2>WhatsApp</h2>${badge(a.waEnabled)}</div><p>Use a separate sending number in <a class="under" href="https://developers.facebook.com/apps/" target="_blank" rel="noopener">Meta WhatsApp Cloud API</a> and a template approved for this use.</p>
 <details><summary>Template to submit in WhatsApp Manager</summary><p>Use nine numbered body variables in this order. Keep the language code the same as the approved template.</p><div class="template">New quotation request for Asha Interiors
Name: {{1}}
Phone: {{2}}
Email: {{3}}
City: {{4}}
Spaces: {{5}}
Budget: {{6}}
Start: {{7}}
Notes: {{8}}
Designs: {{9}}
Open Studio admin for the complete request.</div></details>
 <div class="editgrid">${field('wa','Send alerts to',a.wa,'tel','placeholder="Enter a number with country code"')}${field('sender','Meta phone number ID',a.sender,'text','inputmode="numeric"')}${field('template','Approved template name',a.template)}${field('language','Language code',a.language)}<div class="long">${keyField('wa','WhatsApp access token',a.hasWA)}</div></div>${check('waEnabled','Enable automatic WhatsApp alerts',a.waEnabled)}</div>
 <p class="note">${a.secure?'Keys are encrypted and cannot be viewed after saving.':'Secure storage unavailable.'} Only enable alerts for authorised recipients. New requests are always saved in Quotations. You can send older requests individually after setup.</p>${saveBar('Save notification settings')}</form>`
}
async function testGmail(b){
 const form=b.form,output=$('testResult');
 const values=Object.fromEntries(new FormData(form));
 if(!form.elements.namedItem('email').reportValidity()||!form.elements.namedItem('from').reportValidity())return;
 const formData={revision:S.revision};
 for(const k of ['email','from','mailKey','mailClear'])formData[k]=(values[k]||'').trim();
 busy=true;b.disabled=true;output.className='note';output.textContent='Sending test email…';
 try{
   await api('test-email',formData);
   output.textContent='Gmail accepted the test email for '+formData.email+'. Check your inbox and spam folder. Save to keep your changes.'
 }catch(e){
   output.className='error';output.textContent=e.message
 }finally{busy=false;b.disabled=false}
}
function popup(title,id,body,submit,kind='primary'){
 modal.innerHTML=`<form class="modal" id="${id}"><div class="flex split"><h2 id="modalTitle">${title}</h2>${square('close','close','Close dialog')}</div>${body}<span role="alert" class="error"></span><div class="flex savebar">${button('close','Cancel')}<button type="submit" class="btn ${kind}">${submit}</button></div></form>`;
 modal.showModal()
}
function showUpload(hero){
 const selected=folders().includes(folder)?folder:folders()[0];
 popup(hero?'Upload a slide':'Upload a photo','uploadForm',`<input name="hero" type="hidden" value="${hero?'1':'0'}">
 <label>Image<input id="file" type="file" accept="image/jpeg,image/webp,image/png" required></label><small>JPEG, WebP or PNG · up to 4 MB${hero?' · landscape recommended':''}</small><img id="preview" hidden alt="Photo preview">
 ${field('title','Design name','','text','maxlength="72" required')}<label>Folder<select name="room" id="room">${opt(folders(),selected)}${hero?'':option('','Create a folder',null)}</select></label>
 <label id="newRoom" hidden>New folder name<input name="newRoom" maxlength="32"></label>
 ${field('detail','Subtitle or location','','text','maxlength="55" placeholder="e.g. New Town, Kolkata"')}
 ${hero?'':check('cover','Use as the folder cover')}`,hero?'Add to carousel':'Upload photo');
 $('room').onchange=e=>{$('newRoom').hidden=!!e.target.value;$('newRoom').querySelector('input').required=!e.target.value};
 $('file').onchange=()=>{
   const f=$('file').files[0];if(!f)return;
   if(f.size>4*1024*1024){$('file').value='';$('preview').hidden=true;modal.querySelector('.error').textContent='Choose a file up to 4 MB.';return}
   modal.querySelector('.error').textContent='';
   if($('preview').src)URL.revokeObjectURL($('preview').src);
   $('preview').src=URL.createObjectURL(f);$('preview').hidden=false;
   const title=$('uploadForm').elements.namedItem('title');
   if(!title.value)title.value=f.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,72)
 }
}
function choose(){
 const options=S.designs.filter(d=>!S.hero.includes(d.id));
 if(!options.length)return toast('All available designs are already featured.');
 popup('Add from catalogue','chooseForm',`<img id="sample" alt="Selected photo"><label>Design<select name="id" id="design">${options.map(d=>option(d.id,d.room+' · '+d.title,'')).join('')}</select></label>`,'Add slide');
 const preview=()=>{$('sample').src=photo(Number($('design').value)).src};
 $('design').onchange=preview;preview()
}
async function preparePhoto(file){
 const img=await createImageBitmap(file);
 try{
   const scale=Math.min(1,2400/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
   const g=canvas.getContext('2d');g.fillStyle='#fbf9f3';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height);
   return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not prepare image.')),'image/webp',.89))
 }finally{img.close()}
}
async function save(d){
 const data=d instanceof FormData;
 if(data)d.set('revision',String(S.revision));else d.revision=S.revision;
 S=await api(data?'upload':'settings',d)
}
async function mutate(control,work,success='Changes saved'){
 if(busy)return;
 busy=true;const form=control.closest('form'),error=form?.querySelector('.error');
 if(error)error.textContent='';
 control.disabled=true;
 if(form?.id==='alerts'){$('testResult').textContent='Saving notification settings…';$('testResult').className='note'}
 try{
   await work();if(modal.open)modal.close();toast(success);
   if(['traffic','quotations','overview'].includes(tab))await load();else draw()
 }catch(e){if(error){error.textContent=e.message;if(form.id==='alerts'&&$('testResult')){$('testResult').textContent=e.message;$('testResult').className='error'}}else toast(e.message)}
 finally{control.disabled=false;busy=false}
}
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
modal.addEventListener('close',()=>{if($('preview')?.src)URL.revokeObjectURL($('preview').src);modal.innerHTML=''});
document.addEventListener('submit',e=>{
 const form=e.target;
 if(form.id==='search')return;
 e.preventDefault();
 const fd=new FormData(form),d=Object.fromEntries(fd);
 for(const k in d)if(typeof d[k]==='string')d[k]=d[k].trim();
 mutate(e.submitter||form.querySelector('button[type=submit]'),async()=>{
   if(form.id==='uploadForm'){
     const file=$('file').files[0],room=d.room||d.newRoom;
     if(!room||!d.title||!file)throw Error('Provide the photo, name and folder.');
     fd.set('image',await preparePhoto(file),'interior.webp');
     fd.set('room',room);fd.set('title',d.title);fd.set('detail',d.detail);fd.set('cover',d.cover?'1':'0');
     await save(fd);if(d.hero==='0')folder=S.designs[0].room;
   }else if(form.id==='chooseForm')await save({action:'addSlide',id:Number(d.id)});
   else if(form.id==='confirmForm')await save({action:d.action,id:Number(d.id)});
   else if(form.id==='retryForm')await api('quotations',{action:'retry',channel:d.channel,id:d.id});
   else await save({...d,action:form.id})
 },form.id==='retryForm'?'Notification status updated':'Changes saved')
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.dataset.stage)mutate(el,async()=>{try{await api('quotations',{action:'stage',id:el.dataset.stage,stage:el.value})}catch(err){await load();throw err}},'Status updated');
 if(el.id==='period'){days=Number(el.value);pageNo=0;load()}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b||busy)return;
 const action=b.dataset.action,id=Number(b.dataset.id);
 if(action==='testMail')return testGmail(b);
 if(action==='refresh')return load();
 if(action==='reset'){filter=query='';pageNo=0;return load()}
 if(action==='next'||action==='prev'){pageNo+=action==='next'?1:-1;scrollTo(0,0);return load()}
 if(action==='close')return modal.close();
 if(action==='upload'||action==='slideUpload')return showUpload(action==='slideUpload');
 if(action==='choose')return choose();
 if(action==='removePhoto'||action==='removeSlide'){
   const d=photo(id),slide=action==='removeSlide';
   const desc=slide&&!d.heroOnly?'The original stays in the catalogue.':d.src.startsWith('/media/')?'This deletes the uploaded file and removes it from the website. This cannot be undone.':'This hides the original from the catalogue and carousel. You can restore it under Removed originals.';
   return popup(slide?'Remove slide?':'Delete photo?','confirmForm',`<input type="hidden" name="action" value="${action}"><input type="hidden" name="id" value="${id}">${image(d)}<h3>${h(d.title)}</h3><p>${desc}</p>`,slide?'Remove slide':'Delete photo','danger')
 }
 if(action.startsWith('retry-')){
   const ch=action.slice(6);
   return popup('Send notification?','retryForm',`<input type="hidden" name="channel" value="${ch}"><input type="hidden" name="id" value="${b.dataset.id}"><p>Send the quotation details to ${h(ch==='mail'?S.alerts.email:S.alerts.wa)}? If an earlier attempt is unconfirmed, this may send a duplicate.</p>`,'Send')
 }
 mutate(b,()=>save({action:['earlier','later'].includes(action)?'moveSlide':action,id,by:action==='earlier'?-1:1}))
});
function draw(){
 actions.innerHTML=refreshButton();
 ({catalogue,carousel,contact,alerts})[tab]()
}
async function load(){
 const n=++serial;
 document.title=sections[tab]+' | Asha Interiors';
 $('title').textContent=sections[tab];$('subtitle').textContent='';
 for(const a of document.querySelectorAll('.nav a'))a.setAttribute('aria-current',a.hash==='#'+tab?'page':'false');
 const reports=['overview','traffic','quotations'].includes(tab);
 actions.innerHTML=reports?period():refreshButton();content.setAttribute('aria-busy','true');
 try{
   const args=new URLSearchParams({days,page:pageNo,filter,q:query});
   const [settings,data]=await Promise.all([!reports||tab==='quotations'?api('settings'):null,reports?api(tab+'?'+args):null]);
   if(n!==serial)return;
   if(settings)S=settings;
   if(tab==='overview')overview(data);
   else if(reports)listing(data,tab==='quotations');
   else draw()
 }catch(e){if(n===serial)content.innerHTML=`<div class="panel padded"><p class="error">${h(e.message)}</p>${button('refresh','Try again')}</div>`}
 finally{if(n===serial)content.removeAttribute('aria-busy')}
}
function navigate(){
 const [key,kind]=location.hash.slice(1).split('/');
 tab=Object.hasOwn(sections,key)?key:location.pathname.startsWith('/quotations')?'quotations':'overview';
 filter=kind&&Object.hasOwn(labels,kind)?kind:'';query='';pageNo=0;
 content.textContent='Loading…';scrollTo(0,0);load()
}
window.addEventListener('hashchange',navigate);navigate();
