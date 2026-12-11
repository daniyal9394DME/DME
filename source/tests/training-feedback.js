const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Anonymous feedback on training (p81): the office opens a round; a PGT picks their name and gives the mobile number
   on record; rates supervisor, department, teaching, wellbeing; only a tick is kept against the PGT, the answers carry
   the supervisor and department only (no name, number, code or time); one response per PGT per round; results by
   supervisor and by department; WhatsApp those who have not; questions can be changed; close the round. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
// two PGTs in training (made-up numbers); the first has a current supervisor
const P=await d.evaluate(()=>{const L=surPop().filter(p=>p.code);const a=L[0],c=L[1];a.mobile='03001112201';c.mobile='03001112202';
 let s=DB.sups.find(x=>x.pid===a.id&&!x.to);if(!s){s={id:uid('S'),pid:a.id,fid:DB.faculty[0].id,from:'2025-01-01'};DB.sups.push(s)}
 persist();return{a:{id:a.id,name:a.name,code:a.code,spec:a.spec},c:{id:c.id,name:c.name,code:c.code},sup:facName(DB.faculty.find(f=>f.id===s.fid)),n:surPop().length}});
await d.evaluate(()=>{location.hash='#tfb'});await d.waitForTimeout(400);
expect(/Training feedback/.test(await d.textContent('main'))&&/No rounds yet/.test(await d.textContent('main')),'menu page: no rounds yet');
expect(await d.evaluate(()=>[...document.querySelectorAll('nav a, nav button, #nav *')].some(x=>/Training feedback/.test(x.textContent))),'in the menu');
await d.click('[data-act="tf-new"]');await d.waitForTimeout(200);
expect(await d.inputValue('#sheetform [name="title"]')!=='','new round: title filled in');
await d.click('.sheet [data-act="save"]');await d.waitForTimeout(500);
const id=await d.evaluate(()=>DB.tfb[0]&&DB.tfb[0].id);
expect(id&&await d.evaluate(()=>location.hash)==='#tfr-'+id,'round opened; its page shows');
expect((await d.textContent('#tf-who-n')).trim()===`0 of ${P.n}`,`0 of ${P.n} responded`);
expect(await d.evaluate(i=>DB.tfb.find(r=>r.id===i).q.length>15,id),'standard questions in 4 sections');
// the PGT fills the form (preview in the prototype)
await d.evaluate(i=>{UI.pvFull='tf'+i;location.hash='#tfpre-'+i},id);await d.waitForTimeout(500);
expect(/Your answers are anonymous/.test(await d.textContent('#tfhost')),'form says the answers are anonymous');
await d.fill('#tf-q',P.a.name.split(' ')[0]);await d.waitForTimeout(150);
await d.click(`[data-tfpick="${P.a.code}"]`);await d.waitForTimeout(200);
await d.fill('#tfid [name="key"]','03009999999');await d.click('[data-act="tfp-who"]');await d.waitForTimeout(300);
expect(/does not match our record/.test(await d.textContent('#tferr')),'wrong number: refused');
await d.fill('#tfid [name="key"]','0300-1112201');await d.click('[data-act="tfp-who"]');await d.waitForTimeout(300);
expect(await d.isVisible('#tfform')&&(await d.textContent('#tfform')).includes(P.sup),'right number: the form opens with the supervisor\'s name');
await d.click('[data-act="tfp-go"]');await d.waitForTimeout(200);
expect(/Please answer/.test(await d.textContent('#tferr')),'required questions are checked');
const fill=async(pick)=>{await d.evaluate(pick=>{const fm=document.getElementById('tfform');fm.querySelectorAll('.q').forEach(q=>{const R=[...q.querySelectorAll('input[type=radio]')];if(R.length){(pick==='low'?R[0]:R[R.length-1]).checked=true;return}const c=q.querySelector('input[type=checkbox]');if(c){c.checked=true;return}const t=q.querySelector('textarea');if(t)t.value='Made-up comment '+pick})},pick)};
await fill('low');await d.click('[data-act="tfp-go"]');await d.waitForTimeout(400);
expect(await d.isVisible('#tf-thanks'),'sent: thank you');
const st=await d.evaluate(i=>{const r=DB.tfb.find(x=>x.id===i);return{done:r.done,resp:r.resp}},id);
expect(st.done[P.a.id]===true&&st.resp.length===1,'a tick against the PGT; one response');
const js=JSON.stringify(st.resp[0]);
expect(st.resp[0].sup===P.sup&&st.resp[0].unit===P.a.spec,'the answer carries the supervisor and department');
expect(!js.includes(P.a.name)&&!js.includes('1112201')&&!js.includes(P.a.code)&&!js.includes(P.a.id)&&!/"at"|20\d\d-\d\d-\d\d/.test(js),'no name, number, code, id or time in the answer: '+js.slice(0,140));
expect(typeof st.done[P.a.id]==='boolean','the tick has no time');
// the same PGT again
await d.evaluate(i=>{UI.pvFull='tf'+i;TFPUB.id='';location.hash='#tfb';setTimeout(()=>location.hash='#tfpre-'+i,50)},id);await d.waitForTimeout(700);
await d.click('[data-act="tfp-byid"]').catch(()=>{});
await d.evaluate(()=>{TFPUB.byId=true;tfRender()});await d.fill('#tfid [name="code"]',P.a.code);await d.fill('#tfid [name="key"]','03001112201');await d.click('[data-act="tfp-who"]');await d.waitForTimeout(300);
expect(/already sent feedback/.test(await d.textContent('#tfhost')),'one response per PGT per round');
// a second PGT, by PGT ID
await d.click('[data-act="tfp-notme"]');await d.waitForTimeout(200);await d.evaluate(()=>{TFPUB.byId=true;tfRender()});
await d.fill('#tfid [name="code"]',P.c.code);await d.fill('#tfid [name="key"]','03001112202');await d.click('[data-act="tfp-who"]');await d.waitForTimeout(300);
await fill('high');await d.click('[data-act="tfp-go"]');await d.waitForTimeout(400);
expect(await d.isVisible('#tf-thanks'),'second PGT sent');
// results
await d.evaluate(i=>{location.hash='#tfr-'+i},id);await d.waitForTimeout(500);
expect((await d.textContent('#tf-nresp')).trim()==='2'&&(await d.textContent('#tf-who-n')).trim()===`2 of ${P.n}`,'2 responses; 2 of N responded');
expect((await d.textContent('#tf-sup')).includes(P.sup)&&(await d.$('#tf-sup td.d-red'))!==null,'by supervisor: name and a low average in red');
expect((await d.textContent('#tf-unit')).includes(P.a.spec),'by department');
expect(/Made-up comment/.test(await d.textContent('main')),'comments listed');
expect((await d.textContent('#tf-done')).includes(P.a.name)&&!(await d.textContent('#tf-left')).includes(P.a.name),'who has responded and who has not');
const xs=await d.evaluate(i=>{const x=EXPORTS.tfb(i);return x.sheets.map(s=>s.name+':'+s.rows.length)},id);
expect(xs.join(',')===`Responses:3,By supervisor:${xs[1].split(':')[1]},By department:${xs[2].split(':')[1]}`&&xs.length===3,'Excel: responses, by supervisor, by department '+xs);
await d.click('[data-act="tf-wa"]');await d.waitForTimeout(400);
expect(await d.evaluate(n=>location.hash==='#messages'&&UI.msg.recs.length===n-2&&/anonymous/.test(UI.msg.text),P.n),'WhatsApp the PGTs who have not responded');
// questions editor
await d.evaluate(i=>{location.hash='#tfedit-'+i},id);await d.waitForTimeout(400);
const nq=await d.evaluate(i=>DB.tfb.find(r=>r.id===i).q.length,id),k1=await d.evaluate(i=>DB.tfb.find(r=>r.id===i).q[1].k,id);
await d.click('[data-act="fe-add"]');await d.waitForTimeout(200);
const cards=await d.$$('.qcard');await (await cards[cards.length-1].$('[data-qf="t"]')).fill('A made-up extra question');
await d.click('[data-act="fe-up"][data-i="1"]');await d.waitForTimeout(200);
await d.click('[data-act="fe-save"]');await d.waitForTimeout(400);
expect(await d.evaluate(([i,n,k])=>{const r=DB.tfb.find(x=>x.id===i);return r.q.length===n+1&&r.q[0].k===k&&r.q.some(q=>q.t==='A made-up extra question')},[id,nq,k1]),'questions: add, move, save');
// close the round
await d.evaluate(i=>{location.hash='#tfr-'+i},id);await d.waitForTimeout(300);
await d.click('[data-act="tf-toggle"]');await d.waitForTimeout(300);
expect(await d.evaluate(i=>DB.tfb.find(r=>r.id===i).open===false,id)&&/Closed/.test(await d.textContent('main h2')),'round closed');
await d.evaluate(i=>{UI.pvFull='tf'+i;TFPUB.id='';location.hash='#tfpre-'+i},id);await d.waitForTimeout(600);
expect(/round is closed/.test(await d.textContent('#tfhost')),'a closed round refuses new answers');
// the list page
await d.evaluate(()=>{location.hash='#tfb'});await d.waitForTimeout(300);
expect((await d.textContent('#tf-rounds')).includes('2 of '+P.n),'the rounds list shows who has responded');
await d.setViewportSize({width:390,height:800});await d.evaluate(i=>{location.hash='#tfr-'+i},id);await d.waitForTimeout(400);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'round page fits a phone screen');
await d.screenshot({path:OUT+'training-feedback.png',fullPage:false});
await b.close()})();
