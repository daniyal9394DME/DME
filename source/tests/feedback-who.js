const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Workshop feedback, who has sent it (p79): the form asks for the registered mobile number; the registration gets a
   tick, the answers are saved without the number or the name and with the date only; one response per number; a
   number not on the list can send anyway; staff see X of Y, those not yet sent (WhatsApp them), mark "given on paper". */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
// a held workshop with 4 confirmed participants (made up), one absent, one cancelled
const W=await d.evaluate(()=>{const w=DB.workshops[0];w.stage=5;w.fbOpen=true;w.fbResp=[];w.reg=w.reg||{};
 w.regs=[{id:'F1',status:'Confirmed',present:true,a:{name:'Hamza Tariq',mobile:'0321-1110003'}},{id:'F2',status:'Confirmed',present:true,a:{name:'Ayesha Noor',mobile:'03121110006'}},
  {id:'F3',status:'Confirmed',present:true,a:{name:'Usman Ali',mobile:'03331110007'}},{id:'F4',status:'Confirmed',present:false,a:{name:'Absent Person',mobile:'03331110008'}},
  {id:'F5',status:'Cancelled',a:{name:'Cancelled Person',mobile:'03331110009'}}];persist();return w.id});
await d.evaluate(id=>{location.hash='#ws-'+id},W);await d.waitForTimeout(500);
expect(/Who has sent feedback/.test(await d.textContent('#fbwho-panel'))&&(await d.textContent('#fbwho-n')).trim()==='0 of 3','workshop page: 0 of 3 (absent and cancelled left out)');
// fill as participant
await d.evaluate(id=>{location.hash='#fb-'+id},W);await d.waitForTimeout(400);
expect(await d.isVisible('#fbform [name="fb-whomob"]'),'the form asks for the registered mobile number');
const fillAll=async()=>{await d.evaluate(()=>{const fm=document.getElementById('fbform');fm.querySelectorAll('.q').forEach(q=>{const r=q.querySelector('input[type=radio]');if(r){r.checked=true;return}const s=q.querySelector('select');if(s&&s.options.length>1){s.selectedIndex=1;return}const t=q.querySelector('textarea,input[type=text]');if(t&&t.name!=='fb-whomob')t.value='Good'})})};
await fillAll();await d.click('[data-act="fb-submit"]');await d.waitForTimeout(200);
expect(/mobile number you registered with/.test(await d.textContent('#fberr')),'number required');
await d.fill('#fbform [name="fb-whomob"]','03009999999');await d.click('[data-act="fb-submit"]');await d.waitForTimeout(200);
expect(/not on the registration list/.test(await d.textContent('#fberr')),'a number not on the list: asked to check');
await d.click('[data-act="fb-submit"]');await d.waitForTimeout(300);expect(/Thank you/.test(await d.textContent('main')),'…and can send anyway');
await d.click('[data-act="fb-again"]');await d.waitForTimeout(300);
await fillAll();await d.fill('#fbform [name="fb-whomob"]','+92 321 1110003');await d.click('[data-act="fb-submit"]');await d.waitForTimeout(300);
expect(/Thank you/.test(await d.textContent('main')),'a registered number (written as +92 …) is accepted');
const st=await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id);return{tick:w.regs.find(r=>r.id==='F1').fbDone===true,n:w.fbResp.length,last:w.fbResp[w.fbResp.length-1]}},W);
expect(st.tick&&st.n===2,'the registration is ticked; 2 responses');
expect(/^\d{4}-\d{2}-\d{2}$/.test(st.last.at)&&!JSON.stringify(st.last).includes('1110003')&&!/Hamza/.test(JSON.stringify(st.last)),'answers saved with the date only, no number or name: '+JSON.stringify(st.last).slice(0,120));
await d.click('[data-act="fb-again"]');await d.waitForTimeout(300);await fillAll();await d.fill('#fbform [name="fb-whomob"]','03211110003');await d.click('[data-act="fb-submit"]');await d.waitForTimeout(300);
expect(/already been received/.test(await d.textContent('#fberr')),'one response per registered number');
// staff view
await d.evaluate(id=>{location.hash='#ws-'+id},W);await d.waitForTimeout(500);
expect((await d.textContent('#fbwho-n')).trim()==='1 of 3'&&/Hamza Tariq/.test(await d.textContent('#fbwho-done'))&&/Ayesha Noor/.test(await d.textContent('#fbwho-left')),'1 of 3; lists who has and has not');
await d.click('#fbwho-left [data-act="fbw-paper"][data-r="F3"]');await d.waitForTimeout(300);
expect((await d.textContent('#fbwho-n')).trim()==='2 of 3'&&/Usman Ali on paper/.test(await d.textContent('#fbwho-done')),'"Given on paper" ticks them');
await d.screenshot({path:OUT+'feedback-who.png'});
await d.click('#fbwho-panel details:last-of-type summary');await d.click('#fbwho-done [data-act="fbw-unpaper"]');await d.waitForTimeout(300);expect((await d.textContent('#fbwho-n')).trim()==='1 of 3','undo a paper tick');
await d.click('[data-act="fbw-wa"]');await d.waitForTimeout(500);
const m=await d.evaluate(()=>({n:UI.msg.recs.length,t:UI.msg.text,h:location.hash}));
expect(m.h==='#messages'&&m.n===2&&/feedback form/.test(m.t)&&/registered with/.test(m.t),'WhatsApp the 2 who have not, with the link');
// responses download shows the date
expect(await d.evaluate(id=>fbAtTxt('2026-12-05')===fd('2026-12-05')&&/2026/.test(fbAtTxt('2026-12-05T10:00:00Z')),W),'date-only and older timestamps both shown');
// no registrations with numbers: the form is as before
await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id);w.regs.forEach(r=>delete r.a.mobile);persist();location.hash='#fb-'+id},W);await d.waitForTimeout(400);
expect(!(await d.$('#fbform [name="fb-whomob"]')),'no registered numbers: no mobile box');
await b.close()})();
