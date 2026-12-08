const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* History lists folded until tapped (p90): on the workshop, exam and orientation pages the History panel shows as one
   line "History · N" and opens when tapped; it stays open while the page is redrawn; the exam's own History tab is
   shown open. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1200);
const w=await d.evaluate(()=>{const w=DB.workshops.find(x=>(x.log||[]).length)||DB.workshops[0];w.log=w.log||[];if(!w.log.length)w.log.push({at:new Date().toISOString(),by:'Test',what:'Made up change'});return w.id});
await d.evaluate(id=>{location.hash='#ws-'+id},w);await d.waitForTimeout(700);
const st=()=>d.evaluate(()=>{const x=document.querySelector('#main details.hist-fold');return x?{open:x.open,sum:x.querySelector('summary').textContent,visible:x.querySelector('table')?x.querySelector('table').checkVisibility():false}:null});
let s=await st();expect(s&&!s.open&&/^History · \d+/.test(s.sum)&&!s.visible,'workshop page: History folded to one line: '+(s&&s.sum));
await d.click('#main details.hist-fold summary');await d.waitForTimeout(200);s=await st();expect(s&&s.open&&s.visible,'tapped: the history opens');
await d.evaluate(()=>render());await d.waitForTimeout(300);s=await st();expect(s&&s.open,'stays open when the page is redrawn');
const o=await d.evaluate(()=>{const o=(DB.orients||[]).find(x=>(x.log||[]).length);return o&&o.id});
if(o){await d.evaluate(id=>{location.hash='#orient-'+id},o);await d.waitForTimeout(700);s=await st();expect(s&&!s.open,'orientation page: History folded')}
const x=await d.evaluate(()=>{const x=DB.exams.find(e=>(e.log||[]).length);return x&&x.id});
if(x){await d.evaluate(id=>{location.hash='#exam-'+id},x);await d.waitForTimeout(700);
 const t=await d.$('[data-extab="history"],[data-tab="history"]');if(t){await t.click();await d.waitForTimeout(400);expect(!!(await d.$('#main [data-nofold]'))&&!(await d.$('#main details.hist-fold')),'the exam\'s own History tab is shown open')}}
await b.close()})();
