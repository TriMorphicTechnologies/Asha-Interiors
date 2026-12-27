// The build prepends the HTML, catalogue metadata and separate image responses.
const privateHeaders={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(body,status=200)=>Response.json(body,{status,headers:privateHeaders});
const fail=status=>json({received:false},status);
function validRequest(d,config){
 const text=(value,n,optional=false)=>typeof value==='string'&&value.length<=n&&(optional||value.trim().length>0);
 const list=(arr,max,valid)=>Array.isArray(arr)&&arr.length<=max&&new Set(arr).size===arr.length&&arr.every(valid);
 return d&&typeof d.id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(d.id)
  &&text(d.name,80)&&cleanMail(d.email)
  &&text(d.phone,24)&&/^\+?[\d ()-]+$/.test(d.phone)&&/[1-9]/.test(d.phone)&&/^\d{10,15}$/.test(d.phone.replace(/\D/g,''))
  &&text(d.city,48)&&text(d.notes,450,true)
  &&list(d.spaces,config.categories.length,x=>config.categories.includes(x))&&d.spaces.length>0
  &&(!d.spaces.includes('Full home')||d.spaces.length===1)
  &&config.budgets.includes(d.budget)&&config.timelines.includes(d.timing)
  &&(d.budget==='Not Mentioned'?typeof d.amount==='string'&&/^[1-9]\d{0,11}$/.test(d.amount):d.amount==='')
  &&list(d.ids,Object.keys(config.titles).length,x=>Number.isInteger(x)&&Object.hasOwn(config.titles,x))
}
async function receive(request,env,ctx){
 const db=env.DB;
 if(!db)return fail(503);
 const settings=await getSettings(db);
 const config=catalogue(settings);
 if(request.method!=='POST')return fail(405);
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)return fail(403);
 if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return fail(415);
 if(Number(request.headers.get('content-length'))>12288)return fail(413);
 let d;
 try{
   const raw=await request.text();
   if(raw.length>12288)return fail(413);
   d=JSON.parse(raw);
   if(!validRequest(d,config))return fail(422)
 }catch{return fail(400)}
 try{
   const values=[d.id,d.name.trim(),d.email.trim(),d.phone.trim(),d.city.trim(),d.spaces.join(', '),d.budget,
     d.amount?Number(d.amount):null,d.timing,d.notes.trim(),d.ids.map(id=>config.titles[id]).join(', ')];
   const fields='id,name,email,phone,city,spaces,budget,amount_inr,start_time,notes,designs';
   const result=db.rpc?
     {success:true,meta:{changes:await db.rpc('quote_add',Object.fromEntries(fields.split(',').map((k,i)=>[k,values[i]])))}}:
     await db.prepare('INSERT INTO quotation_requests ('+fields+') VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(...values).run();
   if(!result.success)return fail(503);
   if(result.meta.changes===0){
     const existing=db.rpc?await db.rpc('quote_get',{id:d.id}):await db.prepare('SELECT '+fields+' FROM quotation_requests WHERE id=?').bind(d.id).first();
     if(!existing||!fields.split(',').every((k,i)=>existing[k]===values[i]))return fail(409)
   }
   if(result.meta.changes)defer(ctx,notifyBoth(env,settings,d.id));
   return json({received:true},result.meta.changes?201:200)
 }catch{return fail(503)}
}
// The Node adapter authenticates the owner before invoking the Worker.
const isOwner=env=>env.isStudioOwner===true;
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const asHTML=(html,headers={})=>new Response(html,{headers:{...privateHeaders,'Content-Type':'text/html; charset=utf-8',...headers}});
