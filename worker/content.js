const phoneDigits=s=>s.replace(/\D/g,'');
const cleanNumber=s=>typeof s==='string'&&/^\+?[\d ()-]{10,24}$/.test(s)&&/^[1-9]\d{9,14}$/.test(phoneDigits(s));
const cleanMail=s=>typeof s==='string'&&s.length<=160&&/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(s);
const safeName=(s,n=72)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[<>"\x00-\x1f]/.test(s);
const defaults=()=>({
 revision:0,contact:{phone:'+91 78904 56433',wa:'+91 78904 56433',email:'sharmajisumi7777@gmail.com',instagram:'https://www.instagram.com/asha_interior_official/',facebook:'https://www.facebook.com/share/1A7eVPd7sX/'},
 alerts:{email:'sharmajisumi7777@gmail.com',wa:'',from:'sharmajisumi7777@gmail.com',emailProvider:'gmail',sender:'',template:'asha_quotation',language:'en',emailEnabled:false,waEnabled:false},
 hero:[7,1,2],added:[],hidden:[],covers:{},nextId:1000
});
async function getSettings(db){
 const row=db.rpc?await db.rpc('settings_read'):await db.prepare('SELECT revision,data FROM studio_settings WHERE id=1').first();
 const s=row?{...defaults(),...JSON.parse(row.data),revision:row.revision}:defaults();
 // A legacy Resend credential must never be sent to Google as a password.
 if(s.alerts.emailProvider!=='gmail'){
   delete s.alerts.mailSecret;
   s.alerts.emailEnabled=false;
   s.alerts.from=s.alerts.email||s.contact.email;
   s.alerts.emailProvider='gmail'
 }
 return s
}
async function saveSettings(db,s){
 const {revision,...data}=s;
 const value=JSON.stringify(data);
 const r=db.rpc?{meta:{changes:await db.rpc('settings_save',{revision,data:value})}}:revision===0?
   await db.prepare('INSERT OR IGNORE INTO studio_settings(id,revision,data) VALUES(1,1,?)').bind(value).run():
   await db.prepare('UPDATE studio_settings SET revision=revision+1,data=? WHERE id=1 AND revision=?').bind(value,revision).run();
 if(!r.meta?.changes)throw problem(409,'Someone else updated the site. Refresh and try again.');
 s.revision++
}
function catalogue(s){
 const designs=[...s.added,...base.designs.filter(d=>!s.hidden.includes(d.id))];
 const covers={...base.covers,...s.covers};
 for(const d of designs)if(!Object.hasOwn(covers,d.room))covers[d.room]=d.id;
 return {designs,covers,budgets:base.budgets,timelines:base.timelines,categories:['Full home',...Object.keys(covers).filter(x=>x!=='All')],titles:Object.fromEntries(designs.map(d=>[d.id,d.title]))}
}
function adminSettings(s,env){
 const {designs,covers}=catalogue(s);
 const {mailSecret,gmailSecret,waSecret,...alerts}=s.alerts;
 return {revision:s.revision,hero:s.hero,contact:s.contact,alerts:{...alerts,hasMail:!!gmailSecret,hasWA:!!waSecret,secure:!!env.STUDIO_KEY},
  covers,designs:designs.map(({id,title,room,detail,src,heroOnly})=>({id,title,room,detail,src,heroOnly})),hidden:base.designs.filter(d=>s.hidden.includes(d.id)).map(({id,title,room,src})=>({id,title,room,src}))}
}
const embed=x=>JSON.stringify(x).replaceAll('<','\\u003c');
function homePage(s,owner){
 const {designs,covers}=catalogue(s), c=s.contact;
 const tokens={__WA_NUMBER__:phoneDigits(c.wa),__PHONE_NUMBER__:phoneDigits(c.phone),__PHONE_TEXT__:c.phone,__BUSINESS_EMAIL__:c.email,__INSTA__:escape(c.instagram),__FB__:escape(c.facebook)};
 return page.replace(/__(?:WA_NUMBER|PHONE_NUMBER|PHONE_TEXT|BUSINESS_EMAIL|INSTA|FB)__/g,key=>tokens[key])
   .replace('<!--OWNER_LINK-->',owner?'<a href="/admin">Studio admin</a>':'')
   .replace('/*DYNAMIC_STUDIO*/null',()=>embed({hero:s.hero,contact:c}))
   .replace('/*DESIGNS*/[]',()=>embed(designs))
   .replace('/*COVERS*/{}',()=>embed(covers))
}
function cleanSocial(raw,domain){
 let link;
 try{link=new URL(raw)}catch{throw problem(422,'Please enter a complete '+domain+' link.')}
 if(link.protocol!=='https:'||link.username||link.password||link.port||link.href.length>600||!(link.hostname===domain||link.hostname.endsWith('.'+domain)))throw problem(422,'Use an HTTPS link on '+domain+'.');
 return link.href
}
function setContacts(s,d){
 if(!cleanNumber(d.phone)||!cleanNumber(d.wa)||!cleanMail(d.email))throw problem(422,'Check both numbers with country codes and the email address.');
 s.contact={phone:d.phone,wa:d.wa,email:d.email,instagram:cleanSocial(d.instagram,'instagram.com'),facebook:cleanSocial(d.facebook,'facebook.com')}
}
function imageType(b){
 const tag=i=>String.fromCharCode(...b.slice(i,i+4));
 if(tag(0)==='RIFF'&&tag(8)==='WEBP'&&tag(12).startsWith('VP8'))return 'webp';
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'jpg';
 if(b[0]===137&&tag(1)==='PNG\r'&&b[5]===10&&b[6]===26&&b[7]===10)return 'png';
 throw problem(422,'Choose a JPEG, PNG or WebP photo.')
}
async function upload(req,env,s){
 if(!req.headers.get('content-type')?.startsWith('multipart/form-data'))throw problem(415,'Choose an image.');
 const data=await req.formData(), file=data.get('image'),room=data.get('room'),title=data.get('title'),detail=data.get('detail')||'Interior design',heroOnly=data.get('hero')==='1';
 if(Number(data.get('revision'))!==s.revision)throw problem(409,'Refresh to load the latest photos.');
 if(!file?.size||file.size>4*1024*1024)throw problem(413,'Use a photo up to 4 MB.');
 if(heroOnly&&s.hero.length>=12)throw problem(422,'Remove a slide before adding another.');
 if(!safeName(title)||!safeName(detail,55)||!safeName(room,32)||!(/^[\p{L}\p{M}\d][\p{L}\p{M}\d ’'&-]*$/u.test(room))||/^(all|all spaces|full home|removed|constructor|prototype)$/i.test(room))throw problem(422,'Check the title, folder name and subtitle.');
 const existing=Object.keys(catalogue(s).covers).find(k=>k.toLowerCase()===room.toLowerCase());
 const b=new Uint8Array(await file.arrayBuffer()), ext=imageType(b);
 const key='media/'+crypto.randomUUID()+'.'+ext;
 const item={id:s.nextId++,src:'/'+key,title,room:existing||room,detail,alt:title+' · '+room,description:'',colours:[],materials:[],heroOnly};
 s.added.unshift(item);
 if(heroOnly)s.hero.push(item.id);
 else if(data.get('cover')==='1')s.covers[item.room]=item.id;
 await env.BUCKET.put(key,b,{httpMetadata:{contentType:ext==='jpg'?'image/jpeg':'image/'+ext}});
 try{await saveSettings(env.DB,s)}catch(err){if(err.status===409)await env.BUCKET.delete(key);throw err}
}
async function changeContent(s,d,env){
 const list=catalogue(s).designs,item=list.find(p=>p.id===d.id);
 let remove=null;
 if(d.action==='contact')setContacts(s,d);
 else if(d.action==='alerts')await updateAlerts(s,d,env);
 else if(d.action==='restore'){
   if(!s.hidden.includes(d.id))throw problem(404,'Photo no longer in removed designs.');
   s.hidden=s.hidden.filter(id=>id!==d.id)
 }else{
   if(!item)throw problem(404,'Design not found.');
   const i=s.hero.indexOf(item.id);
   if(d.action==='cover'&&!item.heroOnly)s.covers[item.room]=item.id;
   else if(d.action==='addSlide'&&i<0&&s.hero.length<12)s.hero.push(item.id);
   else if(d.action==='moveSlide'&&i>=0&&[1,-1].includes(d.by)&&s.hero[i+d.by]!=null){
     s.hero.splice(i,1);s.hero.splice(i+d.by,0,item.id)
   }else if(d.action==='removePhoto'||(d.action==='removeSlide'&&i!==-1)){
     if(i!==-1&&s.hero.length===1)throw problem(422,'Add another slide before removing the last one.');
     s.hero=s.hero.filter(id=>id!==item.id);
     if(item.heroOnly||d.action==='removePhoto'){
       if(item.src.startsWith('/media/')){
         s.added=s.added.filter(p=>p.id!==item.id);remove=item.src.slice(1);
       }else s.hidden.push(item.id);
       for(const [key,id] of Object.entries(s.covers))if(id===item.id)delete s.covers[key]
     }
   }else throw problem(422,'This change is unavailable. Check the slide order or refresh the page.')
 }
 await saveSettings(env.DB,s);
 if(remove)await env.BUCKET.delete(remove)
}
async function media(path,env,head){
 if(!/^\/media\/[a-f0-9-]{36}\.(webp|jpg|png)$/.test(path))return fail(404);
 const file=await env.BUCKET.get(path.slice(1));
 if(!file)return fail(404);
 return new Response(head?null:file.body,{headers:{'Content-Type':file.httpMetadata.contentType,'Cache-Control':'private, max-age=600','X-Content-Type-Options':'nosniff'}})
}
