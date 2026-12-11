const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* PGT attendance from the fingerprint machine (p74), in the prototype: machine numbers for PGTs (given, printed, linked),
   a machine file (made up) uploaded, the day page (present, late, absent, not on duty, excused, holiday), rules in
   Settings changing the result, the month view, Excel, the PGT profile, and numbers not linked to a PGT. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
// these checks are for the duty-hours mode: morning check-in (p105) off
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),mc:{off:true}};persist()});
await d.click('#nav a[href="#bio"]');await d.waitForTimeout(400);
expect(await d.textContent('main h2')==='PGT attendance','PGT attendance in the menu');
// machine numbers
await d.click('.head details.more-acts>summary');await d.click('[data-act="bio-nos"]');await d.waitForTimeout(300);await d.click('[data-act="bion-fill"]');await d.waitForTimeout(100);
await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
const nos=await d.evaluate(()=>{const L=DB.pgts.filter(p=>p.bioNo);return{n:L.length,uniq:new Set(L.map(p=>p.bioNo)).size,all:DB.pgts.filter(p=>p.reg==="Verified"&&CUR.get(p.id).active).every(p=>p.bioNo)}});
expect(nos.n>50&&nos.n===nos.uniq&&nos.all,'every active PGT gets a different machine number: '+JSON.stringify(nos));
// a past weekday on which three PGTs are on duty at RIC
const plan=await d.evaluate(()=>{let D=iso(TODAY);for(let i=1;i<40;i++){const x=new Date(TODAY);x.setDate(x.getDate()-i);const s=iso(x);if(!bioCfg().off.includes(x.getDay())){const L=DB.pgts.filter(p=>p.bioNo&&!bioWhy(p,s));if(L.length>=3){D=s;break}}}
 const L=DB.pgts.filter(p=>p.bioNo&&!bioWhy(p,D)).slice(0,3),off=DB.pgts.find(p=>p.bioNo&&bioWhy(p,D)==="On rotation");
 return{D,a:L[0],b:L[1],c:L[2],off:off||null}});
