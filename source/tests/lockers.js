const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Lockers (p84): 24 lockers in two rows; allot to a PGT with the PKR 500 deposit now or later; someone not on the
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
expect(await d.$$eval('.lk-tile',x=>x.length)===24&&await d.$$eval('#lk-row-U .lk-tile',x=>x.length)===12,'24 lockers, 12 in the upper row');
expect(/500/.test(await d.textContent('main h2 + p'))&&(await d.textContent('#lk-n-vac')).trim()==='24','deposit PKR 500; all vacant');
const P=await d.evaluate(()=>{const L=surPop();return[L[0],L[1]].map(p=>({id:p.id,name:p.name,spec:p.spec}))});
// allot U3 with deposit
await d.click('.lk-tile[data-lk="U3"]');await d.waitForTimeout(200);
await d.click('.sheet [data-act="save"]');await d.waitForTimeout(150);expect(/Choose who gets/.test(await d.textContent('#sheeterr')),'must choose who');
await d.evaluate(p=>{const x=DB.pgts.find(y=>y.id===p);x.mobile='0300-4445566'},P[0].id);
await d.selectOption('#lk-pid',P[0].id);await d.waitForTimeout(100);
expect(await d.inputValue('#lk-name')==='Dr. '+P[0].name&&await d.inputValue('#lk-mob')==='0300-4445566'&&await d.inputValue('#lk-spec')===P[0].spec,'choosing a PGT fills name, mobile and department');
await d.fill('#sheetform [name="rcpt"]','R-101');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>{const a=DB.lockers.find(x=>x.lk==='U3');return a.mobile==='0300-4445566'&&!!a.spec}),'mobile and department saved with the allotment');
expect(/Allotted/.test(await d.getAttribute('.lk-tile[data-lk="U3"]','title'))&&(await d.textContent('#lk-held')).includes('500'),'U3 allotted; PKR 500 held');
// allot L1, deposit later
await d.click('.lk-tile[data-lk="L1"]');await d.waitForTimeout(200);await d.selectOption('#lk-pid',P[1].id);await d.uncheck('#lk-paid');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(/Deposit pending/.test(await d.getAttribute('.lk-tile[data-lk="L1"]','title'))&&(await d.textContent('#lk-n-pend')).trim()==='1','L1: deposit pending');
// someone else on L2
await d.click('.lk-tile[data-lk="L2"]');await d.waitForTimeout(200);await d.selectOption('#lk-pid','__other');await d.waitForTimeout(100);
expect(!(await d.getAttribute('#lk-name','readonly'))&&await d.inputValue('#lk-name')==='','someone not on the PGT list: the name box is open to type');
await d.fill('#sheetform [name="name"]','Made-up Person');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(/Made-up Person/.test(await d.getAttribute('.lk-tile[data-lk="L2"]','title')),'L2 allotted to a person not on the list');
// deposit received for L1
await d.click('.lk-tile[data-lk="L1"]');await d.waitForTimeout(200);await d.fill('#sheetform [name="rcpt"]','R-102');await d.click('[data-act="lk-dep"]');await d.waitForTimeout(300);
expect((await d.textContent('#lk-held')).includes('1,500')||(await d.textContent('#lk-held')).includes('1500'),'deposit received later: PKR 1,500 held: '+(await d.textContent('#lk-held')));
// profile
await d.evaluate(p=>{location.hash='#pgt-'+p},P[0].id);await d.waitForTimeout(300);
expect(/Upper 3/.test(await d.textContent('#pgt-locker')),'PGT profile shows the locker');
// the PGT leaves training: flagged
await d.evaluate(p=>{DB.status.push({id:uid('S'),pid:p,status:'Resigned',date:iso(TODAY)});persist();location.hash='#lockers'},P[0].id);await d.waitForTimeout(400);
expect(await d.isVisible('#lk-gone')&&(await d.textContent('#lk-gone')).includes('Upper 3'),'a PGT who left training with a locker is flagged');
// vacate U3 with refund
await d.click('.lk-tile[data-lk="U3"]');await d.waitForTimeout(200);await d.click('[data-act="lk-end"]');await d.waitForTimeout(300);
const v=await d.evaluate(()=>{const a=DB.lockers.find(x=>x.lk==='U3');return{end:a.end,vac:lkState('U3')}});
expect(v.vac==='Vacant'&&v.end.how==='Refunded'&&v.end.amt===500,'U3 given back; deposit refunded');
expect(/Upper 3/.test(await d.textContent('#lk-past')),'past allotments listed');
// vacate L1 keeping the deposit
await d.click('.lk-tile[data-lk="L1"]');await d.waitForTimeout(200);await d.selectOption('#lk-how','Kept (key lost or damage)');await d.click('[data-act="lk-end"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>{const a=DB.lockers.find(x=>x.lk==='L1');return a.end.how==='Kept'&&a.end.amt===0&&/key lost/.test(a.end.note)}),'deposit kept when the key is lost');
// out of order
await d.click('.lk-tile[data-lk="U12"]');await d.waitForTimeout(200);await d.click('[data-act="lk-broken"]');await d.waitForTimeout(300);
expect(/Out of order/.test(await d.getAttribute('.lk-tile[data-lk="U12"]','title')),'locker marked out of order');
// settings: deposit 1000, upper row 14
await d.click('[data-act="lk-set"]');await d.waitForTimeout(200);await d.fill('#sheetform [name="dep"]','1000');await d.fill('#sheetform [name="rn0"]','14');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(await d.$$eval('#lk-row-U .lk-tile',x=>x.length)===14&&/1,000|1000/.test(await d.textContent('main h2 + p')),'settings: deposit and number of lockers');
const xs=await d.evaluate(()=>EXPORTS.lockers().sheets.map(s=>s.rows.length));expect(xs[0]===27&&xs[1]===3,'Excel: lockers and past allotments '+xs);
await d.setViewportSize({width:390,height:800});await d.evaluate(()=>{location.hash='#overview';setTimeout(()=>location.hash='#lockers',50)});await d.waitForTimeout(500);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'lockers page fits a phone');
await d.screenshot({path:OUT+'lockers.png',fullPage:true});
await b.close()})();
