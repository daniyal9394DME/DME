const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Lockers (p84): 24 lockers numbered 1-24 (old two-row names still read); search for the PGT; allot to a PGT with the PKR 500 deposit now or later; someone not on the
   PGT list; deposit received later; vacate with refund or deposit kept; out of order; settings; profile; Excel;
   PGTs who left training with a locker are flagged. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
await d.evaluate(()=>{location.hash='#lockers'});await d.waitForTimeout(400);
expect(await d.$$eval('.lk-tile',x=>x.length)===24&&(await d.$$eval('.lk-tile b',x=>x.map(e=>e.textContent).join()))===Array.from({length:24},(_,i)=>i+1).join(),'24 lockers numbered 1 to 24');
expect(!/upper|lower/i.test(await d.textContent('main')),'no upper or lower rows');
expect(/500/.test(await d.textContent('main h2 + p'))&&(await d.textContent('#lk-n-vac')).trim()==='24','deposit PKR 500; all vacant');
const P=await d.evaluate(()=>{const L=surPop();return[L[0],L[1]].map(p=>({id:p.id,name:p.name,spec:p.spec}))});
// allot 3 with deposit
await d.click('.lk-tile[data-lk="3"]');await d.waitForTimeout(200);
await d.click('.sheet [data-act="save"]');await d.waitForTimeout(150);expect(/Choose who gets/.test(await d.textContent('#sheeterr')),'must choose who');
await d.evaluate(p=>{const x=DB.pgts.find(y=>y.id===p);x.mobile='0300-4445566'},P[0].id);
// search narrows the list; one match is chosen and filled in
await d.evaluate(p=>{const x=DB.pgts.find(y=>y.id===p);x.name='Zarnigar Testcase'},P[0].id);
await d.fill('#lk-q','zarni test');await d.waitForTimeout(150);
expect(await d.inputValue('#lk-pid')===P[0].id&&/One PGT found/.test(await d.textContent('#lk-qn')),'search finds the PGT and chooses them');
await d.fill('#lk-q','4445566');await d.waitForTimeout(150);expect(await d.inputValue('#lk-pid')===P[0].id,'search by mobile number');
await d.fill('#lk-q','');await d.waitForTimeout(100);
expect(await d.$$eval('#lk-pid option',o=>o.length)>3,'clearing the search shows everyone again');
await d.fill('#lk-q','qqqxxx');await d.waitForTimeout(100);expect(/No PGT found/.test(await d.textContent('#lk-qn'))&&await d.inputValue('#lk-pid')==='','nothing found: nothing chosen');
await d.fill('#lk-q','');await d.selectOption('#lk-pid',P[0].id);await d.waitForTimeout(100);
expect(await d.inputValue('#lk-name')==='Dr. Zarnigar Testcase'&&await d.inputValue('#lk-mob')==='0300-4445566'&&await d.inputValue('#lk-spec')===P[0].spec,'choosing a PGT fills name, mobile and department');
await d.fill('#sheetform [name="rcpt"]','R-101');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>{const a=DB.lockers.find(x=>x.lk==='3');return a.mobile==='0300-4445566'&&!!a.spec}),'mobile and department saved with the allotment');
expect(/Allotted/.test(await d.getAttribute('.lk-tile[data-lk="3"]','title'))&&(await d.textContent('#lk-held')).includes('500'),'3 allotted; PKR 500 held');
// allot 13, deposit later
await d.click('.lk-tile[data-lk="13"]');await d.waitForTimeout(200);await d.selectOption('#lk-pid',P[1].id);await d.uncheck('#lk-paid');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(/Deposit pending/.test(await d.getAttribute('.lk-tile[data-lk="13"]','title'))&&(await d.textContent('#lk-n-pend')).trim()==='1','13: deposit pending');
// someone else on L2
await d.click('.lk-tile[data-lk="14"]');await d.waitForTimeout(200);await d.selectOption('#lk-pid','__other');await d.waitForTimeout(100);
expect(!(await d.getAttribute('#lk-name','readonly'))&&await d.inputValue('#lk-name')==='','someone not on the PGT list: the name box is open to type');
await d.fill('#sheetform [name="name"]','Made-up Person');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(/Made-up Person/.test(await d.getAttribute('.lk-tile[data-lk="14"]','title')),'14 allotted to a person not on the list');
// deposit received for L1
await d.click('.lk-tile[data-lk="13"]');await d.waitForTimeout(200);await d.fill('#sheetform [name="rcpt"]','R-102');await d.click('[data-act="lk-dep"]');await d.waitForTimeout(300);
expect((await d.textContent('#lk-held')).includes('1,500')||(await d.textContent('#lk-held')).includes('1500'),'deposit received later: PKR 1,500 held: '+(await d.textContent('#lk-held')));
// profile
await d.evaluate(p=>{location.hash='#pgt-'+p},P[0].id);await d.waitForTimeout(300);
expect(/Locker 3\b/.test(await d.textContent('#pgt-locker')),'PGT profile shows the locker');
// the PGT leaves training: flagged
await d.evaluate(p=>{DB.status.push({id:uid('S'),pid:p,status:'Resigned',date:iso(TODAY)});persist();location.hash='#lockers'},P[0].id);await d.waitForTimeout(400);
expect(await d.isVisible('#lk-gone')&&(await d.textContent('#lk-gone')).includes('Locker 3 ('),'a PGT who left training with a locker is flagged');
// vacate 3 with refund
await d.click('.lk-tile[data-lk="3"]');await d.waitForTimeout(200);await d.click('[data-act="lk-end"]');await d.waitForTimeout(300);
const v=await d.evaluate(()=>{const a=DB.lockers.find(x=>x.lk==='3');return{end:a.end,vac:lkState('3')}});
expect(v.vac==='Vacant'&&v.end.how==='Refunded'&&v.end.amt===500,'3 given back; deposit refunded');
expect((await d.textContent('#lk-past td')).trim()==='3','past allotments listed');
// vacate 13 keeping the deposit
await d.click('.lk-tile[data-lk="13"]');await d.waitForTimeout(200);await d.selectOption('#lk-how','Kept (key lost or damage)');await d.click('[data-act="lk-end"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>{const a=DB.lockers.find(x=>x.lk==='13');return a.end.how==='Kept'&&a.end.amt===0&&/key lost/.test(a.end.note)}),'deposit kept when the key is lost');
// out of order
await d.click('.lk-tile[data-lk="12"]');await d.waitForTimeout(200);await d.click('[data-act="lk-broken"]');await d.waitForTimeout(300);
expect(/Out of order/.test(await d.getAttribute('.lk-tile[data-lk="12"]','title')),'locker marked out of order');
// settings: deposit 1000, 26 lockers
await d.click('[data-act="lk-set"]');await d.waitForTimeout(200);await d.fill('#sheetform [name="dep"]','1000');await d.fill('#sheetform [name="n"]','26');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(await d.$$eval('.lk-tile',x=>x.length)===26&&/1,000|1000/.test(await d.textContent('main h2 + p')),'settings: deposit and number of lockers');
const xs=await d.evaluate(()=>EXPORTS.lockers().sheets.map(s=>s.rows.length));expect(xs[0]===27&&xs[1]===3,'Excel: lockers and past allotments '+xs);
// records from the first version (upper and lower rows) become plain numbers
const old=await d.evaluate(()=>{DB.lockers.push({id:uid('LK'),lk:'L5',name:'Old Shape',from:iso(TODAY),keys:1,dep:null,end:null,log:[]});DB.settings.lockers.off=['U7'];DB.settings.lockers.rows=[{k:'U',label:'Upper row',n:12},{k:'L',label:'Lower row',n:12}];
 return{st:lkState('17'),off:lkState('7'),lk:DB.lockers.find(a=>a.name==='Old Shape').lk}});
expect(old.lk==='17'&&old.st==='Deposit pending'&&old.off==='Out of order','old "L5" becomes locker 17, "U7" out of order becomes 7');
await d.setViewportSize({width:390,height:800});await d.evaluate(()=>{location.hash='#overview';setTimeout(()=>location.hash='#lockers',50)});await d.waitForTimeout(500);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'lockers page fits a phone');
await d.screenshot({path:OUT+'lockers.png',fullPage:true});
await b.close()})();
