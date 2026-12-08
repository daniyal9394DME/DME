const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Easier on phones and long lists (p95): filters fold on phones under "Filters · N on"; page buttons beyond two go
   under "More" on phones; date arrows stay together and the month view has ‹ › This month; back to top after
   scrolling; long tables keep their headings in view. On a computer screen nothing folds. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
const open=async(w,h)=>{const ctx=await b.newContext({viewport:{width:w,height:h}});
 for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
 await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
 const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1200);return d};
const go=async(d,h)=>{await d.evaluate(h=>{location.hash=h},h);await d.waitForTimeout(700)};
const vis=(d,sel)=>d.evaluate(s=>{const e=document.querySelector(s);return !!e&&e.checkVisibility()},sel);
let d=await open(390,844);
/* 1. filters fold */
await go(d,'#pgts');
let f=await d.evaluate(()=>{const x=document.querySelector('#main details.uf-fold');return x&&{open:x.open,sum:x.querySelector('summary').textContent.trim()}});
expect(f&&!f.open&&/^Filters/.test(f.sum),'PGT register on a phone: filters folded: '+(f&&f.sum));
expect(await vis(d,'#q'),'the search box stays in view');
expect(!(await vis(d,'#fspec')),'specialty filter hidden until "Filters" is tapped');
await d.click('#main details.uf-fold summary');await d.waitForTimeout(200);
expect(await vis(d,'#fspec'),'tapped: the filters show');
const sp=await d.evaluate(()=>{const s=document.getElementById('fspec');return s.options[1]&&s.options[1].value});
await d.selectOption('#fspec',sp);await d.waitForTimeout(500);
f=await d.evaluate(()=>{const x=document.querySelector('#main details.uf-fold');return x&&{open:x.open,sum:x.querySelector('summary').textContent.trim()}});
expect(f&&f.open&&/1 on/.test(f.sum),'after choosing a specialty the filters stay open and say "1 on": '+(f&&f.sum));
await d.fill('#q','zz');await d.waitForTimeout(400);
expect(await d.evaluate(()=>document.activeElement&&document.activeElement.id==='q'),'typing in the search box keeps the cursor there');
await d.fill('#q','');await d.selectOption('#fspec','');await d.waitForTimeout(400);
await go(d,'#faculty');expect(await d.$('#main details.uf-fold')&&await vis(d,'#fq'),'faculty page: filters folded, search in view');
/* 2. More menu */
await go(d,'#rotating');
let m=await d.evaluate(()=>{const a=document.querySelector('#main .head .actions');const det=a&&a.querySelector('details.more-acts');
 return det&&{inside:[...det.querySelectorAll('.more-pop>*')].map(x=>x.textContent.trim()),out:[...a.children].filter(c=>c!==det).map(x=>x.textContent.trim())}});
expect(m&&m.inside.length>=2&&m.out.some(t=>/Add rotating trainee/.test(t)),'rotating trainees: main button stays, the rest under More: '+JSON.stringify(m));
await d.click('#main details.more-acts summary');await d.waitForTimeout(200);
const btn=await d.evaluate(()=>{const b=document.querySelector('#main details.more-acts .more-pop>*');return b&&b.checkVisibility()});
expect(btn,'More opens and shows the buttons');
await d.mouse.click(20,700);await d.waitForTimeout(200);
expect(await d.evaluate(()=>!document.querySelector('#main details.more-acts').open),'a tap outside closes it');
await d.click('#main details.more-acts summary');await d.waitForTimeout(200);
const ex=await d.$('#main details.more-acts [data-export]');
if(ex){const [dl]=await Promise.all([d.waitForEvent('download',{timeout:8000}).catch(()=>null),ex.click()]);expect(!!dl,'a button under More still works (Download Excel)')}
/* 3. date arrows */
await go(d,'#bio');await d.evaluate(()=>{UI.bioView='day';render()});await d.waitForTimeout(400);
let ds=await d.evaluate(()=>{const s=document.querySelector('#main .dstep');if(!s)return null;const r=[...s.children].map(c=>Math.round(c.getBoundingClientRect().top));return{n:s.children.length,one:Math.max(...r)-Math.min(...r)<12,has:!!s.querySelector('#bio-d')}});
expect(ds&&ds.has&&ds.n===4&&ds.one,'day: ‹ date › Today kept on one line: '+JSON.stringify(ds));
await d.evaluate(()=>{UI.bioView='month';UI.bioM='2026-03';render()});await d.waitForTimeout(400);
await d.click('[data-bio-mstep="-1"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>UI.bioM==='2026-02'&&document.getElementById('bio-m').value==='2026-02'),'month: ‹ goes to the month before');
await d.click('[data-bio-mstep="1"]');await d.click('[data-bio-mstep="1"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>UI.bioM==='2026-04'),'month: › goes to the month after');
await d.evaluate(()=>{UI.bioM='2025-12';render()});await d.click('[data-bio-mstep="1"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>UI.bioM==='2026-01'),'month: December › January of the next year');
await d.click('[data-bio-mstep="0"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>UI.bioM===iso(TODAY).slice(0,7)),'This month');
await d.evaluate(()=>{UI.bioView='io';render()});await d.waitForTimeout(400);
expect(await d.evaluate(()=>!!document.querySelector('#main .dstep [data-iow="-7"]')),'in and out: week arrows kept together');
await d.evaluate(()=>{UI.bioView='week';render()});await d.waitForTimeout(400);
expect(await d.evaluate(()=>!!document.querySelector('#main .dstep [data-brw="-7"]')),'weekly review: week arrows kept together');
await d.evaluate(()=>{UI.bioView='day';render()});
/* 4. long tables and back to top */
await go(d,'#pgts');
const t=await d.evaluate(async()=>{const w=document.querySelector('#main .tblwrap.tall');if(!w)return null;w.scrollTop=600;await new Promise(r=>setTimeout(r,100));
 const th=w.querySelector('thead th').getBoundingClientRect().top,wt=w.getBoundingClientRect().top;return{diff:Math.round(th-wt),scrolled:w.scrollTop>0}});
expect(t&&t.scrolled&&Math.abs(t.diff)<3,'long PGT list: headings stay at the top while the list scrolls: '+JSON.stringify(t));
expect(!(await vis(d,'#totop')),'back to top hidden at the top of the page');
await d.evaluate(()=>{document.getElementById('main').style.minHeight='4000px';window.scrollTo(0,2500)});await d.waitForTimeout(300);
expect(await vis(d,'#totop'),'back to top shows after scrolling down');
await d.click('#totop');await d.waitForTimeout(900);
expect(await d.evaluate(()=>window.scrollY<5),'back to top goes to the top');
await d.screenshot({path:OUT+'usability-phone.png'});
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'nothing wider than the phone screen');
await d.context().close();
/* 5. computer screen: nothing folds */
d=await open(1280,900);await go(d,'#pgts');
expect(!(await d.$('#main details.uf-fold'))&&await vis(d,'#fspec'),'computer screen: filters shown as before');
await go(d,'#rotating');expect(!(await d.$('#main details.more-acts')),'computer screen: all page buttons shown');
await b.close()})();
