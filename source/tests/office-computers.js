const path=require('path'),fs=require('fs'),http=require('http'),{execFileSync}=require('child_process');const N=path.join(__dirname,'node_modules')+'/';
/* Office computers on the Fingerprint machine page (p96, sql/21_bio_key_manage.sql):
   database (when PGURL is set): only Admins; a new settings file for a computer makes a new key and the old one keeps
   working until the new one is first used, then it is switched off by itself; a computer must be switched off before
   it is deleted; the settings in the file are kept without the key.
   screens (the live page with a stand-in database): Settings file / Switch off on a working computer, Delete on one
   switched off; the settings file sheet shows what the computer was set up with and downloads a new file with the
   same settings and a new key. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{
const PG=process.env.PGURL;
if(PG){const sql=q=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-f','-'],{encoding:'utf8',input:q+';'}).trim();
 const admin='22222222-2222-2222-2222-222222222222',ed='33333333-3333-3333-3333-333333333333';
 sql(`insert into dme_staff(email,name,role,active,uid) values('bio-admin@example.org','Test Admin','Admin',true,'${admin}'),('bio-ed@example.org','Test Editor','Editor',true,'${ed}') on conflict(email) do update set role=excluded.role,active=true,uid=excluded.uid`);
 const as=(e,u)=>`set request.jwt.claims='{"email":"${e}"}';set request.jwt.claim.sub='${u}';`,A=as('bio-admin@example.org',admin),E=as('bio-ed@example.org',ed);
 const J=q=>{const o=sql(q).split('\n').filter(Boolean).pop();return JSON.parse(o)};
 sql("delete from dme_bio_key where label like 'TestPC%'");
 const k1=J(A+"select dme_bio_key_new('TestPC one')");
 expect(J(E+`select dme_bio_key_conf(${k1.id},'{"ip":"10.0.0.9"}')`).error==='not_admin'&&J(E+`select dme_bio_key_again(${k1.id})`).error==='not_admin'&&J(E+`select dme_bio_key_del(${k1.id})`).error==='not_admin','only Admins keep settings, make a file again or delete');
 expect(J(A+`select dme_bio_key_conf(${k1.id},'{"ip":"10.0.0.9","port":4370,"minutes":5,"clock":true}')`).ok,'the settings written in the file are kept');
 let L=J(A+'select dme_bio_keys()').keys.find(k=>k.id===k1.id);expect(L&&L.conf&&L.conf.ip==='10.0.0.9'&&!('key' in L.conf),'Admins see the settings (no key): '+JSON.stringify(L&&L.conf));
 L=J(E+'select dme_bio_keys()').keys.find(k=>k.id===k1.id);expect(L&&L.conf===null,'others do not see the settings');
 sql(`select dme_bio_cmd_next('${k1.key}','1.4')`);
 const k2=J(A+`select dme_bio_key_again(${k1.id})`);
 expect(k2.ok&&/^[0-9a-f]{64}$/.test(k2.key)&&k2.key!==k1.key&&k2.conf&&k2.conf.ip==='10.0.0.9','settings file again: a new key with the same settings');
 const k3=J(A+`select dme_bio_key_again(${k1.id})`),k4=J(A+`select dme_bio_key_again(${k2.id})`);
 expect(sql(`select count(*) from dme_bio_key where replaces=${k1.id}`)==='3','made three times before use (once from a file not used yet): all three wait for the same computer');
 expect(sql(`select count(*) from dme_bio_key where id in (${k2.id},${k3.id},${k4.id}) and not revoked`)==='3','every file made works until one is used');
 expect(!J(`select dme_bio_cmd_next('${k1.key}','1.4')`).error,'the old file keeps working until the new one is used');
 expect(sql(`select revoked from dme_bio_key where id=${k1.id}`)==='f','old computer still on');
 expect(!J(`select dme_bio_cmd_next('${k3.key}','1.4')`).error,'the new file works');
 expect(sql(`select revoked from dme_bio_key where id=${k1.id}`)==='t','once the new file is used, the old one is switched off by itself');
 expect(sql(`select count(*) from dme_bio_key where id in (${k2.id},${k4.id})`)==='0','the other files not used are removed');
 expect(J(`select dme_bio_cmd_next('${k1.key}','1.4')`).error,'the old file no longer works');
 expect(J(A+`select dme_bio_key_del(${k3.id})`).error==='switch_off_first','a working computer must be switched off before it is deleted');
 expect(J(A+`select dme_bio_key_del(${k1.id})`).ok&&sql(`select count(*) from dme_bio_key where id=${k1.id}`)==='0'&&sql(`select replaces is null from dme_bio_key where id=${k3.id}`)==='t','a switched-off computer is deleted');
 J(A+`select dme_bio_key_off(${k3.id})`);expect(J(A+`select dme_bio_key_del(${k3.id})`).ok,'switch off, then delete');
 sql("delete from dme_bio_key where label like 'TestPC%'");
}else console.log('database part skipped: set PGURL');
/* screens */
const root=path.join(__dirname,'..','..'),site=path.join(__dirname,'out','live-site-pc');fs.mkdirSync(site,{recursive:true});
for(const f of ['index.html','sw.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png'])fs.copyFileSync(path.join(root,f),path.join(site,f));
fs.writeFileSync(path.join(site,'config.js'),'window.DME_SUPABASE={url:"https://test.supabase.co",anonKey:"test-anon"};');
const srv=http.createServer((q,s)=>{const f=path.join(site,decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/,'')||'index.html');if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){s.statusCode=404;return s.end()}
 s.setHeader('content-type',f.endsWith('.js')?'application/javascript':f.endsWith('.html')?'text/html':f.endsWith('.png')?'image/png':'application/json');s.end(fs.readFileSync(f))});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const port=srv.address().port;
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1100,height:900},acceptDownloads:true});
await ctx.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({path:N+'@supabase/supabase-js/dist/umd/supabase.js',contentType:'application/javascript'}));
await ctx.route('https://test.supabase.co/**',r=>r.fulfill({status:200,headers:{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'*'},body:'{}'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));
await d.goto(`http://127.0.0.1:${port}/index.html`);await d.waitForTimeout(2500);
await d.evaluate(()=>{DB={pgts:[],faculty:[],creds:[],status:[],rots:[],sups:[],leaves:[],workshops:[],tasks:[],exams:[],orients:[],audit:[],bin:[],events:[],visitors:[],specs:[],sites:[],leaveTypes:[],units:[],uprefs:[],errs:[],accr:[],settings:{}};
 DB.staff=[{name:'Test',email:'t@example.org',role:'Admin',sections:[],seeAll:true}];ME='Test';SYNC.email='t@example.org';
 const now=new Date().toISOString(),K=[{id:1,label:'Office PC',created:'2026-12-01T09:00:00Z',by:'t@example.org',seen:now,sn:'TEST1',info:{ip:'192.168.1.201',version:'1.4',stored:40},off:false},
  {id:2,label:'Old laptop',created:'2026-11-01T09:00:00Z',by:'t@example.org',seen:'2026-11-20T09:00:00Z',sn:'TEST1',info:{ip:'192.168.1.50'},off:true}];
 const X=[{id:1,label:'Office PC',replaces:null,conf:{ip:'192.168.1.201',port:4370,minutes:5,clock:true},ask:now,ver:'1.4',seen:now,off:false,created:K[0].created},{id:2,label:'Old laptop',replaces:null,conf:null,ask:null,seen:K[1].seen,off:true,created:K[1].created}];
 window.__calls=[];let next=3;
 SYNC.sb={rpc:async(n,a)=>{__calls.push([n,a]);
  if(n==='dme_bio_status')return{data:{keys:JSON.parse(JSON.stringify(K)),total:40,today:3},error:null};
  if(n==='dme_bio_keys')return{data:{keys:JSON.parse(JSON.stringify(X))},error:null};
  if(n==='dme_bio_key_del'){const i=K.findIndex(k=>k.id===a.p_id);if(i<0)return{data:{error:'not_found'}};if(!K[i].off)return{data:{error:'switch_off_first'}};K.splice(i,1);X.splice(X.findIndex(k=>k.id===a.p_id),1);return{data:{ok:true},error:null}}
  if(n==='dme_bio_key_again'){const o=K.find(k=>k.id===a.p_id),id=next++;K.push({id,label:o.label,created:new Date().toISOString(),by:'t@example.org',off:false});X.push({id,label:o.label,replaces:o.id,conf:X.find(x=>x.id===o.id).conf,created:new Date().toISOString(),off:false});return{data:{ok:true,id,key:'f'.repeat(64),label:o.label,conf:null},error:null}}
  if(n==='dme_bio_key_conf'){const x=X.find(x=>x.id===a.p_id);if(x)x.conf={...a.p_conf};return{data:{ok:true},error:null}}
  if(n==='dme_bio_key_off'){K.find(k=>k.id===a.p_id).off=true;X.find(k=>k.id===a.p_id).off=true;return{data:{ok:true},error:null}}
  if(n==='dme_bio_cmd_list')return{data:{list:[],asks:[]},error:null};
  return{data:{},error:null}}};
 UI.zkTab='computer';location.hash='#zk';route=parse();render()});
await d.waitForTimeout(1200);
const txt=()=>d.textContent('#set-bio');
expect(!!(await d.$('#set-bio [data-act="bkm-open"][data-id="1"]'))&&!!(await d.$('#set-bio [data-act="biok-off"][data-id="1"]')),'a working computer: Settings file and Switch off');
expect(!!(await d.$('#set-bio [data-act="bkm-del"][data-id="2"]'))&&!(await d.$('#set-bio [data-act="bkm-open"][data-id="2"]')),'a switched-off computer: Delete');
expect(/Machine 192\.168\.1\.201 · every 5 min/.test(await txt()),'the row shows the machine and how often');
await d.click('[data-act="bkm-del"][data-id="2"]');await d.waitForTimeout(200);
expect(/Tap again to delete/.test(await d.textContent('[data-act="bkm-del"][data-id="2"]')),'Delete asks for a second tap');
await d.click('[data-act="bkm-del"][data-id="2"]');await d.waitForTimeout(1200);
expect(!/Old laptop/.test(await txt())&&await d.evaluate(()=>__calls.some(c=>c[0]==='dme_bio_key_del'&&c[1].p_id===2)),'the switched-off computer is deleted');
await d.click('[data-act="bkm-open"][data-id="1"]');await d.waitForTimeout(500);
const sh=await d.textContent('.sheet');
expect(/Office PC/.test(sh)&&/Last sent punches/.test(sh)&&/1\.4/.test(sh)&&await d.inputValue('.sheet input[name="ip"]')==='192.168.1.201','the sheet shows what the computer was set up with');
expect(!!(await d.$('.sheet a[href$="dme-bridge.py"]'))&&!!(await d.$('.sheet a[href$="dme-bridge-start.bat"]')),'the bridge program and start file can be downloaded again');
await d.fill('.sheet input[name="ip"]','');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(!(await d.evaluate(()=>__calls.some(c=>c[0]==='dme_bio_key_again'))),'no IP address: nothing made');
await d.fill('.sheet input[name="ip"]','192.168.1.202');
const [dl]=await Promise.all([d.waitForEvent('download',{timeout:8000}).catch(()=>null),d.click('.sheet [data-act="save"]')]);
let conf=null;if(dl){try{conf=JSON.parse(fs.readFileSync(await dl.path(),'utf8'))}catch(e){}}
expect(dl&&dl.suggestedFilename()==='dme-bridge.json'&&conf&&conf.bridge_key==='f'.repeat(64)&&conf.device_ip==='192.168.1.202'&&conf.every_minutes===5&&conf.label==='Office PC'&&conf.app_url==='https://test.supabase.co','a new settings file: same name and settings, new IP, new key: '+JSON.stringify(conf&&{...conf,app_key:undefined}));
await d.waitForTimeout(800);
expect(/Settings file downloaded/.test(await d.textContent('.sheet'))&&/replacing the old one/.test(await d.textContent('.sheet')),'then it says what to do on the office computer');
expect(await d.evaluate(()=>__calls.some(c=>c[0]==='dme_bio_key_conf'&&c[1].p_conf.ip==='192.168.1.202')),'the new settings are kept (no key)');
await d.click('.sheet [data-act="save"]');await d.waitForTimeout(1500);
expect(/New settings file made/.test(await txt())&&/This one stops when the new file is first used/.test(await txt()),'the list says the new file is waiting and the old one keeps working until then');
await d.setViewportSize({width:390,height:844});await d.waitForTimeout(300);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'fits a phone');
await b.close();srv.close()})();
