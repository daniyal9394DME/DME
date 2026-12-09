const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Notifications: the bell lists what is new for the signed-in person (tasks, applications, registrations, problems),
   opening one goes to it and marks it read; each person chooses kinds in Settings → Notifications (saved for them);
   the Director's set-up steps make valid VAPID keys and copy the script, function and schedule. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},permissions:['clipboard-read','clipboard-write']});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));
await d.goto(U);await d.waitForTimeout(1500);
const ids=await d.evaluate(()=>{const now=new Date().toISOString(),other=DB.staff.find(s=>s.name!==ME&&s.role==='Editor').name;
 const t={id:'TN1',title:'Prepare the exam hall',details:'',assignee:ME,by:other,created:iso(TODAY),due:iso(TODAY),priority:'High',status:'To do',progress:0,link:'',check:[],notes:[{at:now,by:other,text:'Task created',sys:true}],doneAt:null};DB.tasks.push(t);
 DB.visitors=[{id:'VN1',kind:'obs',name:'Test Observer',unit:'CCU',regAt:now,fees:[]}];
 const p=DB.pgts.find(x=>x.reg==='Verified');const q={...p,id:'PN1',name:'New Registrant',reg:'Pending',regAt:now};DB.pgts.push(q);
 DB.uprefs=[];persist();render();return{other}});
