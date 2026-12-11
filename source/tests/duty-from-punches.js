const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Cardiology: each day's duty worked out from the punches (p99), the reorganised PGT attendance page,
   hours in hospital and the report. Made-up PGTs and punches. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));await d.goto(U);await d.waitForTimeout(1200);
// these checks are for the duty-hours mode: morning check-in (p105) off
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),mc:{off:true}};persist()});
/* a Monday three weeks back; no off days, no holidays, so every day is a duty day */
const S=await d.evaluate(()=>{const mon=x=>{const t=P(x);t.setDate(t.getDate()-((t.getDay()+6)%7));return iso(t)};const M=bioAdd(mon(iso(TODAY)),-21);
 DB.settings.bio={...(DB.settings.bio||{}),off:[],grace:10,early:15,dup:15,day:"05:00",auto:{Cardiology:{on:true,v2:1}}};DB.settings.bioHol=[];DB.leaves=[];DB.bioex=[];DB.bioduty=[];
 const C=DB.pgts.filter(p=>p.reg==='Verified'&&(CUR.get(p.id)||{}).active!==false&&(CUR.get(p.id)||{}).pk!=='rot'&&(CUR.get(p.id)||{}).pk!=='pause');
 const card=C.slice(0,8),oth=C.find(p=>!card.includes(p));card.forEach((p,i)=>{p.spec='Cardiology';p.bioNo=String(201+i);p.start=bioAdd(M,-400)});oth.spec=oth.spec==='Cardiology'?'Cardiac Surgery':oth.spec;oth.bioNo='299';oth.start=bioAdd(M,-400);
 const L=[],add=(no,day,hm,v)=>L.push({u:no,t:bioAdd(M,day)+' '+hm+':00',...(v!=null?{v}:{})});
 // 201: morning station (08:02–14:05)                          day 0
 add('201',0,'08:02');add('201',0,'14:05');
 // 202: morning + evening ER, late (08:25–21:03)                day 0
 add('202',0,'08:25');add('202',0,'21:03');
 // 203: night ER with a gap: 08:00–14:00, 21:05–08:02 next day; day 1 post-call
 add('203',0,'07:58');add('203',0,'14:01');add('203',0,'21:05');add('203',1,'08:02');
 // 204: stayed 08:00–08:00 next day (night ER or 24-hour): unclear; day 1 post-call
 add('204',0,'08:01');add('204',1,'08:03');
 // 205: morning station, forgot the out punch; next day normal (08:00–14:00)
 add('205',0,'08:04');add('205',1,'07:59');add('205',1,'14:02');
 // 206: came at 10:40 (far from 08:00), left 14:00: unclear, morning station from the out, late
 add('206',0,'10:40');add('206',0,'14:03');
 // 207: night ER, forgot the 21:00 punch: 08:00, 14:00, next 08:00, nothing more next day
 add('207',0,'08:00');add('207',0,'14:00');add('207',1,'08:05');
 // 208: uses the keys; day 0 morning station, next morning 08:00 marked check-in, nothing else: a new day, not a night
 add('208',0,'08:00',0);add('208',0,'14:00',1);add('208',1,'08:00',0);
 // the other department keeps the usual duty
 add('299',0,'08:00');add('299',0,'14:00');
 DB.bioLocal=L;DB.bioUsers=[];persist();BIO.key='';return{M,card:card.map(p=>p.id),oth:oth.id,othSpec:oth.spec}});
