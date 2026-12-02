const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Two functions that shared a name broke pages: a trainee's workshop list (wsRegState) and "Add rotation" on a PGT profile
   (sheetRot). Both must work, and PGTs changed by the old rotation fault are listed in Data checks. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));
await d.goto(U);await d.waitForTimeout(1500);
// a trainee registered for a workshop through the app
const pid=await d.evaluate(()=>{const p=DB.pgts.find(x=>x.reg==="Verified");const w=DB.workshops[0];w.regs=w.regs||[];w.regs.push({id:'RGc',pid:p.id,at:new Date().toISOString(),a:{name:'Dr. '+p.name},status:'Confirmed'});persist();return p.id});
await d.goto(U+'#pgt-'+pid);await d.waitForTimeout(400);let t=await d.textContent('main');
expect(!/could not be shown/.test(t)&&/Workshops/.test(t),'profile of a trainee registered for a workshop opens, with the workshop listed');
// Add rotation on a PGT profile opens the PGT rotation form and keeps the PGT's training start
const start0=await d.evaluate(id=>DB.pgts.find(p=>p.id===id).start,pid);
await d.click('main [data-act="rot"]');await d.waitForTimeout(300);
expect(/(Add rotation|Pre-IMM rotation) · Dr\./.test(await d.textContent('.sheet header')),'"Add rotation" opens the PGT rotation form');
expect(!(await d.$('#sheetform [name="inst"]')),'not the rotating-trainee form');
await d.click('.sheet header [data-act="close"]');
expect(await d.evaluate(([id,s])=>DB.pgts.find(p=>p.id===id).start===s,[pid,start0]),'training start unchanged');
// a PGT changed by the old fault shows in Data checks and on the dashboard
await d.evaluate(id=>{DB.audit.unshift({at:new Date().toISOString(),by:'Test',what:'Rotating trainee edited: Dr. X',ref:'rot-'+id});persist()},pid);
await d.goto(U+'#datacheck');await d.waitForTimeout(400);t=await d.textContent('main');
expect(/Check these trainees' details · 1/.test(t),'Data checks lists the PGT changed by the rotation-form fault');
await d.goto(U+'#overview');await d.waitForTimeout(400);expect(/rotation form fault/.test(await d.textContent('main')),'dashboard asks to check it');
await d.goto(U+'#datacheck');await d.waitForTimeout(300);await d.click('[data-act="rotfix-ok"]');await d.waitForTimeout(300);
expect(!/Check these trainees' details/.test(await d.textContent('main')),'"Checked" clears it');
await b.close()})();