const cnt=async()=>d.evaluate(()=>{const c=document.querySelector('#bellbtn .bellcnt');return c.hidden?0:+c.textContent});
expect(!!(await d.$('#bellbtn')),'bell in the top bar');
const c0=await cnt();expect(c0>=4,'new items counted: '+c0);
await d.click('#bellbtn');await d.waitForTimeout(200);const items=await d.$$eval('.nt-item',a=>a.map(x=>x.dataset.nt));
expect((await d.$$('.nt-item.unread')).length===c0&&await cnt()===0,'opening the bell: the new ones stay highlighted while it is open, and the count clears');
expect(['task_new:TN1','obs_new:VN1','pgt_new:PN1'].every(k=>items.includes(k))&&items.some(k=>/^task_due:TN1/.test(k)),'lists the new task, task due today, observership application and PGT registration');
await d.click('.nt-item[data-nt="task_new:TN1"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>location.hash)==='#task-TN1','opening one goes to it');expect(await cnt()===0,'opening the list marks what it shows as read');
await d.click('#bellbtn');await d.waitForTimeout(150);expect(!(await d.$('[data-act="nt-all"]'))&&(await d.$$('.nt-item.unread')).length===0,'opened again: nothing new, no "Mark all as read"');
await d.keyboard.press('Escape');await d.waitForTimeout(100);expect(!(await d.isVisible('.ntpanel')),'Esc closes the panel');
await d.click('#bellbtn');await d.waitForTimeout(150);const vp=d.viewportSize();await d.mouse.click(vp.width/3,vp.height/2);await d.waitForTimeout(150);
expect(!(await d.isVisible('.ntpanel')),'a click outside closes the panel');
await d.click('#bellbtn');await d.waitForTimeout(150);await d.click('.ntpanel .nt-h');await d.waitForTimeout(150);expect(await d.isVisible('.ntpanel'),'a click inside keeps it open');
await d.mouse.click(30,20);await d.waitForTimeout(150);expect(!(await d.isVisible('.ntpanel')),'a click on the top bar closes it');
await d.keyboard.press('Escape');await d.evaluate(()=>{document.getElementById('overlay').innerHTML=''});
// a new one after that is unread again
await d.evaluate(()=>{DB.visitors.push({id:'VN2',kind:'obs',name:'Second Observer',unit:'Cath Lab',regAt:new Date(Date.now()+1000).toISOString(),fees:[]});persist();render()});await d.waitForTimeout(200);
expect(await cnt()===1,'a newer application shows as new');
// choices per person
await d.goto(U+'#settings');await d.waitForTimeout(300);await d.click('main .st-tab[data-sttab="notif"]');await d.waitForTimeout(150);
const kinds=await d.$$eval('#set-notif [data-ntc="app"]',a=>a.map(x=>x.dataset.ntk));expect(kinds.includes('problem')&&kinds.includes('obs_new')&&kinds.length===10&&kinds.includes('rot_mo'),'Director sees all 10 kinds (with the movement order reminder)');
await d.uncheck('#set-notif [data-ntk="obs_new"][data-ntc="app"]');await d.waitForTimeout(200);
expect(await cnt()===0&&!(await d.evaluate(()=>ntList().some(x=>x.kind==='obs_new'))),'turning a kind off removes it from the bell');
expect(await d.evaluate(()=>{const r=DB.uprefs.find(x=>x.who===dashWho());return r&&r.notif.kinds.obs_new.app===false}),'saved for this person');
expect(/work in the live app/.test(await d.textContent('#set-notif')),'phone part explains it works in the live app');
// set-up steps
expect(!!(await d.$('#set-pushsetup')),'Director sees the set-up steps');
await d.click('[data-act="ps-keys"]');await d.waitForTimeout(400);
const keys=await d.evaluate(()=>({pub:DB.settings.push.pub,priv:UI.pushKeys&&UI.pushKeys.priv}));
const wp=require(N+'web-push');let valid=false;try{wp.setVapidDetails('mailto:test@example.org',keys.pub,keys.priv);valid=true}catch(e){console.log(e.message)}
expect(valid&&Buffer.from(keys.pub,'base64url').length===65&&Buffer.from(keys.priv,'base64url').length===32,'keys made in the browser are valid VAPID keys');
expect(await d.evaluate(()=>!JSON.stringify(DB).includes(UI.pushKeys.priv)),'the private key is not saved in the app');
for(const [k,re] of [['sql',/create table if not exists public\.dme_push_subs/],['fn',/dme_push_pending[\s\S]*Deno\.serve/],['cron',/cron\.schedule\('dme-push'[\s\S]*functions\/v1\/dme-push/]]){
 await d.click(`[data-act="ps-copy"][data-k="${k}"]`);await d.waitForTimeout(150);expect(re.test(await d.evaluate(()=>navigator.clipboard.readText())),'copies the '+k)}
// another person: their own choices, no Director-only kinds
await d.evaluate(n=>localStorage.setItem('ric-dme-me',n),ids.other);await d.reload();await d.waitForTimeout(1200);
await d.click('#bellbtn');await d.waitForTimeout(150);await d.click('[data-act="nt-settings"]');await d.waitForTimeout(200);
const k2=await d.$$eval('.sheet #set-notif [data-ntc="app"]',a=>a.map(x=>x.dataset.ntk));
expect(k2.length>0&&!k2.includes('problem')&&await d.$eval('.sheet #set-notif [data-ntk="obs_new"][data-ntc="app"]',e=>e.checked),'another person opens their own choices from the bell (no Director-only kinds)');
await d.uncheck('.sheet #set-notif [data-ntk="task_due"][data-ntc="app"]');await d.waitForTimeout(150);
expect(await d.evaluate(()=>{const r=DB.uprefs.find(x=>x.who===dashWho());return r&&r.notif.kinds.task_due.app===false}),'their choice is saved for them');
await d.click('[data-act="save"]');await d.waitForTimeout(150);
await d.evaluate(()=>localStorage.removeItem('ric-dme-me'));
// the service worker shows notifications and opens the right page
const sw=fs.readFileSync(path.join(__dirname,'..','hosting','sw.js'),'utf8');expect(/addEventListener\("push"/.test(sw)&&/notificationclick/.test(sw),'service worker shows phone notifications and opens the page');
await d.setViewportSize({width:390,height:844});await d.goto(U+'#overview');await d.waitForTimeout(300);await d.click('#bellbtn');await d.waitForTimeout(200);
expect(await d.evaluate(()=>{const p=document.querySelector('.ntpanel').getBoundingClientRect();return p.left>=0&&p.right<=innerWidth}),'the list fits a phone');
await b.close()})();
