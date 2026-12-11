const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* In and out for every day (p89): the "In and out" week view shows every PGT's first punch in and last punch out on
   each day, with filters (absent, late, left early) and Excel; the Where filter (at RIC / not at RIC / one place) on
   the Day, Month and In and out views; Month filters (absent, late, below 75%); a review page shows the whole week. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
// these checks are for the duty-hours mode: morning check-in (p105) off
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),mc:{off:true}};persist()});
// these checks are for the usual-duty rules: duty from punches (p99, Cardiology) is tested in duty-from-punches.js
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),auto:{'General Cardiology':{on:false},'Cardiology':{on:false}}};persist()});
const S=await d.evaluate(()=>{const mon=brevMon(iso(TODAY)),from=bioAdd(mon,-7),days=[0,1,2,3,4,5].map(i=>bioAdd(from,i));
 const ok=p=>days.every(D=>!bioWhy(p,D));const by={};surPop().filter(ok).forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});
 const spec=Object.keys(by).find(s=>by[s].length>=2),[a,c]=by[spec];DB.pgts.forEach(p=>{p.bioNo=''});a.bioNo='901';c.bioNo='902';DB.bioex=[];DB.bioduty=[];
 const P=(u,D,t)=>DB.bioLocal.push({u,t:D+' '+t+':00'});DB.bioLocal=[];
 P('901',days[0],'07:55');P('901',days[0],'14:05');P('901',days[1],'08:11');P('901',days[2],'08:00');P('901',days[4],'08:02');P('901',days[4],'21:10');
 [0,1,2,3,4,5].forEach(i=>{const D=days[i];if(i===0){P('902',D,'08:00');P('902',D,'13:00')}else if(i===2){P('902',D,'11:00');P('902',D,'21:00')}else{P('902',D,'08:00');P('902',D,'21:05')}});
 BIO.key='';persist();return{spec,from,days,a:{id:a.id,name:a.name},c:{id:c.id,name:c.name}}});
await d.evaluate(f=>{UI.bioView='day';UI.ioW=f;location.hash='#bio'},S.from);await d.waitForTimeout(600);
expect(!!(await d.$('[data-bioview="io"]'))&&!!(await d.$('#bio-wh')),'attendance page: "In and out" view and the Where filter');
await d.click('[data-bioview="io"]');await d.waitForTimeout(800);
const row=n=>d.evaluate(n=>{const tr=[...document.querySelectorAll('#io-tbl tbody tr')].find(t=>t.textContent.includes(n));return tr?[...tr.querySelectorAll('td')].map(t=>t.textContent.replace(/\s+/g,' ').trim()):null},n);
let A=await row(S.a.name),C=await row(S.c.name);
expect(A&&/07:55–14:05/.test(A[1])&&/08:02–21:10/.test(A[5])&&/08:11 in · no out/.test(A[2]),'every day with in and out: '+(A&&A.slice(1,7).join(' | ')));
expect(A&&/no punch/.test(A[6])&&/Absent/.test(A[6]),'a day with no punch says so: '+(A&&A[6]));
expect(C&&/08:00–13:00/.test(C[1])&&/11:00–21:00/.test(C[3]),'the other PGT too: '+(C&&C.slice(1,4).join(' | ')));
const rows=()=>d.$$eval('#io-tbl tbody tr',t=>t.length);const all=await rows();
await d.click('[data-iof="late"]');await d.waitForTimeout(300);C=await row(S.c.name);A=await row(S.a.name);
expect(!!C&&!A,'"Late on any day" keeps only the PGT who came late');
await d.click('[data-iof="abs"]');await d.waitForTimeout(300);expect(!!(await row(S.a.name)),'"Absent on any day" lists the absent PGT');
await d.click('[data-iof="all"]');await d.waitForTimeout(300);expect(await rows()===all,'All again');
await d.selectOption('#bio-wh','out');await d.waitForTimeout(300);expect(!(await row(S.a.name)),'Where: "Not at RIC" leaves out PGTs at RIC');
await d.selectOption('#bio-wh','ric');await d.waitForTimeout(300);expect(!!(await row(S.a.name)),'Where: "At RIC" keeps them');
const X=await d.evaluate(()=>{const r=EXPORTS.bio();return{n:r.sheets.length,names:r.sheets.map(s=>s.name||'').join(),file:r.file}});
expect(X.n===2&&/in and out/.test(X.file),'Excel: the week and each day ('+X.file+')');
await d.selectOption('#bio-wh','');await d.waitForTimeout(200);
// month
await d.evaluate(f=>{UI.bioM=f.slice(0,7)},S.days[2]);await d.click('[data-bioview="month"]');await d.waitForTimeout(800);
expect(!!(await d.$('#bio-mf')),'Month: filter chips');
await d.click('[data-biomf="late"]');await d.waitForTimeout(400);const mt=await d.textContent('main');
expect(mt.includes(S.c.name)&&!mt.includes(S.a.name),'Month: "Late at least once"');
await d.click('[data-biomf="all"]');await d.waitForTimeout(200);
// review page
await d.evaluate(()=>{UI.bioView='week';UI.brW=bioAdd(brevMon(iso(TODAY)),-7);location.hash='#bio';render()});await d.waitForTimeout(600);
await d.click('[data-act="brev-make"][data-spec="'+S.spec+'"]');await d.waitForTimeout(800);
const W=await d.textContent('#brev-week').catch(()=>'');
expect(/The whole week/.test(W)&&W.includes('07:55–14:05')&&W.includes('08:00–13:00'),'review page: the whole week with in and out of every PGT');
await d.setViewportSize({width:390,height:844});await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(500);await d.evaluate(()=>{UI.bioView='io';render()});await d.waitForTimeout(700);
expect(await d.$$eval('[data-bioview="io"]',x=>x.length)===1,'one "In and out" button');
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=392),'phone: the page is not wider than the screen');
await d.screenshot({path:OUT+'attendance-io.png'});
await b.close()})();
