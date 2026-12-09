const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Fingerprint machine page and the new menu (p94; requests to the machine through the office computer, bridge 1.4,
   sql/20_bio_machine_requests.sql). In the prototype requests are carried out at once on a made-up machine list. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,200)));await d.goto(U);await d.waitForTimeout(1200);
// the menu: shorter groups, Attendance with PGT attendance and Fingerprint machine
const G=await d.evaluate(()=>{const g={};NAVG.forEach(n=>(g[n[0]]=g[n[0]]||[]).push(n[1]));return g});
expect(JSON.stringify(G['Attendance'])==='["bio","zk"]','menu: Attendance = PGT attendance, Fingerprint machine');
expect(Object.entries(G).every(([k,v])=>v.length<=6),'no menu group longer than 6: '+Object.entries(G).map(([k,v])=>(k||'top')+' '+v.length).join(', '));
expect(G['']&&G[''].includes('search')&&G['Visiting trainees'].join()==='rotating,observers'&&G['Quality and accreditation'].join()==='tfb,accr,induct'&&G['Office'].join()==='lockers,settings,audit','menu: Search at the top; Visiting trainees; Quality and accreditation; Office');
const icons=await d.evaluate(()=>['bio','zk','expol','lockers','tfb','accr','induct','observers'].map(k=>NAV_ICON[k]||''));expect(icons.every(Boolean)&&new Set(icons).size===icons.length,'each of these pages has its own menu icon');
// made-up machine: one staff member, six PGTs, one old number nobody in the app uses
await d.evaluate(()=>{const P=DB.pgts.filter(p=>p.reg==='Verified').slice(0,6);P.forEach((p,i)=>p.bioNo=String(11+i));DB.settings.bio=DB.settings.bio||{};DB.settings.bio.people=[{id:'a',no:'1',name:'Test Staffer',tag:'DMET',role:'Training officer'}];
 DB.bioUsers=[{u:'1',n:'Test Staffer DMET'},...P.map((p,i)=>({u:String(11+i),n:'PGT '+(11+i)})),{u:'99',n:'OLD VISITOR'}];DB.bioAdmins=['1'];DB.bioCmdLocal=[];persist()});
