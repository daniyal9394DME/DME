const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Tasks on WhatsApp: a team member's WhatsApp number; a new task sent on WhatsApp after saving, with a link that opens
   the task; "Ask for an update"; the assignee sees the request (task and dashboard), posts an update and sends it back. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
await ctx.route('https://wa.me/**',r=>r.fulfill({body:'<p>WhatsApp</p>',contentType:'text/html'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));
const wa=async fn=>{const [p]=await Promise.all([ctx.waitForEvent('page',{timeout:15000}),fn()]);const u=p.url();await p.close();return decodeURIComponent(u)};
await d.goto(U);await d.waitForTimeout(1500);
const me=await d.evaluate(()=>ME),other=await d.evaluate(()=>DB.staff.find(s=>s.name!==ME&&s.role==='Editor'&&s.seeAll).name),viewer=await d.evaluate(()=>(DB.staff.find(s=>s.role==='Viewer')||{}).name);
// WhatsApp numbers in the team list
await d.goto(U+'#settings');await d.waitForTimeout(300);
for(const [name,num] of [[other,'0300-1234567'],[me,'0321-7654321']]){await d.evaluate(n=>sheetTeam(DB.staff.find(s=>s.name===n)),name);await d.waitForTimeout(150);
 await d.fill('#sheetform [name="wa"]',num);await d.click('[data-act="save"]');await d.waitForTimeout(200)}
expect(await d.evaluate(n=>DB.staff.find(s=>s.name===n).mobile,other)==='0300-1234567','WhatsApp number saved for a team member');
// new task for someone else, sent on WhatsApp straight after saving
await d.goto(U+'#tasks');await d.waitForTimeout(300);await d.evaluate(()=>sheetTask(null,{}));await d.waitForTimeout(200);
await d.fill('#sheetform [name="title"]','Book the auditorium for the test workshop');await d.selectOption('#sheetform [name="assignee"]',other);
expect(await d.isChecked('#sheetform [name="twafter"]'),'"Send it on WhatsApp after saving" offered and ticked');
await d.click('[data-act="save"]');await d.waitForTimeout(500);
const tid=await d.evaluate(()=>DB.tasks[DB.tasks.length-1].id);
expect(await d.evaluate(()=>location.hash)==='#task-'+tid&&/Send the task on WhatsApp/.test(await d.textContent('.sheet header')),'goes to the task and opens the WhatsApp message');
const msg=await d.$eval('#sheetform [name="msg"]',e=>e.value);expect(/Book the auditorium/.test(msg)&&msg.includes('#task-'+tid),'message has the task and a link to it');
let url=await wa(()=>d.click('[data-act="save"]'));expect(/^https:\/\/wa\.me\/923001234567\?text=/.test(url)&&url.includes('#task-'+tid),'WhatsApp opens to their number with the message');
expect(await d.evaluate(id=>DB.tasks.find(t=>t.id===id).notes.some(n=>/Sent to .* on WhatsApp/.test(n.text)),tid),'noted in the task');
// ask for an update
await d.waitForTimeout(300);await d.click('[data-act="tw-ask"]');await d.waitForTimeout(200);
await d.check('#sheetform [name="how"][value="wa"]');await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect(/Please share an update/.test(await d.$eval('#sheetform [name="msg"]',e=>e.value)),'update request message');
url=await wa(()=>d.click('[data-act="save"]'));expect(url.includes('#task-'+tid),'update request sent with the link');
await d.waitForTimeout(300);expect(/Update requested from/.test(await d.textContent('main')),'task shows the request is waiting');
// the assignee opens the link
await d.evaluate(n=>localStorage.setItem('ric-dme-me',n),other);await d.goto(U+'#task-'+tid);await d.reload();await d.waitForTimeout(1200);
expect(/Book the auditorium/.test(await d.textContent('main h2')),'the link opens the task for the assignee');
expect(/asked for an update/.test(await d.textContent('main')),'assignee sees the request');
await d.goto(U+'#overview');await d.waitForTimeout(400);expect(/update requested from you/i.test(await d.textContent('main')),'assignee\'s dashboard shows it');
await d.goto(U+'#task-'+tid);await d.waitForTimeout(300);await d.click('[data-act="tw-focus"]');await d.fill('#tnote','Booked for 10 December, 9 am');await d.click('[data-act="t-note"]');await d.waitForTimeout(300);
expect(!/asked for an update/.test(await d.textContent('main'))&&!!(await d.$('[data-act="tw-reply"]')),'after the update: request cleared, offer to send it back');
await d.click('[data-act="tw-reply"]');await d.waitForTimeout(200);expect(/Booked for 10 December/.test(await d.$eval('#sheetform [name="msg"]',e=>e.value)),'reply carries the update');
url=await wa(()=>d.click('[data-act="save"]'));expect(/wa\.me\/923217654321/.test(url),'reply goes to the person who asked');
// a Viewer cannot save updates: they see the request and reply on WhatsApp
if(viewer){await d.evaluate(([id,v])=>{localStorage.removeItem('ric-dme-me');const t=DB.tasks.find(x=>x.id===id);t.assignee=v;t.asked={at:new Date().toISOString(),by:DB.staff.find(s=>s.role==='Admin').name};persist()},[tid,viewer]);
 await d.evaluate(v=>localStorage.setItem('ric-dme-me',v),viewer);await d.goto(U+'#task-'+tid);await d.reload();await d.waitForTimeout(1200);
 expect(/asked for an update/.test(await d.textContent('main'))&&!!(await d.$('[data-act="tw-reply"]:not([hidden])')),'a Viewer sees the request with "Reply on WhatsApp"');
 url=await wa(()=>d.click('[data-act="tw-reply"]'));expect(/wa\.me\/923217654321/.test(url)&&/Update on/.test(url),'the Viewer\'s reply opens WhatsApp to the person who asked')}
await d.evaluate(()=>localStorage.removeItem('ric-dme-me'));
await b.close()})();
