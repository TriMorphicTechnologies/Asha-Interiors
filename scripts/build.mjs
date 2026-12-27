import {readFileSync as read,writeFileSync,mkdirSync} from 'node:fs';
import {runInNewContext, Script} from 'node:vm';
const html=read('templates/index.html','utf8').replace(/\r\n/g,'\n');
const js=html.split('<script>')[1].split('</script>')[0];
new Script(js);
const decl=name=>{
 const start=js.indexOf('const '+name+'=');
 if(start<0)throw Error('Missing '+name);
 return js.slice(start,js.indexOf(';\n',start)+1);
};
const {images,designs,covers,budgets,timelines}=runInNewContext(['images','designs','covers','budgets','timelines'].map(decl).join('\n')+'\n({images,designs,covers,budgets,timelines})');
// Vercel serves original images from public/. The standalone server serves them itself.
const photos=Object.fromEntries(images.map(path=>['/'+path,read('public/'+path).toString('base64')]));
const page=html.replace(decl('designs'),'const designs=/*DESIGNS*/[];').replace(decl('covers'),'const covers=/*COVERS*/{};');
const mark=html.match(/<symbol id="mark"[\s\S]*?<\/symbol>/)[0];
const adminPage=read('worker/admin.html','utf8').replace('<!--LOGO-->',()=>mark).replace('/*ADMIN_JS*/',()=>['dashboard','editor'].map(n=>read('worker/'+n+'.js','utf8')).join('\n'));
new Script(adminPage.split('<script>')[1].split('</script>')[0]);
const vars={base:{designs,covers,budgets,timelines},photos,page,adminPage};
const code=['quotation','notifications','content','analytics','index'].map(n=>read('worker/'+n+'.js','utf8')).join('\n');
const server=Object.entries(vars).map(([k,v])=>'const '+k+'='+JSON.stringify(v)+';').join('\n')+'\n'+code;
mkdirSync('dist/server',{recursive:true});
writeFileSync('dist/server/index.js',server);
writeFileSync('dist/server/cloud.js',server.replace('const photos='+JSON.stringify(photos)+';', 'const photos={};'));
console.log('Built customer and admin pages with '+images.length+' images.');