await d.click('nav a[href="#zk"]');await d.waitForTimeout(500);
expect(/Fingerprint machine/.test(await d.textContent('main h2'))&&(await d.$$('[data-zktab]')).length===4,'Fingerprint machine page with four tabs');
let rows=await d.$$eval('#zk-users tbody tr[data-zkno]',r=>r.map(x=>x.dataset.zkno));expect(rows.length===8,'people on the machine listed: '+rows.join(','));
expect(/Test Staffer/.test(await d.textContent('tr[data-zkno="1"]'))&&/Not in the app/.test(await d.textContent('tr[data-zkno="99"]')),'each number: who it is in the app');
expect(!(await d.$('tr[data-zkno="11"] [data-act="zk-remove"]'))&&!!(await d.$('tr[data-zkno="99"] [data-act="zk-remove"]')),'Remove only for numbers the app does not use');
await d.click('[data-act="zk-req"][data-k="info"]');await d.waitForTimeout(300);
expect(/8 of 3000/.test(await d.textContent('#zk-info'))&&/Admin/.test(await d.textContent('tr[data-zkno="1"]')),'machine information: people against capacity; admins shown');
await d.click('[data-zkf="app"]');await d.waitForTimeout(200);rows=await d.$$eval('#zk-users tbody tr[data-zkno]',r=>r.map(x=>x.dataset.zkno));expect(rows.join()==='99','"Not in use in the app": only number 99');
await d.click('[data-zkf="all"]');await d.waitForTimeout(150);await d.fill('#zk-q','visitor');await d.waitForTimeout(250);
rows=await d.$$eval('#zk-users tbody tr[data-zkno]',r=>r.map(x=>x.dataset.zkno));expect(rows.join()==='99'&&await d.evaluate(()=>document.activeElement.id)==='zk-q','search by name; the search box keeps the cursor');
await d.fill('#zk-q','');await d.waitForTimeout(250);
await d.click('tr[data-zkno="99"] [data-act="zk-remove"]');await d.waitForTimeout(100);expect(/Tap again/.test(await d.textContent('tr[data-zkno="99"] [data-act="zk-remove"]')),'taking a number off asks to tap again');
await d.click('tr[data-zkno="99"] [data-act="zk-remove"]');await d.waitForTimeout(300);expect(!(await d.$('tr[data-zkno="99"]')),'number 99 taken off the machine');
await d.click('tr[data-zkno="11"] [data-act="zk-admin"]');await d.waitForTimeout(300);
await d.click('tr[data-zkno="1"] [data-act="zk-admin"]');await d.click('tr[data-zkno="1"] [data-act="zk-admin"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>DB.bioAdmins.join())==='11','admin rights given to 11 and taken from 1');
await d.click('tr[data-zkno="11"] [data-act="zk-admin"]');await d.click('tr[data-zkno="11"] [data-act="zk-admin"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>DB.bioAdmins.join())==='11'&&/only admin/.test(await d.textContent('#zk-reqs')),'the only admin left keeps the rights, and the page says why');
await d.click('[data-act="zk-enrol"]');await d.waitForTimeout(300);await d.fill('#sheetform [name="no"]','12');await d.selectOption('#sheetform [name="finger"]','6');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
const last=await d.evaluate(()=>DB.bioCmdLocal.slice(-1)[0]);expect(last.kind==='enrol'&&last.arg.no==='12'&&last.arg.finger===6&&last.status==='done','start enrolment for number 12, right index finger');
await d.click('[data-act="zk-req"][data-k="restart"]');await d.waitForTimeout(100);expect(/Tap again/.test(await d.textContent('[data-act="zk-req"][data-k="restart"]')),'restart asks to tap again');
await d.evaluate(()=>{document.getElementById('zk-reqs').open=true});
expect((await d.$$('#zk-reqs tbody tr')).length>=6,'the latest requests are listed with their result');
// other tabs: the panels that moved from Settings
await d.click('[data-zktab="people"]');await d.waitForTimeout(300);expect(await d.isVisible('#set-biopeople'),'Staff and others tab');
await d.click('[data-zktab="numbers"]');await d.waitForTimeout(300);expect(await d.isVisible('#set-bionum'),'Numbers and names tab');
await d.click('[data-zktab="computer"]');await d.waitForTimeout(300);expect(/office computer/i.test(await d.textContent('main'))&&await d.isVisible('#set-bio'),'Office computer tab');
// Settings keeps the attendance rules only, with a link here
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(400);await d.click('main .st-tab[data-sttab="bio"]');await d.waitForTimeout(200);
expect(await d.isVisible('#bd-set-link')&&!(await d.$('#set-bionum'))&&!(await d.$('#set-biopeople'))&&await d.isVisible('#set-bio-zk a[href="#zk"]'),'Settings: attendance rules stay; the machine is on its own page (link)');
// someone who is not an Admin: Check now and information only
await d.evaluate(()=>{const s=DB.staff.find(x=>x.role&&x.role!=='Admin'&&x.role!=='Viewer');if(s){ME=s.name}UI.zkTab='machine';location.hash='#zk';render()});await d.waitForTimeout(400);
expect(!!(await d.$('[data-act="zk-req"][data-k="check"]'))&&!(await d.$('#zk-acts'))&&!(await d.$('[data-act="zk-remove"]')),'not an Admin: Check now and machine information; no restart, taking off or admin rights');
await d.setViewportSize({width:390,height:800});await d.waitForTimeout(300);const w=await d.evaluate(()=>document.documentElement.scrollWidth);expect(w<=392,'phone: not wider than the screen ('+w+')');
await b.close()})();