const {D,a,b:bb,c,off}=plan;
const lines=[`${a.bioNo}\t${D} 07:55:01\t1\t0\t1\t0`,`${a.bioNo}\t${D} 15:30:12\t1\t0\t1\t0`,`${bb.bioNo}\t${D} 08:41:00\t1\t0\t1\t0`,`${bb.bioNo}\t${D} 11:00:00\t1\t0\t1\t0`,`999\t${D} 09:00:00\t1\t0\t1\t0`];
if(off)lines.push(`${off.bioNo}\t${D} 08:00:00\t1\t0\t1\t0`);
const f=OUT+'1_attlog.dat';fs.writeFileSync(f,lines.join('\r\n')+'\r\n');
await d.setInputFiles('#bio-file',f);await d.waitForTimeout(600);
expect(await d.evaluate(()=>(DB.bioLocal||[]).length)===lines.length,'machine file read: '+lines.length+' punches');
await d.setInputFiles('#bio-file',f);await d.waitForTimeout(400);expect(await d.evaluate(()=>(DB.bioLocal||[]).length)===lines.length,'the same file again adds nothing');
await d.evaluate(D=>{UI.bioD=D;UI.bioF="All";render()},D);await d.waitForTimeout(400);
const row=async p=>d.$eval(`main a[href="#pgt-${p.id}"]`,a=>a.closest('tr').innerText);
let ra=await row(a),rb=await row(bb),rc=await row(c);
expect(/07:55/.test(ra)&&/15:30/.test(ra)&&/Present/.test(ra)&&/7\.6/.test(ra),'in 07:55, out 15:30: present, 7.6 hours');
expect(/Late/.test(rb)&&/41 min after 08:00/.test(rb)&&/left at 11:00, duty till 14:00/.test(rb),'in 08:41: late (41 min), left early (11:00; duty till 14:00)');
expect(/Absent/.test(rc),'no punch: absent');
if(off){const ro=await row(off);expect(/Came \(not on duty\)/.test(ro)&&/On rotation/.test(ro),'on rotation but punched: shown, not counted')}
expect(/Machine numbers not linked to a PGT · 1/.test(await d.textContent('main'))&&/999/.test(await d.textContent('main')),'number 999 on the machine, not linked: listed');
// excuse
await d.click(`main a[href="#pgt-${c.id}"] >> xpath=ancestor::tr//button[@data-act="bio-ex"]`);await d.waitForTimeout(300);await d.selectOption('#sheetform [name="why"]','Official duty (exam, workshop, meeting)');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
rc=await row(c);expect(/Excused/.test(rc)&&/Official duty/.test(rc),'absent day excused, with the reason');
// rules: duty starts 09:00 -> not late
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(400);await d.click('main .st-tab[data-sttab="bio"]');await d.waitForTimeout(200);
expect(await d.isVisible('#set-bio'),'Settings → Biometric attendance');
await d.evaluate(()=>{UI.bioView='duty';location.hash='#bio'});await d.waitForTimeout(500);
await d.fill('#bd-duties [data-bdd="0.f"]','09:00');await d.dispatchEvent('#bd-duties [data-bdd="0.f"]','change');await d.evaluate(()=>{UI.bioView='day';render()});await d.waitForTimeout(300);
await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(400);rb=await row(bb);expect(/Present/.test(rb)&&!/Late/.test(rb),'duty start changed to 09:00: 08:41 is on time');
await d.evaluate(()=>{DB.settings.bio.start="08:00";DB.settings.bio.duties[0].f="08:00";render()});await d.waitForTimeout(200);
// month view and Excel
await d.evaluate(()=>{UI.bioM=UI.bioD.slice(0,7);UI.bioView="month";render()});await d.waitForTimeout(500);
const mr=await d.$eval(`main a[href="#pgt-${bb.id}"]`,a=>a.closest('tr').innerText);expect(/\b1\b/.test(mr),'month view: late counted for the PGT: '+mr.replace(/\s+/g,' '));
const [dl]=await Promise.all([d.waitForEvent('download'),d.click('main [data-export="bio"]')]);expect(/^PGT attendance \d{4}-\d{2}\.xlsx$/.test(dl.suggestedFilename()),'month Excel: '+dl.suggestedFilename());
// holiday
await d.evaluate(()=>{UI.bioView="day";render()});await d.waitForTimeout(300);await d.click('[data-act="bio-hol"]');await d.waitForTimeout(300);
ra=await row(a);expect(/Holiday/.test(ra)&&!/Absent/.test(await row(c)),'holiday: nobody absent');await d.click('[data-act="bio-hol"]');await d.waitForTimeout(200);
// link the unknown number
await d.click('[data-act="bio-link"][data-u="999"]');await d.waitForTimeout(300);
const free=await d.evaluate(ids=>{const p=DB.pgts.find(x=>x.reg==="Verified"&&CUR.get(x.id).active&&!ids.includes(x.id));const old=p.bioNo;delete p.bioNo;return{id:p.id,label:`Dr. ${p.name} · ${p.spec}`,old}},[a.id,bb.id,c.id,off&&off.id].filter(Boolean));
await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(200);await d.click('[data-act="bio-link"][data-u="999"]');await d.waitForTimeout(300);
await d.fill('#sheetform [name="pgt"]',free.label);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
expect(await d.evaluate(id=>DB.pgts.find(p=>p.id===id).bioNo==="999",free.id)&&!/not linked to a PGT/.test(await d.textContent('main')),'number 999 linked to a PGT');
// the PGT's profile
await d.evaluate(id=>{location.hash='#pgt-'+id},bb.id);await d.waitForTimeout(800);
expect(new RegExp(`Machine number: ${bb.bioNo}`).test(await d.textContent('#pgt-bio')),'profile: machine number and attendance');
await d.screenshot({path:OUT+'biometric.png',fullPage:true});
// viewers: read only
const viewer=await d.evaluate(()=>(DB.staff.find(s=>s.role==='Viewer')||{}).name);
if(viewer){await d.selectOption('#whoami',viewer);await d.waitForTimeout(300);await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(400);
 if(await d.$('main h2'))expect(!(await d.$('[data-act="bio-ex"]'))&&!(await d.$('#bio-file')),'a viewer cannot excuse or upload')}
await b.close()})();
