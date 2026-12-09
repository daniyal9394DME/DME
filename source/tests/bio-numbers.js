const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';require('fs').mkdirSync(OUT,{recursive:true});
/* Machine numbers by rules (p76): numbers kept free (1-10), first number, order, blocks per specialty; "Give numbers"
   never changes a number already given; "Renumber everyone"; reserved numbers refused; names on the machine with a
   specialty tag (tags editable); Start over (prototype: punches, excuses, holidays cleared, everyone renumbered). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
const nums=()=>d.evaluate(()=>bioPgts().map(p=>({id:p.id,spec:p.spec,name:p.name,start:p.start,no:p.bioNo?+p.bioNo:null})));
const openSet=async()=>{await d.evaluate(()=>{location.hash='#zk'});await d.waitForTimeout(400);await d.click('[data-zktab="numbers"]');await d.waitForTimeout(200)};
const fillSave=async(act)=>{await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(300);await d.click('.head details.more-acts>summary');await d.click('[data-act="bio-nos"]');await d.waitForTimeout(300);
 await d.click(`[data-act="${act}"]`);if(act==='bion-all')await d.click(`[data-act="${act}"]`);await d.waitForTimeout(100);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300)};
// defaults: 1-10 free, from 11, specialty then name
await openSet();expect(await d.isVisible('#set-bionum'),'Fingerprint machine → Numbers and names → Machine numbers');
expect(await d.$eval('#set-bionum [data-bionum="reserved"]',e=>e.value)==='1-10'&&await d.$eval('#set-bionum [data-bionum="start"]',e=>e.value)==='11','default: 1-10 kept free, from 11');
expect(await d.$$eval('#set-bionum [data-bionum="order"] option',o=>o.length)===6,'six orders to choose from');
await fillSave('bion-fill');let L=await nums();
expect(L.every(p=>p.no>=11)&&Math.min(...L.map(p=>p.no))===11&&new Set(L.map(p=>p.no)).size===L.length,'numbers from 11, none in 1-10, no repeats');
const sorted=L.slice().sort((a,b)=>a.no-b.no);expect(await d.evaluate(S=>S.every((p,i)=>i===0||specIdx(S[i-1].spec)<specIdx(p.spec)||(specIdx(S[i-1].spec)===specIdx(p.spec)&&S[i-1].name.localeCompare(p.name)<=0)),sorted),'in specialty, then name order');
// a new PGT only gets the next free number; the others keep theirs
await d.evaluate(()=>{const s=DB.specs.find(x=>x.active&&x.teaching);DB.pgts.push({id:'PNEW1',code:'PGT/26/7/99',name:'Aaron Newcomer',program:'FCPS',spec:s.name,start:'2026-07-01',dur:4,reg:'Verified',notes:''});persist();render()});
const before=new Map(L.map(p=>[p.id,p.no]));await fillSave('bion-fill');L=await nums();
expect(L.filter(p=>p.id!=='PNEW1').every(p=>before.get(p.id)===p.no)&&L.find(p=>p.id==='PNEW1').no===Math.max(...before.values())+1,'"Give numbers" leaves numbers already given; the new PGT gets the next free one');
// order: joining date; renumber everyone
await openSet();await d.selectOption('#set-bionum [data-bionum="order"]','join');await d.waitForTimeout(300);
await d.fill('#set-bionum [data-bionum="reserved"]','1-20, 25');await d.dispatchEvent('#set-bionum [data-bionum="reserved"]','change');await d.waitForTimeout(300);
await d.fill('#set-bionum [data-bionum="start"]','1');await d.dispatchEvent('#set-bionum [data-bionum="start"]','change');await d.waitForTimeout(300);
await fillSave('bion-all');L=await nums();const s2=L.slice().sort((a,b)=>a.no-b.no);
expect(Math.min(...L.map(p=>p.no))===21&&!L.some(p=>p.no===25),'renumber everyone: free numbers 1-20 and 25 skipped');
expect(s2.every((p,i)=>i===0||(s2[i-1].start||'9999')<=(p.start||'9999')),'joining date order');
// blocks per specialty
await openSet();await d.selectOption('#set-bionum [data-bionum="mode"]','block');await d.waitForTimeout(300);
const firstSpec=await d.$eval('#set-bionum [data-bioblock]',e=>e.dataset.bioblock);await d.fill(`#set-bionum [data-bioblock="${firstSpec}"]`,'500');await d.dispatchEvent(`#set-bionum [data-bioblock="${firstSpec}"]`,'change');await d.waitForTimeout(300);
await fillSave('bion-all');L=await nums();const fs=L.filter(p=>p.spec===firstSpec),others=L.filter(p=>p.spec!==firstSpec);
expect(Math.min(...fs.map(p=>p.no))===500&&fs.every(p=>p.no>=500&&p.no<600),`${firstSpec}: its own block from 500`);
const blk=await d.evaluate(()=>bioBlockStarts());expect(others.every(p=>p.no>=blk[p.spec]&&p.no<blk[p.spec]+100),'each other specialty in its own block of 100');
// reserved numbers refused by hand
await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(300);await d.click('.head details.more-acts>summary');await d.click('[data-act="bio-nos"]');await d.waitForTimeout(300);
await d.fill('#sheetform [data-bion]','5');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(200);
expect(/kept free for staff/.test(await d.textContent('#sheeterr')),'a number kept free cannot be given by hand');
// machine names
expect(/on the machine:/.test(await d.textContent('#sheetform')),'the list shows each PGT\'s name on the machine');await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(200);
const mn=await d.evaluate(()=>{const p=bioPgts().find(x=>x.spec==='General Cardiology')||bioPgts()[0];return[bioMachineName({name:'Dr. Ahmed Raza',spec:'General Cardiology'}),bioMachineName({name:'Muhammad Abdul Rehman Khan Niazi Durrani',spec:'Cardiac Surgery'})]});
expect(mn[0]==='Ahmed Raza GC'&&mn[1].length<=24&&/ CS$/.test(mn[1]),'machine name: name + tag, at most 24 letters: '+mn.join(' | '));
await openSet();await d.fill('#set-bionum [data-biotag="General Cardiology"]','CARD');await d.dispatchEvent('#set-bionum [data-biotag="General Cardiology"]','change');await d.waitForTimeout(300);
expect(await d.evaluate(()=>bioMachineName({name:'Ahmed Raza',spec:'General Cardiology'}))==='Ahmed Raza CARD','tag changed for a specialty');
// start over
await d.evaluate(()=>{DB.bioLocal=[{u:'21',t:'2026-11-30 08:00:00',sn:'usb'}];DB.bioex=[{id:'X',pid:'P001',date:'2026-11-30',why:'Other'}];DB.settings.bioHol=['2026-11-30'];persist();render()});
await openSet();await d.click('[data-act="bio-reset"]');await d.waitForTimeout(300);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(400);
expect(await d.evaluate(()=>!DB.bioLocal.length&&!DB.bioex.length&&!DB.settings.bioHol.length),'start over: punches, excuses and holidays cleared');
L=await nums();expect(L.every(p=>p.no)&&new Set(L.map(p=>p.no)).size===L.length,'start over: everyone renumbered by the rules');
expect(await d.evaluate(()=>DB.audit[0].what.startsWith('Attendance: started over')),'in the audit log');
await d.screenshot({path:OUT+'bio-numbers.png',fullPage:true});
await b.close()})();
