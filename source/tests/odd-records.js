const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Records saved by older versions or partly filled must still open: a training status form without the research part,
   a PGT without an ID yet, a workshop without feedback questions or accounts, an exam with no marks, a task without a
   checklist, an orientation without lists, a rotating trainee without an end date, leave without dates.
   And if a page ever fails, it still opens with a note and the basic details. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();const errs=[];d.on('pageerror',e=>{errs.push(e.message);console.log('ERR',e.message)});
await d.goto(U);await d.waitForTimeout(1500);
const ids=await d.evaluate(()=>{const p=DB.pgts[0],q=DB.pgts[1],w=DB.workshops[0],x=DB.exams[0],t=DB.tasks[0];
 p.survey={at:new Date().toISOString(),acls:{have:'yes'},bls:{have:'no'}};                     // training status without the research part
 delete q.code;                                                                                 // new registration, no PGT ID yet
 delete w.fbq;delete w.expenses;delete w.log;delete w.reg;                                      // older workshop
 delete x.marks;delete x.absent;                                                                // exam with no marks yet
 delete t.check;delete t.notes;                                                                 // older task
 DB.orients=DB.orients||[];DB.orients.push({id:'ORx',cycle:'2026-07',month:'2026-07',stage:0}); // orientation without lists
 DB.visitors=[{id:'VRx',kind:'rot',name:'Test Rotation',inst:'X',unit:'Cardiology',start:'2026-11-01'}]; // no end date yet
 DB.leaves.push({id:'LVx',pid:p.id,type:'Casual'});                                             // leave without dates
 persist();return{p:p.id,q:q.id,w:w.id,x:x.id,t:t.id}});
const pages=['pgt-'+ids.p,'pgt-'+ids.q,'pgts','datacheck','verify','status','leaves','overview','ws-'+ids.w,'workshops','calendar','exam-'+ids.x,'exams','task-'+ids.t,'tasks','orient-ORx','orientation','rot-VRx','rotating','supervisors'];
for(const h of pages){await d.goto(U+'#'+h);await d.waitForTimeout(250);const t=await d.textContent('main');
 expect(!/Part of this page could not be shown/.test(t)&&t.trim().length>30,'opens: #'+h)}
await d.goto(U+'#pgt-'+ids.p);await d.waitForTimeout(300);const tp=await d.textContent('main');
expect(/Training status/.test(tp),'profile with a partly filled training status shows it'+(/Training status/.test(tp)?'':': '+tp.slice(0,160)));
// safety net: a page that fails still opens with the basic details
await d.evaluate(()=>{window.__v=vPgt;vPgt=function(){throw new Error('test failure')};render()});await d.waitForTimeout(250);
const t=await d.textContent('main');expect(/Part of this page could not be shown/.test(t)&&/test failure/.test(t)&&!!(await d.$('[data-act="safe-edit-pgt"]')),'a failing page still opens with a note, the details and Edit');
await d.click('[data-act="safe-edit-pgt"]');await d.waitForTimeout(200);expect(await d.isVisible('#sheetform'),'Edit opens from the note');
await d.evaluate(()=>{vPgt=window.__v});
await d.goto(U+'#kiosk');await d.waitForTimeout(250);expect(/Daily attendance/.test(await d.textContent('main')),'opens: #kiosk (checked last: it keeps the screen on the kiosk)');
await b.close()})();
