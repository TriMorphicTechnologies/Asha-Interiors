const problem=(status,message)=>Object.assign(new Error(message),{status});
function defer(ctx,action){
 const task=action.catch(()=>console.error('A background update failed.'));
 if(ctx?.waitUntil)ctx.waitUntil(task)
}
function checkPost(req,limit=16384){
 if(req.method!=='POST')throw problem(405,'Use POST.');
 if(Number(req.headers.get('content-length'))>limit)throw problem(413,'Upload too large.');
 const origin=req.headers.get('origin');
 if(origin&&origin!==new URL(req.url).origin)throw problem(403,'Invalid origin.');
 if(req.headers.get('sec-fetch-site')==='cross-site')throw problem(403,'Invalid source.')
}
async function input(req){
 checkPost(req);
 if(!req.headers.get('content-type')?.startsWith('application/json'))throw problem(415,'Send JSON.');
 try{
   const raw=await req.text();
   if(raw.length>16384)throw Error();
   const data=JSON.parse(raw);
   if(!data||typeof data!=='object')throw Error();
   return data
 }catch{throw problem(400,'Check your input.')}
}
async function manage(req,url,env){
 if(!isOwner(env))return new Response('Not found',{status:404,headers:privateHeaders});
 const route=url.pathname.replace(/\/$/,''),db=env.DB;
 if(req.method==='GET'){
   if(route==='/admin'||route==='/quotations')return asHTML(adminPage,{'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",'Referrer-Policy':'same-origin'});
   if(route==='/api/admin/overview')return json(await overview(db,url));
   if(route==='/api/admin/traffic'||route==='/api/admin/quotations')return json(await listing(db,url,route.endsWith('quotations')));
   if(route==='/api/admin/settings')return json(adminSettings(await getSettings(db),env));
   return fail(404)
 }
 checkPost(req,7*1024*1024);
 if(req.headers.get('x-studio')!=='1')return fail(403);
 const s=await getSettings(db);
 if(route==='/api/admin/upload')await upload(req,env,s);
 else{
   const d=await input(req);
   if(route==='/api/admin/test-email'){
     if(d.revision!==s.revision)throw problem(409,'Refresh before sending a test.');
     return testMail(s,d,env)
   }
   if(route==='/api/admin/quotations'){
     if(typeof d.id!=='string'||d.id.length!==36)throw problem(400,'Missing request ID.');
     if(d.action==='stage'&&stages.includes(d.stage)){
       const changes=db.rpc?await db.rpc('stage',{stage:d.stage,id:d.id}):
         (await db.prepare('UPDATE quotation_requests SET stage=? WHERE id=?').bind(d.stage,d.id).run()).meta.changes;
       if(!changes)throw problem(404,'Request not found.')
     }else if(d.action==='retry')await dispatchOne(env,s,d.id,d.channel);
     else return fail(422);
     return json({ok:true})
   }
   if(route!=='/api/admin/settings')return fail(404);
   if(d.revision!==s.revision)throw problem(409,'Please refresh before saving. Another change was made.');
   await changeContent(s,d,env)
 }
 return json(adminSettings(s,env))
}
async function route(request,env,ctx){
 const url=new URL(request.url),path=url.pathname;
 if(/^\/(?:admin|quotations|api\/admin)(?:\/|$)/.test(path))return manage(request,url,env);
 if(path==='/api/quotations'){checkPost(request);return receive(request,env,ctx)}
 if(path==='/api/activity'){
   const d=await input(request);
   if(!['call','whatsapp'].includes(d.event)||!['Footer','Consultation'].includes(d.source))return fail(422);
   await logEvent(request,env.DB,d.event,d.source);return json({ok:true})
 }
 if(!['GET','HEAD'].includes(request.method))return fail(405);
 const head=request.method==='HEAD';
 if(path==='/'||path==='/index.html'){
   const [s,owner]=await Promise.all([getSettings(env.DB),isOwner(env)]);
   if(!head&&!/prefetch/i.test(request.headers.get('sec-purpose')||''))defer(ctx,logEvent(request,env.DB,'view','Website'));
   return asHTML(head?null:homePage(s,owner),{'Referrer-Policy':'same-origin'})
 }
 if(path.startsWith('/media/'))return media(path,env,head);
 if(Object.hasOwn(photos,path)){
   const bytes=head?null:Uint8Array.from(atob(photos[path]),c=>c.charCodeAt(0));
   return new Response(bytes,{headers:{'Content-Type':path.endsWith('.webp')?'image/webp':'image/jpeg','Cache-Control':'private, max-age=86400'}})
 }
 return new Response('Not found',{status:404})
}
export default {async fetch(request,env,ctx){
 try{return await route(request,env,ctx)}
 catch(err){
   if(!err.status)console.error('Site request could not be completed.');
   return json({error:err.status?err.message:'Something went wrong. Please refresh and try again.'},err.status||503)
 }
}};
