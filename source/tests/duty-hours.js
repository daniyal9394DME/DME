const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Duty hours by department and the date range (p97): PGT attendance → Duty hours: duty timings can be added, changed
   and deleted; each department picks its usual duty and its grace minutes; PGTs are checked against them. Date range:
   pick any dates (or This week, Last week, ...) and see each PGT's duty days, present, late, absent, left early and
   attendance %, with Excel. Settings links to the tab. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
// these checks are for the duty-hours mode: morning check-in (p105) off
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),mc:{off:true}};persist()});
// these checks are for the usual-duty rules: duty from punches (p99, Cardiology) is tested in duty-from-punches.js
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),auto:{'General Cardiology':{on:false},'Cardiology':{on:false}}};persist()});
const S=await d.evaluate(()=>{const mon=brevMon(iso(TODAY)),from=bioAdd(mon,-7),days=[from,bioAdd(from,1)];
 const ok=p=>days.every(D=>!bioWhy(p,D));const by={};surPop().filter(ok).forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});
 const sp=Object.keys(by),s1=sp[0],s2=sp.find(s=>s!==s1),a=by[s1][0],c=by[s2][0];
 DB.pgts.forEach(p=>{p.bioNo=''});a.bioNo='911';c.bioNo='912';DB.bioex=[];DB.bioduty=[];DB.settings.bio={...(DB.settings.bio||{}),grace:15,dept:{}};delete DB.settings.bio.duties;
 const P=(u,D,t)=>DB.bioLocal.push({u,t:D+' '+t+':00'});DB.bioLocal=[];
 P('911',days[0],'08:25');P('911',days[0],'17:02');P('911',days[1],'08:25');P('911',days[1],'14:00');
 P('912',days[0],'08:20');P('912',days[0],'14:05');
 BIO.key='';persist();return{s1,s2,from,days,a:{id:a.id,name:a.name},c:{id:c.id,name:c.name}}});
