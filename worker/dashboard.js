'use strict';
const $=id=>document.getElementById(id),content=$('content'),actions=$('actions'),modal=$('dialog');
const h=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const paths={
overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
traffic:'M3 19V5m0 14h18M6 14l4-5 4 3 6-8m-5 0h5v5',
quotations:'M4 3h16v18H4z M8 8h8m-8 4h8m-8 4h5',
catalogue:'M2 6a2 2 0 0 1 2-2h6l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M2 10h20',
carousel:'M5 4h14v16H5zM1 7v10m22-10v10M5 17l5-5 4 4 2-2 3 3M10 8a1 1 0 1 0 .01 0',
contact:'M3 5h18v14H3zM3 6l9 7 9-7',
alerts:'M5 16h14l-2-3V9a5 5 0 0 0-10 0v4z M10 20q2 2 4 0 M12 2v2',
view:'M2 12Q12 -4 22 12 12 28 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
whatsapp:'M5 18a9 9 0 1 1 4 2l-6 1z M9 8l-1 2q1 5 6 6l2-1-2-2-1 1-3-3 1-1z',
call:'M4 4l4-1 2 5-2 2q1 4 6 6l2-2 5 2-1 4Q5 21 4 4z',
open:'M13 4h7v7m0-7L10 14M9 5H4v15h15v-5',refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
close:'M5 5l14 14M5 19 19 5',menu:'M3 6h18M3 12h18M3 18h18',plus:'M12 4v16M4 12h16',
delete:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',check:'M4 12l5 5 11-11'
};
const icon=k=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const sections={overview:'Overview',traffic:'Traffic',quotations:'Quotations',catalogue:'Catalogue',carousel:'Hero carousel',contact:'Contact & links',alerts:'Notifications'};
$('menu').innerHTML=icon('menu');$('mobileSite').innerHTML=icon('open');$('open').insertAdjacentHTML('afterbegin',icon('open'));
$('nav').innerHTML=Object.entries(sections).map(([k,label])=>(k==='catalogue'?'<div class="group">Website</div>':k==='overview'?'<div class="group">Activity</div>':'')+`<a href="#${k}">${icon(k)}${label}</a>`).join('');
const menu=on=>{document.body.classList.toggle('menuOpen',on);$('menu').setAttribute('aria-expanded',on)};
$('menu').onclick=()=>menu(true);$('shade').onclick=$('nav').onclick=()=>menu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
const fmt=n=>Number(n).toLocaleString('en-IN'),date=t=>new Date(t.includes('T')?t:t.replace(' ','T')+'Z'),display=(t,opt)=>date(t).toLocaleString('en-IN',{...opt,timeZone:'Asia/Kolkata'}),day=t=>display(t,{day:'numeric',month:'short',year:'numeric'}),time=t=>display(t,{hour:'numeric',minute:'2-digit',hour12:true});
const empty=(iconName,label)=>`<div class="empty"><span class="iconbox">${icon(iconName)}</span><span>${h(label)}</span></div>`;
const option=(v,label,selected)=>`<option value="${h(v)}" ${String(v)===String(selected)?'selected':''}>${h(label)}</option>`;
const opt=(values,v)=>values.map(k=>option(k,k,v)).join('');
const button=(action,label,kind='',id='')=>`<button type="button" class="btn ${kind}" data-action="${action}" data-id="${id}">${label}</button>`;
const square=(action,key,label,id='',disabled=false)=>`<button type="button" class="square ${key==='delete'?'danger':''}" aria-label="${h(label)}" title="${h(label)}" data-action="${action}" data-id="${id}" ${disabled?'disabled':''}>${icon(key)}</button>`;
const field=(k,label,value='',type='text',extra='')=>`<label>${label}<input type="${type}" name="${k}" value="${h(value)}" ${extra}></label>`;
const check=(k,label,on=false)=>`<label class="check"><input type="checkbox" name="${k}" ${on?'checked':''}>${label}</label>`;
let S,tab='',days=0,folder='All',pageNo=0,filter='',query='',toastTimer,serial=0,busy=false;
const toast=s=>{clearTimeout(toastTimer);$('toast').textContent=s;toastTimer=setTimeout(()=>$('toast').textContent='',4200)};
async function api(name,payload){
 const init={headers:{'X-Studio':'1'},cache:'no-store'};
 if(payload){
   init.method='POST';init.body=payload instanceof FormData?payload:JSON.stringify(payload);
   if(!(payload instanceof FormData))init.headers['Content-Type']='application/json'
 }
 const r=await fetch('/api/admin/'+name,init);
 const result=await r.json().catch(()=>null);
 if(!r.ok||!result)throw Error(result?.error||'Your session may have expired. Refresh the page to try again.');
 return result
}
const refreshButton=()=>square('refresh','refresh','Refresh');
const period=()=>`<select id="period" aria-label="Date range">${[[0,'All time'],[1,'Today'],[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 90 days']].map(([v,l])=>option(v,l,days)).join('')}</select>`+refreshButton();
const labels={view:'Page view',call:'Call click',whatsapp:'WhatsApp click'};
function table(items){
 if(!items.length)return empty('traffic','No activity for this selection.');
 return `<div class="tablewrap"><table><thead><tr><th>Time · IST</th><th>Activity</th><th>Location</th><th>Browser</th><th>Device</th></tr></thead><tbody>${items.map(x=>`<tr><td>${day(x.created)}<small>${time(x.created)}</small></td><td><span class="badge ${x.event==='call'?'copper':x.event==='whatsapp'?'green':''}">${labels[x.event]}</span>${x.event==='view'?'':'<small>'+h(x.source)+'</small>'}</td><td>${h(x.location)}</td><td>${h(x.browser)}</td><td>${h(x.device)}</td></tr>`).join('')}</tbody></table></div>`
}
function breakdown(title,items,total){
 return `<div class="panel padded"><h2>${title}</h2>${!items.length?empty('traffic','No page views yet.'):'<div class="bars">'+items.map(x=>`<div><div class="flex split"><span>${h(x.label)}</span><b>${fmt(x.n)}</b></div><div class="track"><i style="width:${100*x.n/total}%"></i></div></div>`).join('')+'</div>'}</div>`
}
function chart(daysData){
 const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
 const span=days||Math.min(30,Math.max(7,1+Math.round((Date.parse(today)-Date.parse(daysData[0]?.day||today))/86400000)));
 const rows=Array.from({length:span},(_,i)=>{
   const d=new Date(Date.parse(today)-(span-1-i)*86400000);
   return {label:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}),n:daysData.find(x=>x.day===d.toISOString().slice(0,10))?.n||0}
 });
 const max=Math.max(1,...rows.map(o=>o.n)),caption=x=>x.label+' · '+fmt(x.n)+(x.n===1?' view':' views');
 return `<div class="panel padded"><div class="flex split wrap"><h2>Daily views</h2><small id="hoverDay">${caption(rows.at(-1))}</small></div><div class="chart">${rows.map(x=>`<button class="bar" aria-label="${caption(x)}"><i style="height:${100*x.n/max}%;opacity:${x.n?1:.28}"></i></button>`).join('')}</div><div class="axis"><span>${rows[0].label}</span>${span>2?'<span>'+rows[Math.floor(span/2)].label+'</span>':''}${span>1?'<span>'+rows.at(-1).label+'</span>':''}</div></div>`
}
function overview(d){
 const c=d.counts;
 $('subtitle').textContent=fmt(c.fresh)+' new quotation'+(c.fresh===1?'':'s')+' · India Standard Time';
 content.innerHTML=`<div class="stats">${[['view','Page views'],['quotes','Quotations'],['whatsapp','WhatsApp clicks'],['call','Call clicks']].map(([k,v])=>`<a class="metric" href="#${k==='quotes'?'quotations':'traffic/'+k}"><div class="line">${v}<span class="iconbox">${icon(k==='quotes'?'quotations':k)}</span></div><b>${fmt(c[k])}</b></a>`).join('')}</div>
 <div class="duo">${chart(d.days)}${breakdown('Device type',d.devices,c.view)}</div>
 <div class="panel"><div class="tabletop flex split wrap"><h2>Latest activity</h2><a class="under" href="#traffic">View all</a></div>${table(d.recent)}</div>
 <div class="duo">${breakdown('Top locations',d.places,c.view)}${breakdown('Browsers',d.browsers,c.view)}</div>`;
 for(const b of document.querySelectorAll('.bar'))b.onfocus=b.onpointerenter=()=>{$('hoverDay').textContent=b.getAttribute('aria-label')}
}
const stages=['New','Contacted','Quoted','Won','Closed'];
function channel(q,ch,label){
 const status=q[ch+'_status'];
 const ready=ch==='mail'?S.alerts.emailEnabled:S.alerts.waEnabled;
 const stale=status==='Sending'&&Date.now()-date(q[ch+'_date'])>120000;
 return `<span class="flex wrap"><span class="badge ${status==='Accepted'?'green':status==='Failed'||status==='Unconfirmed'?'copper':''}">${label} · ${stale?'Unconfirmed':h(status)}</span>${ready&&status!=='Accepted'&&(status!=='Sending'||stale)?button('retry-'+ch,'Send '+label,'',q.id):''}</span>`
}
function lead(q){
 const fields=[['City',q.city],['Spaces',q.spaces],['Budget',q.amount_inr?'₹'+fmt(q.amount_inr):q.budget],['Start',q.start_time],['Notes',q.notes],['Designs',q.designs]];
 return `<article class="lead"><div class="flex top split wrap"><div><time>${day(q.received_at)} · ${time(q.received_at)} IST</time><h2>${h(q.name)}</h2></div><select aria-label="Status for ${h(q.name)}" data-stage="${q.id}">${opt(stages,q.stage)}</select></div>
 <div class="flex leadlinks"><a href="tel:${h(q.phone.replace(/[^\d+]/g,''))}">${icon('call')}<span>${h(q.phone)}</span></a><a href="mailto:${encodeURIComponent(q.email).replace('%40','@')}">${icon('contact')}<span>${h(q.email)}</span></a></div>
 <dl>${fields.filter(([,v])=>v).map(([k,v])=>`<div class="${['Notes','Designs'].includes(k)?'long':''}"><dt>${k}</dt><dd>${h(v)}</dd></div>`).join('')}</dl>
 <div class="flex wrap">${channel(q,'mail','Email')}${channel(q,'wa','WhatsApp')}</div></article>`
}
function listing(d,quotes){
 const count=fmt(d.total);
 $('subtitle').textContent=count+(quotes?' quotation request':' recorded event')+(d.total===1?'':'s')+' · India Standard Time';
 const filters=quotes?stages.map(x=>[x,x]):Object.entries(labels);
 content.innerHTML=`<form id="search" class="toolbar"><input type="search" name="query" value="${h(query)}" placeholder="${quotes?'Search name, phone, city or email':'Search location, browser or device'}" aria-label="Search records"><select id="filter" aria-label="Filter records"><option value="">${quotes?'All statuses':'All activity'}</option>${filters.map(([k,v])=>option(k,v,filter)).join('')}</select><button class="btn primary">Search</button>${query||filter?button('reset','Clear'):''}</form>
 ${quotes?(d.items.length?d.items.map(lead).join(''):'<div class="panel">'+empty('quotations','No quotation requests for this selection.')+'</div>'):'<div class="panel">'+table(d.items)+'</div>'}
 <div class="pages"><span>${d.items.length?fmt(d.page*20+1)+'–'+fmt(d.page*20+d.items.length)+' of '+count:'0 results'}</span>${square('prev','prev','Previous page','',!d.page)}${square('next','next','Next page','',(d.page+1)*20>=d.total)}</div>
 <p class="note">${quotes?'Accepted means the provider accepted the notification. Delivery is not confirmed.':'Locations are approximate and may be unavailable. A click records interest, not a completed call or message. Page views include repeat visits.'}</p>`;
 $('search').onsubmit=e=>{e.preventDefault();query=new FormData(e.target).get('query').trim();pageNo=0;load()};
 $('filter').onchange=e=>{filter=e.target.value;pageNo=0;load()}
}
