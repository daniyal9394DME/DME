const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Supervisors' feedback on their PGTs (p82): a round; a supervisor picks their name and gives the mobile number on
   record; sees their current PGTs; fills the form for each (sent again, it replaces it); staff see X of Y, who has not
   (WhatsApp), results with concerns flagged; questions can be changed; the PGT's profile shows the feedback. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
const F=await d.evaluate(()=>{const P=new Set(surPop().map(p=>p.id));const s=DB.sups.find(x=>!x.to&&P.has(x.pid)&&DB.faculty.some(f=>f.id===x.fid));const f=DB.faculty.find(x=>x.id===s.fid);f.mobile='03335550101';persist();
 const mine=DB.sups.filter(x=>!x.to&&x.fid===f.id&&P.has(x.pid)).map(x=>x.pid);return{id:f.id,name:facName(f),pgts:[...new Set(mine)]}});
await d.evaluate(()=>{location.hash='#tfb'});await d.waitForTimeout(400);
await d.click('[data-tftab="sf"]');await d.waitForTimeout(200);
expect(/Supervisors give feedback/.test(await d.textContent('main')),'Training feedback page: "From supervisors" tab');
await d.click('[data-act="sf-new"]');await d.waitForTimeout(200);await d.click('.sheet [data-act="save"]');await d.waitForTimeout(500);
const id=await d.evaluate(()=>DB.sfb[0]&&DB.sfb[0].id);
expect(id&&await d.evaluate(()=>location.hash)==='#sfr-'+id,'round opened');
const W0=await d.evaluate(i=>sfWho(sfGet(i)),id);
expect(/0 of \d+ PGTs/.test(await d.textContent('#sf-who-n'))&&W0.all>0,'0 of N PGTs');
await d.evaluate(i=>{UI.pvFull='sf'+i;location.hash='#sfpre-'+i},id);await d.waitForTimeout(500);
await d.fill('#sf-q',F.name.replace(/^(Prof\. )?Dr\. /,'').split(' ')[0]);await d.waitForTimeout(150);await d.click('[data-sfpick="'+F.id+'"]');await d.waitForTimeout(150);
await d.fill('#sfid [name="key"]','03001111111');await d.click('[data-act="sfp-who"]');await d.waitForTimeout(300);
expect(/does not match our record/.test(await d.textContent('#sferr')),'wrong number refused');
await d.fill('#sfid [name="key"]','0333-5550101');await d.click('[data-act="sfp-who"]');await d.waitForTimeout(300);
expect(await d.$$eval('[data-sfpgt]',x=>x.length)===F.pgts.length,'their current PGTs listed: '+F.pgts.length);
const fill=async(pick)=>{await d.evaluate(pick=>{const fm=document.getElementById('sfform');fm.querySelectorAll('.q').forEach(q=>{const R=[...q.querySelectorAll('input[type=radio]')];if(R.length){const y=R.find(r=>r.value==='Yes');(pick==='low'?(y||R[0]):R[R.length-1]).checked=true;if(pick!=='low'&&R.some(r=>r.value==='No'))R.find(r=>r.value==='No').checked=true;return}const t=q.querySelector('textarea');if(t)t.value='Made-up note '+pick})},pick)};
await d.click('[data-sfpgt="'+F.pgts[0]+'"]');await d.waitForTimeout(200);
await d.click('[data-act="sfp-go"]');await d.waitForTimeout(150);expect(/Please answer/.test(await d.textContent('#sferr')),'required questions checked');
await fill('low');await d.click('[data-act="sfp-go"]');await d.waitForTimeout(300);
expect(/Saved/.test(await d.textContent('#sflist'))&&/Done/.test(await d.textContent('[data-sfpgt="'+F.pgts[0]+'"]')),'saved; ticked Done in the list');
await d.click('[data-sfpgt="'+F.pgts[0]+'"]');await d.waitForTimeout(200);expect(/Sending it again replaces it/.test(await d.textContent('#sfform')),'open again: replaces');
await fill('high');await d.click('[data-act="sfp-go"]');await d.waitForTimeout(300);
const st=await d.evaluate(i=>sfGet(i).resp,id);
expect(st.length===1&&st[0].pid===F.pgts[0]&&st[0].fid===F.id&&st[0].a.concern==='No'&&/Made-up note high/.test(JSON.stringify(st[0].a)),'one answer per supervisor and PGT; the second replaced the first');
await d.evaluate(i=>{location.hash='#sfr-'+i},id);await d.waitForTimeout(400);
expect(new RegExp('^1 of '+W0.all+' PGTs').test((await d.textContent('#sf-who-n')).trim()),'1 of N');
expect(await d.$('#sf-res [data-sfrow]')!==null,'results listed');
await d.click('#sf-res [data-sfrow]');await d.waitForTimeout(100);expect(await d.isVisible('#sf-res [data-sfdet]'),'tap a row: full answers');
await d.evaluate(i=>{const r=sfGet(i);r.resp[0].a.concern='Yes';persist();render()},id);await d.waitForTimeout(200);
expect(/Yes/.test(await d.textContent('#sf-res')),'a concern is flagged');
const ex=await d.evaluate(i=>EXPORTS.sfb(i).sheets[0].rows.length,id);expect(ex===2,'Excel: one row per answer');
await d.click('[data-act="sf-wa"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>location.hash==='#messages'&&UI.msg.recs.length>0&&/supervision/.test(UI.msg.text)),'WhatsApp the supervisors not done');
// questions
await d.evaluate(i=>{location.hash='#sfedit-'+i},id);await d.waitForTimeout(300);const nq=await d.evaluate(i=>sfGet(i).q.length,id);
await d.click('[data-act="fe-add"]');await d.waitForTimeout(150);const c=await d.$$('.qcard');await (await c[c.length-1].$('[data-qf="t"]')).fill('A made-up question for supervisors');
await d.click('[data-act="fe-del"][data-i="0"]');await d.waitForTimeout(150);await d.click('[data-act="fe-save"]');await d.waitForTimeout(300);
expect(await d.evaluate(([i,n])=>{const q=sfGet(i).q;return q.length===n&&q[0].k!=='knw'&&q.some(x=>x.t==='A made-up question for supervisors')},[id,nq]),'questions: add, remove, save');
// profile
await d.evaluate(p=>{location.hash='#pgt-'+p},F.pgts[0]);await d.waitForTimeout(400);
expect(/Supervisor's feedback/.test(await d.textContent('#pgt-sfb'))&&/Concern/.test(await d.textContent('#pgt-sfb')),'the PGT profile shows the feedback');
await d.setViewportSize({width:390,height:800});await d.evaluate(i=>{location.hash='#sfr-'+i},id);await d.waitForTimeout(300);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'round page fits a phone');
await b.close()})();