await d.evaluate(()=>{UI.bioView='day';location.hash='#bio'});await d.waitForTimeout(600);
expect(!!(await d.$('[data-bioview="duty"]'))&&!!(await d.$('[data-bioview="range"]')),'attendance page: "Date range" and "Duty hours" tabs');
/* duty hours */
await d.click('[data-bioview="duty"]');await d.waitForTimeout(500);
const n0=await d.$$eval('#bd-duties tbody tr',t=>t.length);
await d.click('[data-act="bd-dadd"]');await d.waitForTimeout(300);
expect(await d.$$eval('#bd-duties tbody tr',t=>t.length)===n0+1,'a duty timing can be added');
const i=n0;await d.fill(`[data-bdd="${i}.n"]`,'Day 8 to 5');await d.dispatchEvent(`[data-bdd="${i}.n"]`,'change');await d.waitForTimeout(150);
await d.fill(`[data-bdd="${i}.t"]`,'17:00');await d.dispatchEvent(`[data-bdd="${i}.t"]`,'change');await d.waitForTimeout(300);
const W=await d.evaluate(()=>bdDuties());const k=W[i].k;
expect(W[i].n==='Day 8 to 5'&&W[i].f==='08:00'&&W[i].t==='17:00','its name and hours are saved: '+JSON.stringify(W[i]));
await d.selectOption(`select[data-bddk="${S.s1}"]`,k);await d.waitForTimeout(300);
await d.selectOption(`select[data-bddg="${S.s1}"]`,'30');await d.waitForTimeout(300);
const dep=await d.evaluate(s=>({m:DB.settings.bio.dept[s],late:document.querySelector(`tr[data-bddep="${s}"] .bd-late`).textContent}),S.s1);
expect(dep.m&&dep.m.k===k&&dep.m.g===30&&dep.late==='08:30','the department\'s usual duty and grace are saved; late after 08:30: '+JSON.stringify(dep));
expect(await d.evaluate(s=>bdGrace(s)===15&&bdUsual({spec:s}).k===bdDuties()[0].k,S.s2),'another department keeps the default duty and the usual grace');
/* the days are checked against them */
await d.evaluate(async([f,t])=>{await bioLoad(f,t,true)},[S.days[0],S.days[1]]);
const day=(D,id)=>d.evaluate(([D,id])=>{const r=bioDay(D).rows.find(x=>x.p.id===id);return r&&{st:r.st,notes:r.notes.join(' · ')}},[D,id]);
let x=await day(S.days[0],S.a.id);expect(x&&x.st==='Present','08:25 with 30 minutes grace on an 8 to 5 duty: present: '+JSON.stringify(x));
x=await day(S.days[1],S.a.id);expect(x&&x.st==='Present'&&/left at 14:00, duty till 17:00/.test(x.notes),'out at 14:00 on an 8 to 5 duty: left early: '+JSON.stringify(x));
x=await day(S.days[0],S.c.id);expect(x&&x.st==='Late'&&/20 min after 08:00/.test(x.notes),'08:20 in a department with 15 minutes grace: late: '+JSON.stringify(x));
/* the day's Duty form says the department's usual duty */
await d.evaluate(D=>{UI.bioView='day';UI.bioD=D;render()},S.days[0]);await d.waitForTimeout(400);
await d.evaluate(id=>sheetBdSet(DB.pgts.find(p=>p.id===id),UI.bioD),S.a.id);await d.waitForTimeout(300);
expect(/Usual duty: Day 8 to 5/.test(await d.textContent('.sheet select[name="k"]')),'the day\'s Duty form shows the department\'s usual duty');
await d.evaluate(()=>closeSheet());
/* date range */
await d.click('[data-bioview="range"]');await d.waitForTimeout(400);
expect(!!(await d.$('#rg-f'))&&!!(await d.$('#rg-t'))&&!!(await d.$('[data-rgq="lw"]')),'date range: from and to pickers and quick choices');
await d.evaluate(([f,t])=>{const a=document.getElementById('rg-f'),b=document.getElementById('rg-t');a.value=f;a.dispatchEvent(new Event('change',{bubbles:true}));},[S.days[0],S.days[1]]);await d.waitForTimeout(200);
await d.evaluate(t=>{const b=document.getElementById('rg-t');b.value=t;b.dispatchEvent(new Event('change',{bubbles:true}))},S.days[1]);await d.waitForTimeout(800);
const row=n=>d.evaluate(n=>{const tr=[...document.querySelectorAll('#rg-tbl tbody tr')].find(t=>t.textContent.includes(n));return tr?[...tr.querySelectorAll('td')].map(t=>t.textContent.replace(/\s+/g,' ').trim()):null},n);
let A=await row(S.a.name),C=await row(S.c.name);
expect(/2 days/.test(await d.textContent('#bio-range h3')),'the heading gives the dates and number of days: '+(await d.textContent('#bio-range h3')));
expect(A&&A[3]==='2'&&A[4]==='2'&&A[5]==='0'&&A[6]==='0'&&A[7]==='1'&&A[10]==='100%'&&/Day 8 to 5/.test(A[2])&&/grace 30 min/.test(A[2]),'PGT on 8 to 5: 2 duty days, 2 present, left early once, 100%: '+(A&&A.join(' | ')));
expect(C&&C[3]==='2'&&C[4]==='1'&&/^1/.test(C[5])&&C[6]==='1'&&C[10]==='50%','other PGT: 1 late, 1 absent, 50%: '+(C&&C.join(' | ')));
await d.click('[data-rgfl="abs"]');await d.waitForTimeout(300);
expect(!!(await row(S.c.name))&&!(await row(S.a.name)),'"Absent" keeps only PGTs with an absent day');
await d.click('[data-rgfl="all"]');await d.waitForTimeout(300);
const [dl]=await Promise.all([d.waitForEvent('download',{timeout:10000}).catch(()=>null),d.click('[data-export="bio"]')]);
expect(!!dl&&/to/.test(dl.suggestedFilename()),'Excel of the date range: '+(dl&&dl.suggestedFilename()));
await d.click('[data-rgq="lw"]');await d.waitForTimeout(500);
expect(await d.evaluate(f=>UI.rgF===f&&UI.rgT===bioAdd(f,6),S.from),'"Last week" picks Monday to Sunday of last week');
await d.evaluate(()=>{const a=document.getElementById('rg-f');a.value='2025-01-01';a.dispatchEvent(new Event('change',{bubbles:true}))});await d.waitForTimeout(300);
expect(/62 days or fewer/.test(await d.textContent('main')),'more than 62 days: asks for a shorter period');
/* deleting a duty a department uses: back to the default */
await d.click('[data-bioview="duty"]');await d.waitForTimeout(400);
const ri=await d.evaluate(k=>bdDuties().findIndex(x=>x.k===k),k);
await d.click(`[data-act="bd-drem"][data-i="${ri}"]`);await d.waitForTimeout(150);await d.click(`[data-act="bd-drem"][data-i="${ri}"]`);await d.waitForTimeout(300);
expect(await d.evaluate(([k,s])=>!bdDuties().some(x=>x.k===k)&&bdUsual({spec:s}).k===bdDuties()[0].k,[k,S.s1]),'a duty timing can be deleted; its department goes back to the default');
/* settings link */
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(600);
expect(!!(await d.$('#bd-set-link a[data-bioview="duty"]'))&&!(await d.$('#set-bio #bd-duties')),'Settings links to the Duty hours tab');
/* phone */
await d.setViewportSize({width:390,height:844});await d.evaluate(()=>{UI.bioView='duty';location.hash='#bio'});await d.waitForTimeout(600);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Duty hours fits a phone');
await d.evaluate(()=>{UI.bioView='range';render()});await d.waitForTimeout(500);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Date range fits a phone');
await d.screenshot({path:OUT+'duty-range-phone.png'});
await b.close()})();