const day=async(D)=>d.evaluate(async D=>{await bioLoad(D,D,true);const r=bioDay(D).rows;const o={};r.forEach(x=>{if(x.no)o[x.no]={st:x.st,why:x.why||'',k:x.cd?x.cd.k:'',lv:x.cd?x.cd.level:'',miss:x.miss||0,notes:(x.notes||[]).join(' | '),hrs:x.hrs,flag:!!x.bdFlag,bdK:x.bdK||''}});return o},D);
const D0=await d.evaluate(M=>M,S.M),D1=await d.evaluate(M=>bioAdd(M,1),S.M);
let a=await day(D0);
expect(a['201'].k==='M'&&a['201'].st==='Present'&&a['201'].lv==='clear'&&a['201'].hrs===6.1,'08:02–14:05: morning station, present, clear, 6.1 h ('+JSON.stringify(a['201'])+')');
expect(a['202'].k==='E'&&a['202'].st==='Late'&&/25 min after 08:00/.test(a['202'].notes),'08:25–21:03: morning + evening ER, late by 25 min');
expect(a['203'].k==='N'&&a['203'].st==='Present'&&a['203'].lv==='clear'&&a['203'].hrs===17,'08:00–14:00 and 21:05–08:02: night ER, present, 17 h in hospital ('+JSON.stringify(a['203'])+')');
expect(a['204'].k==='O'&&a['204'].lv==='unclear'&&a['204'].flag&&/to confirm/.test(a['204'].notes),'08:01 to 08:03 next day: night ER or 24-hour, for the department to confirm '+JSON.stringify(a['204']));
expect(a['205'].k==='M'&&a['205'].lv==='probable'&&a['205'].miss===1&&/no out punch/.test(a['205'].notes),'forgot the out punch, came next day as usual: morning station, probable, one missed punch');
expect(a['206'].k==='M'&&a['206'].lv==='unclear'&&a['206'].st==='Late','in at 10:40: unclear, morning station from the out time, late ('+JSON.stringify(a['206'])+')');
expect(a['207'].k==='N'&&a['207'].lv==='probable'&&/no 21:00 punch/.test(a['207'].notes),'08:00, 14:00, next 08:00: night ER with the 21:00 punch missed');
expect(a['208'].k==='M'&&a['208'].lv==='clear','check-in key on the next morning\'s punch: not the end of a night');
expect(!a['299'].k&&a['299'].st==='Present','another department keeps its usual duty');
let b2=await day(D1);
expect(b2['203'].why==='Post-call day off'&&b2['204'].why==='Post-call day off'&&b2['207'].why==='Post-call day off','after a night ER or 24-hour: post-call day off');
expect(b2['205'].k==='M'&&b2['205'].st==='Present','the next day after a forgotten out punch is an ordinary day');
expect(b2['208'].st==='Present'&&/no out punch/.test(b2['208'].notes),'the key user\'s next day: present, no out punch');
expect(b2['201'].st==='Absent'&&b2['202'].st==='Absent','no punch, no post-call, no leave: absent');
// the department confirms a 24-hour duty: the day becomes clear
await d.evaluate(([p,D])=>{bdSet(p,D,'w','',{src:'test'});persist()},[S.card[3],D0]);a=await day(D0);
expect(a['204'].lv==='clear'&&a['204'].st==='Present','confirmed 24-hour duty: clear');
// off days stay off: punches shown, nothing counted
await d.evaluate(D=>{DB.settings.bio.off=[P(D).getDay()];persist()},D0);a=await day(D0);
expect(a['201'].why==='Weekly off'&&a['201'].st==='Came (not on duty)'&&/Morning station/.test(a['201'].notes),'weekly off: came, duty shown, nothing counted');
await d.evaluate(()=>{DB.settings.bio.off=[];persist()});
// switch it off for Cardiology: usual duty again
await d.evaluate(()=>{cdAll().Cardiology={on:false};persist()});a=await day(D0);expect(!a['203'].k,'switched off: Cardiology back on the usual duty');
await d.evaluate(()=>{cdAll().Cardiology={on:true,v2:1};persist()});
// ---- the page
await d.evaluate(()=>{location.hash='#bio';UI.bioView='day';UI.bioSp='';render()});await d.waitForTimeout(500);
const tabs=await d.$$eval('.att-tabs [data-bioview]',x=>x.map(y=>y.textContent));expect(tabs.join('|')==='Day|Week|Month|Hours in hospital|Report|Weekly review|Duty hours','view tabs: '+tabs.join(' | '));
expect(!!(await d.$('.att-specs [data-biosp="Cardiology"] .att-tag')),'department chips; Cardiology marked auto');
expect((await d.$$('main .head .actions > *')).length<=2&&!!(await d.$('main .head details.more-acts')),'actions in one place: Excel and More');
await d.click('.att-specs [data-biosp="Cardiology"]');await d.evaluate(D=>{UI.bioD=D;render()},D0);await d.waitForTimeout(400);
expect(/Cardiology: each day's duty is worked out from the punches/.test(await d.textContent('#cd-note')),'note: duty from punches');
const nm=await d.$$eval('main table tbody tr',r=>r.length);expect(nm>=8,'day list filtered to Cardiology: '+nm);
// hours in hospital
await d.evaluate(D=>{UI.bioView='hours';UI.bioM=D.slice(0,7);render()},D0);await d.waitForTimeout(600);
const hr=await d.evaluate(id=>{const t=document.querySelector(`#hrs-tbl tr[data-hrspid="${id}"]`);return t?[...t.children].map(c=>c.textContent.trim()):null},S.card[2]);
expect(hr&&hr.includes('17'),'hours in hospital: the night ER PGT has 17 h ('+JSON.stringify(hr)+')');
// report
await d.evaluate(([f,t])=>{UI.bioView='range';UI.rgF=f;UI.rgT=t;render()},[D0,D1]);await d.waitForTimeout(800);
const rs=await d.$$eval('#rep-tbl tbody tr',r=>r.map(x=>[...x.children].map(c=>c.textContent.trim())));
const c=rs.find(r=>r[0]==='Cardiology');expect(c&&c[1]==='8'&&+c[3]>=2&&+c[4]>=2,'report: Cardiology, 8 PGTs, late and absent days counted ('+JSON.stringify(c)+')');
expect(!!(await d.$('[data-act="rep-print"]')),'report can be printed');
// duty hours tab: settings for duty from punches
await d.click('.att-tabs [data-bioview="duty"]');await d.waitForTimeout(400);expect(!!(await d.$('#cd-set [data-cd="Cardiology|on"]:checked')),'Duty hours: Cardiology duty from punches is on');
// the profile: missed punches
await d.evaluate(id=>{location.hash='#pgt-'+id},S.card[6]);await d.waitForTimeout(700);
expect(/Missed punches: \d+ this month, \d+ last month/.test(await d.textContent('#pgt-miss'))&&/Duty worked out from the punches/.test(await d.textContent('#pgt-miss')),'PGT profile: missed punches this month and last month');
await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(400);
// phone
await d.setViewportSize({width:390,height:800});await d.click('.att-tabs [data-bioview="day"]');await d.waitForTimeout(400);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'phone: the page fits the screen');
await b.close()})();
