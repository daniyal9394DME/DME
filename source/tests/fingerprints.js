const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Which machine numbers have a fingerprint (p98; sql/22_bio_fingerprints.sql; bridge 1.5): the Machine tab's
   Fingerprint column and filters, the enrolment list, the PGT profile, Staff and others; the rows of the
   machine's people table line up. The database and bridge part is in bridge.js. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,200)));await d.goto(U);await d.waitForTimeout(1200);
// made-up machine: one staff member, four PGTs, one old number; no fingerprint counts yet
const ids=await d.evaluate(()=>{const P=DB.pgts.filter(p=>p.reg==='Verified').slice(0,4);P.forEach((p,i)=>p.bioNo=String(11+i));DB.settings.bio=DB.settings.bio||{};DB.settings.bio.people=[{id:'a',no:'1',name:'Test Staffer',tag:'DMET',role:'Training officer'}];
 DB.bioUsers=[{u:'1',n:'Test Staffer DMET'},...P.map((p,i)=>({u:String(11+i),n:'PGT '+(11+i)})),{u:'99',n:'OLD VISITOR'}];DB.bioAdmins=['1'];DB.bioCmdLocal=[];delete DB.bioFp;persist();return P.map(p=>p.id)});
await d.evaluate(()=>{location.hash='#zk'});await d.waitForTimeout(500);
expect(!(await d.$('[data-zkf="nofp"]'))&&!(await d.$('[data-zkfp]')),'before the office computer sends fingerprints: no column, no fingerprint filters');
// the counts arrive: 11 and 1 have fingers, 12 and 99 none, 13 and 14 not read
await d.evaluate(()=>{DB.bioFp={'1':2,'11':2,'12':0,'99':0,'13':0,'14':1};DB.bioFpAt=new Date().toISOString();render()});await d.waitForTimeout(300);
expect(/Yes · 2 fingers/.test(await d.textContent('[data-zkfp="11"]'))&&/No fingerprint yet/.test(await d.textContent('[data-zkfp="12"]'))&&/Yes · 1 finger$/.test((await d.textContent('[data-zkfp="14"]')).trim()),'each number shows its fingers, or "No fingerprint yet"');
expect(/Fingerprints as the machine had them/.test(await d.textContent('#zk-users')),'says when the machine was read');
const rows=async()=>d.$$eval('#zk-users tbody tr[data-zkno]',r=>r.map(x=>x.dataset.zkno).join());
await d.click('[data-zkf="nofp"]');await d.waitForTimeout(200);expect(await rows()==='12,13,99','"No fingerprint yet": 12, 13 and 99 ('+await rows()+')');
expect(/3/.test(await d.textContent('[data-zkf="nofp"] .c')),'the chip counts them');
await d.selectOption('#zk-wh','ric');await d.waitForTimeout(200);expect(await rows()==='12,13','with "PGTs at RIC": the PGTs only ('+await rows()+')');
await d.click('[data-zkf="fp"]');await d.waitForTimeout(200);expect(await rows()==='11,14','"Has a fingerprint" among PGTs at RIC');
await d.selectOption('#zk-wh','staff');await d.waitForTimeout(200);expect(await rows()==='1','"Staff and others"');
await d.selectOption('#zk-wh','none');await d.click('[data-zkf="all"]');await d.waitForTimeout(200);expect(await rows()==='99','"Not in the app"');
const wopts=await d.$$eval('#zk-wh option',o=>o.map(x=>x.textContent));expect(['Everyone','PGTs at RIC','PGTs not at RIC','Staff and others','Not in the app'].every(x=>wopts.includes(x)),'who: everyone, at RIC, not at RIC, staff, not in the app');
await d.selectOption('#zk-wh','');await d.waitForTimeout(200);
// every row lines up: the buttons' cell is a table cell, and each row's cells share one top
const al=await d.$$eval('#zk-users tbody tr[data-zkno]',T=>T.map(tr=>{const c=[...tr.children].map(td=>td.getBoundingClientRect());const a=tr.querySelector('td.actions');return{top:Math.max(...c.map(x=>Math.abs(x.top-c[0].top))),h:Math.max(...c.map(x=>Math.abs(x.height-c[0].height))),disp:a?getComputedStyle(a).display:'table-cell'}}));
expect(al.length===6&&al.every(x=>x.top<1&&x.h<1&&x.disp==='table-cell'),'rows of the people table line up ('+JSON.stringify(al.slice(0,2))+')');
// staff and others
await d.click('[data-zktab="people"]');await d.waitForTimeout(300);expect(/Fingerprint: yes \(2\)/.test(await d.textContent('[data-biop-fp="1"]')),'Staff and others: fingerprint shown');
// enrolment list
await d.evaluate(()=>sheetBioList());await d.waitForTimeout(300);
expect(/Fingerprint/.test(await d.textContent('#biol-tbl thead'))&&await d.isVisible('#biol-nofp'),'enrolment list: fingerprint column and "Only those with no fingerprint yet"');
await d.check('#biol-nofp input');await d.waitForTimeout(200);
const L=await d.$$eval('#biol-tbl tbody tr td.code',t=>t.map(x=>x.textContent).join());expect(L==='12,13','only those with no fingerprint yet: '+L);
await d.evaluate(()=>{UI.bioL.noFp=false;closeSheet&&closeSheet()});
// PGT profile
await d.evaluate(id=>{location.hash='#pgt-'+id},ids[0]);await d.waitForTimeout(500);expect(/yes.*2 fingers/.test(await d.textContent('#pgt-bfp')),'PGT profile: fingerprint yes, 2 fingers');
await d.evaluate(id=>{location.hash='#pgt-'+id},ids[1]);await d.waitForTimeout(500);expect(/not yet/.test(await d.textContent('#pgt-bfp')),'PGT profile: fingerprint not yet');
// a phone: the page is no wider than the screen
await d.setViewportSize({width:390,height:800});await d.evaluate(()=>{location.hash='#zk'});await d.waitForTimeout(500);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'phone: the Machine tab fits the screen');
await b.close()})();
