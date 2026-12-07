const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Ask for a task update by notification (p85.js): the "Ask for an update" form offers a notification, notification and
   WhatsApp, or WhatsApp only; a notification request reaches the assignee's bell; the task says how it was asked;
   the Tasks page asks everyone with late tasks at once. Also: locker allotment fills the PGT's details (lockers.js). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
await ctx.route('https://wa.me/**',r=>r.fulfill({body:'<p>WhatsApp</p>',contentType:'text/html'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));
await d.goto(U);await d.waitForTimeout(1500);
const other=await d.evaluate(()=>DB.staff.find(s=>s.name!==ME&&s.role==='Editor'&&s.seeAll).name);
// two tasks for someone else: one due today, one late
const ids=await d.evaluate(o=>{const mk=(title,due)=>{const t={id:'tn'+Math.random().toString(36).slice(2,8),title,assignee:o,by:ME,status:'Open',due,notes:[],created:new Date().toISOString()};DB.tasks.push(t);return t.id};
 const y=new Date(TODAY);y.setDate(y.getDate()-3);return [mk('Check the hall booking',iso(TODAY)),mk('Send the attendance sheets',iso(y))]},other);
await d.goto(U+'#task-'+ids[0]);await d.waitForTimeout(400);
await d.click('[data-act="tw-ask"]');await d.waitForTimeout(200);
expect(/Ask for an update/.test(await d.textContent('.sheet header')),'"Ask for an update" asks how');
expect(await d.isChecked('#sheetform [name="how"][value="app"]'),'notification is the default');
expect(await d.$$eval('#sheetform [name="how"]',e=>e.map(x=>x.value).join())==='app,app+wa,wa','notification, both, or WhatsApp only');
await d.click('.sheet [data-act="save"]');await d.waitForTimeout(400);
const a=await d.evaluate(id=>DB.tasks.find(t=>t.id===id).asked,ids[0]);
expect(a&&a.via==='app'&&a.by,'request saved as a notification');
expect(await d.evaluate(id=>DB.tasks.find(t=>t.id===id).notes.some(n=>/by notification/.test(n.text)),ids[0]),'noted in the task');
expect(/by notification/.test(await d.textContent('#tn-asked')),'the task says it was asked by notification');
// the assignee gets it under the bell
const nt=await d.evaluate(([o,id])=>{const me=ME;ME=o;try{return ntList().filter(n=>n.kind==='task_ask'&&n.href==='task-'+id).length}catch(e){return 'x '+e.message}finally{ME=me}},[other,ids[0]]);
expect(nt===1,'the assignee\'s bell has the update request');
// WhatsApp only still opens the WhatsApp form
await d.goto(U+'#task-'+ids[1]);await d.waitForTimeout(400);
await d.click('[data-act="tw-ask"]');await d.waitForTimeout(200);await d.check('#sheetform [name="how"][value="wa"]');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(400);
expect(/Please share an update/.test(await d.$eval('#sheetform [name="msg"]',e=>e.value)),'WhatsApp only opens the WhatsApp message');
await d.click('.sheet [data-act="close"]').catch(()=>{});await d.waitForTimeout(300);
// late tasks: one button for all
await d.goto(U+'#tasks');await d.waitForTimeout(400);
const btn=await d.$('[data-act="tn-late"]');expect(!!btn&&/late task/.test(await btn.textContent()),'Tasks page offers "Ask for updates on late tasks"');
if(btn){await btn.click();await d.waitForTimeout(200);
 expect(await d.$(`#sheetform [name="tn"][value="${ids[1]}"]`)!==null,'the late task is listed');
 expect(await d.$(`#sheetform [name="tn"][value="${ids[0]}"]`)===null,'a task due today is not late');
 await d.click('.sheet [data-act="save"]');await d.waitForTimeout(400);
 expect(await d.evaluate(id=>(DB.tasks.find(t=>t.id===id).asked||{}).via,ids[1])==='app','late task asked by notification')}
await b.close()})();
