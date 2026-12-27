function visitor(request){
 const agent=request.headers.get('user-agent')||'';
 const cf=request.cf||{};
 const location=[cf.city,cf.region,cf.country||request.headers.get('cf-ipcountry')].filter(v=>v&&v!=='XX'&&v!=='T1').join(', ').slice(0,120)||'Unavailable';
 const browser=/Edg(e|A|iOS)?\//.test(agent)?'Edge':/OPR|Opera/.test(agent)?'Opera':/SamsungBrowser/.test(agent)?'Samsung Internet':/Firefox|FxiOS/.test(agent)?'Firefox':/Chrome|CriOS/.test(agent)?'Chrome':/Safari/.test(agent)?'Safari':'Other';
 const device=/Bot|crawler|spider/i.test(agent)?'Bot':/iPad|Tablet|Android(?!.*Mobile)|Macintosh.*Mobile/i.test(agent)?'Tablet':/Mobile|Android|iPhone/i.test(agent)?'Mobile':agent?'Desktop':'Unknown';
 return {location,browser,device}
}
async function logEvent(request,db,event,source){
 const {location,browser,device}=visitor(request);
 if(db.rpc)return db.rpc('log',{event,source,location,browser,device});
 return db.prepare('INSERT INTO traffic(event,source,location,browser,device) VALUES (?,?,?,?,?)').bind(event,source,location,browser,device).run()
}
function range(url){
 const days=Number(url.searchParams.get('days'))||0;
 if(![1,7,30,90].includes(days))return '0001-01-01 00:00:00';
 const t=new Date(Date.now()+19800000);
 t.setUTCHours(0,0,0,0);
 return new Date(t.getTime()-19800000-(days-1)*86400000).toISOString().slice(0,19).replace('T',' ')
}
const many=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
async function overview(db,url){
 const start=range(url);
 if(db.rpc)return db.rpc('overview',{start});
 const [traffic,totals,days,devices,browsers,places,recent]=await Promise.all([
  many(db,'SELECT event,COUNT(*) n FROM traffic WHERE created>=? GROUP BY event',start),
  db.prepare("SELECT COUNT(*) n,COUNT(CASE WHEN stage='New' THEN 1 END) fresh FROM quotation_requests WHERE received_at>=?").bind(start).first(),
  many(db,"SELECT date(created,'+330 minutes') day,COUNT(*) n FROM traffic WHERE event='view' AND created>=? GROUP BY day ORDER BY day",start),
  ...['device','browser','location'].map(field=>many(db,'SELECT '+field+' label,COUNT(*) n FROM traffic WHERE created>=? AND event=\'view\' GROUP BY '+field+' ORDER BY n DESC LIMIT 8',start)),
  many(db,'SELECT * FROM traffic WHERE created>=? ORDER BY id DESC LIMIT 6',start)
 ]);
 return {counts:{view:0,call:0,whatsapp:0,...Object.fromEntries(traffic.map(t=>[t.event,t.n])),quotes:totals.n,fresh:totals.fresh},days,devices,browsers,places,recent}
}
const stages=['New','Contacted','Quoted','Won','Closed'];
async function listing(db,url,quotes){
 const start=range(url),type=url.searchParams.get('filter'),search=(url.searchParams.get('q')||'').trim().slice(0,100);
 const page=Math.max(0,Math.min(100000,Math.floor(Number(url.searchParams.get('page'))||0)));
 if(db.rpc)return db.rpc('list',{start,quotes,page,search,filter:(quotes?stages:['view','call','whatsapp']).includes(type)?type:''});
 const args=[start],table=quotes?'quotation_requests':'traffic';
 let where=quotes?'received_at>=?':'created>=?';
 if((quotes?stages:['view','call','whatsapp']).includes(type)){where+=quotes?' AND stage=?':' AND event=?';args.push(type)}
 if(search){
   const cols=quotes?['name','phone','email','city','spaces','designs']:['location','browser','device','source'];
   where+=' AND ('+cols.map(col=>'instr(lower('+col+'),lower(?))>0').join(' OR ')+')';
   args.push(...cols.map(()=>search))
 }
 const baseSql=' FROM '+table+' WHERE '+where;
 const [items,count]=await Promise.all([many(db,'SELECT *'+baseSql+' ORDER BY rowid DESC LIMIT 20 OFFSET ?',...args,page*20),db.prepare('SELECT COUNT(*) n'+baseSql).bind(...args).first()]);
 return {items,total:count.n,page}
}
