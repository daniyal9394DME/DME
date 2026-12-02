const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* On a phone, no page is wider than the screen: wide tables scroll inside their own box. Every menu page, some records,
   every exam (each tab, fold-outs open), workshops, rotating trainees and observers, at 390 px. Regression: the exam
   "Marks by paper" table stretched its box, and so the whole page, on phones (Dec 2026). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1200);
const routes=await d.evaluate(()=>{const r=NAV.map(n=>n[0]).filter(k=>k!=="kiosk");DB.pgts.slice(0,3).forEach(p=>r.push('pgt-'+p.id));DB.faculty.slice(0,2).forEach(f=>r.push('fac-'+f.id));DB.workshops.slice(0,3).forEach(w=>r.push('ws-'+w.id));DB.exams.forEach(x=>r.push('exam-'+x.id));(DB.visitors||[]).slice(0,3).forEach(v=>r.push((v.kind==='obs'?'obs-':'rot-')+v.id));(DB.tasks||[]).slice(0,2).forEach(t=>r.push('task-'+t.id));return r});
const SEL='main [data-extab],main [data-wstab],main [data-sttab],main [data-rottab],main [data-actab]';
const bad=[];let n=0;
const check=async lbl=>{await d.evaluate(()=>document.querySelectorAll('main details').forEach(x=>x.open=true));await d.waitForTimeout(60);n++;const w=await d.evaluate(()=>document.documentElement.scrollWidth);if(w>391)bad.push(`${lbl} (${w} px)`)};
for(const r of routes){await d.evaluate(r=>{location.hash='#'+r},r);await d.waitForTimeout(220);await check(r);
 const T=await d.$$eval(SEL,a=>a.map(x=>x.dataset.extab||x.dataset.wstab||x.dataset.sttab||x.dataset.rottab||x.dataset.actab)).catch(()=>[]);
 for(const t of [...new Set(T)]){await d.evaluate(([S,t])=>{const b=[...document.querySelectorAll(S)].find(x=>(x.dataset.extab||x.dataset.wstab||x.dataset.sttab||x.dataset.rottab||x.dataset.actab)===t);if(b)b.click()},[SEL,t]);await d.waitForTimeout(200);await check(r+' · '+t)}}
expect(n>40,'checked '+n+' page views on a phone');
expect(!bad.length,'no page wider than the phone'+(bad.length?': '+bad.join('; '):''));
// the exam marks table scrolls inside its box
const x=await d.evaluate(()=>{const e=DB.exams.find(z=>exCands(z).length);return e&&e.id});
if(x){await d.evaluate(x=>{location.hash='#exam-'+x},x);await d.waitForTimeout(300);await d.evaluate(()=>{const b=document.querySelector('main [data-extab="results"]');if(b)b.click()});await d.waitForTimeout(300);
 await d.evaluate(()=>document.querySelectorAll('main details.exres').forEach(z=>z.open=true));await d.waitForTimeout(100);
 const r=await d.evaluate(()=>{scrollTo(0,0);const e=document.querySelector('main details.exres');if(!e)return null;const w=e.querySelector('.tblwrap'),p=e.closest('.panel');return{fits:p.getBoundingClientRect().right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth,scrolls:w.scrollWidth>w.clientWidth}});
 expect(r&&r.fits&&r.scrolls,'exam marks: the box fits the screen and the table scrolls inside it '+JSON.stringify(r))}
await b.close()})();
