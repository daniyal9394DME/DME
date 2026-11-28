const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* DME&T logo in the top bar (tap = dashboard), "At RIC now and waiting" on the dashboard,
   and the dashboard arranged per signed-in person (saved as a record, so it follows them). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
const blocks=()=>d.$$eval('#main>[data-blk]:not([hidden])',a=>a.map(x=>x.dataset.blk));
// logo
await d.goto(U+'#pgts');await d.waitForTimeout(800);
expect(await d.$eval('.appbar img.dmet-logo',i=>i.naturalWidth>50&&/^data:image\/png/.test(i.src)),'DME&T emblem in the top bar');
expect(!!(await d.$('.appbar img.ric-logo')),'RIC logo kept beside it');
await d.click('.appbar img.dmet-logo');await d.waitForTimeout(300);expect(await d.evaluate(()=>location.hash)==='#overview','tap the logo: dashboard');
await d.goto(U+'#workshops');await d.waitForTimeout(300);await d.click('.appbar .t h1');await d.waitForTimeout(300);expect(await d.evaluate(()=>location.hash)==='#overview','tap "DME&T Office": dashboard');
// At RIC now
await d.evaluate(()=>{const t=iso(TODAY),x=new Date(TODAY);x.setDate(x.getDate()-3);const y=new Date(TODAY);y.setDate(y.getDate()+10);
 DB.visitors=(DB.visitors||[]).concat([{id:'VO1',kind:'obs',name:'Test Observer',inst:'X',unit:'CCU',start:iso(x),end:iso(y),fwd:{on:iso(x)},fees:[{id:'F1',kind:'first',status:'paid',amt:5000,issued:{on:iso(x)}}],att:{[t]:{s:'P',t:'09:00'}}},
  {id:'VO2',kind:'obs',name:'Test Applicant',inst:'Y',unit:'Cath Lab',regAt:new Date().toISOString(),fees:[{id:'F2',kind:'first',status:'unpaid',amt:5000}]}]);persist();render()});
await d.waitForTimeout(300);const at=await d.textContent('#main .atric');
expect(/1\s*Observers at RIC now\s*1 marked present today/.test(at.replace(/\s+/g,' ').replace(/ (\d) /g,' $1 ')),'1 observer at RIC, 1 marked present: '+at.replace(/\s+/g,' ').slice(0,120));
expect(/Observership applications waiting/.test(at)&&/PGT registrations waiting/.test(at)&&/Rotating trainees at RIC now/.test(at),'waiting applications and rotating trainees shown');
// arrange: key numbers first, hide "Needs attention", hide one card
const before=await blocks();expect(before.slice(0,3).join()==='upnext,atric,kpis','usual order: '+before.join());
await d.click('[data-act="dash-arrange"]');await d.waitForTimeout(300);
for(let i=0;i<2;i++)await d.click('#arr-b .arr-row[data-k="kpis"] [data-arr="up"]');
await d.uncheck('#arr-b .arr-row[data-k="attention"] input');
const firstCard=await d.$eval('#arr-c .arr-row',li=>li.dataset.k);await d.uncheck('#arr-c .arr-row input');
await d.click('[data-act="save"]');await d.waitForTimeout(400);
let now=await blocks();expect(now[0]==='kpis'&&!now.includes('attention'),'saved order applied: '+now.join());
expect(await d.evaluate(k=>[...document.querySelectorAll('#main .ocard')].some(c=>c.hidden&&cardKey(c)===k),firstCard),'card hidden: '+firstCard);
const rec=await d.evaluate(()=>DB.uprefs.find(x=>x.who===dashWho()));expect(rec&&rec.dash.order[0]==='kpis'&&rec.dash.hide.includes('attention'),'saved as a record for this person');
await d.reload();await d.waitForTimeout(800);now=await blocks();expect(now[0]==='kpis'&&!now.includes('attention'),'kept after reload');
await d.goto(U+'#settings');await d.waitForTimeout(200);await d.goto(U+'#overview');await d.waitForTimeout(400);now=await blocks();expect(now[0]==='kpis','kept after visiting another page');
// another person: their own layout
const other=await d.evaluate(()=>{const o=DB.staff.find(s=>s.name!==ME);return o&&o.name});
if(other){await d.evaluate(n=>{localStorage.setItem('ric-dme-me',n)},other);await d.reload();await d.waitForTimeout(800);
 now=await blocks();expect(now[0]!=='kpis'&&now.includes('attention'),'another person sees their own (usual) layout: '+now.join());
 await d.evaluate(()=>localStorage.removeItem('ric-dme-me'));await d.reload();await d.waitForTimeout(800)}
// back to usual
await d.click('[data-act="dash-arrange"]');await d.waitForTimeout(200);await d.click('[data-act="dash-reset"]');await d.waitForTimeout(300);
now=await blocks();expect(now.slice(0,3).join()==='upnext,atric,kpis'&&now.includes('attention'),'back to the usual layout');
// preferences sheet points to Arrange dashboard
await d.click('[data-act="prefs"]');await d.waitForTimeout(200);expect(!!(await d.$('#sheetform [data-act="dash-arrange-go"]')),'preferences: Arrange dashboard button');
await d.click('.sheet header [data-act="close"]');
// icons and phone
const man=JSON.parse(fs.readFileSync(path.join(__dirname,'..','hosting','manifest.webmanifest'),'utf8'));
expect(man.icons.every(i=>fs.existsSync(path.join(__dirname,'..','hosting',i.src))),'app icons present');
await d.setViewportSize({width:390,height:844});await d.waitForTimeout(300);
expect(await d.$eval('.appbar img.dmet-logo',i=>getComputedStyle(i).display!=='none')&&await d.$eval('.appbar img.ric-logo',i=>getComputedStyle(i).display==='none'),'phone: DME&T emblem shown, RIC logo hidden to save space');
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'dashboard fits a phone');
await b.close()})();
