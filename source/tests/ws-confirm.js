const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Workshops (p91): registrants confirm attendance themselves through their own link on WhatsApp (yes / not sure /
   cannot attend, with a note); answers show on the registration panel; one tap moves those who cannot attend to
   Cancelled; a wrong key is refused. Posters: added as a picture (made smaller), shown on the workshop page and on
   the confirm-attendance page, seen full size and downloaded, removed. The database part is in public-form.js. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,200)));await d.goto(U);await d.waitForTimeout(1200);
// a workshop taking registrations, three people holding seats (made up)
const W=await d.evaluate(()=>{const w=DB.workshops.find(x=>x.stage===4)||DB.workshops[0];w.stage=4;const t=new Date(TODAY);t.setDate(t.getDate()+10);w.date=iso(t);w.seats=3;w.fee=0;w.payMode='free';
 const mk=(id,name,mob,st)=>({id,at:new Date().toISOString(),a:{name,mobile:mob,cat:'PGT'},paid:false,status:st});
 w.regs=[mk('RGA','Asma Madeup','03001111111','Confirmed'),mk('RGB','Bilal Testcase','03002222222','Confirmed'),mk('RGC','Chand Example','03003333333','Confirmed'),mk('RGD','Dawood Later','03004444444','Waiting list')];
 regSync(w);persist();UI.rgTab='Confirmed';return{id:w.id,title:w.title}});
await d.evaluate(id=>{location.hash='#ws-'+id},W.id);await d.waitForTimeout(800);
let box=await d.textContent('#wsc-box').catch(()=>'');expect(/Will they attend\?/.test(box)&&/3 not asked yet/.test(box),'registration panel: "Will they attend?" ('+box.replace(/\s+/g,' ').trim().slice(0,90)+')');
await d.click('[data-act="wsc-ask"]');await d.waitForTimeout(600);
const M=await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id);return{recs:UI.msg.recs.map(r=>r.vars.link),text:UI.msg.text,keys:w.regs.map(r=>r.ck||''),asked:w.regs.map(r=>!!r.wscAsk)}},W.id);
expect(M.recs.length===3&&M.recs.every(l=>/\?wsc=/.test(l))&&new Set(M.recs).size===3,'each of the 3 holding a seat gets their own link (not the waiting list)');
expect(/within 2 days/.test(M.text)&&/next person on the waiting list/.test(M.text),'the message says the link ends after 2 days (p100)');
const U2=await d.evaluate(id=>DB.workshops.find(x=>x.id===id).regs.slice(0,3).map(r=>Date.parse(r.wscUntil)-Date.parse(r.wscAsk)),W.id);expect(U2.every(x=>x===2*864e5),'each link ends 2 days after it is sent');
expect(/\{link\}/.test(M.text)&&M.keys.slice(0,3).every(k=>k.length>=8)&&!M.keys[3]&&M.asked.slice(0,3).every(Boolean),'message with {link}; each link has its own key; asked time kept');
const key=M.keys[1];
// the registrant's page
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGB.wrongkey123');await d.waitForTimeout(400);
expect(/not valid/.test(await d.textContent('#main')),'a wrong key: "This link is not valid"');
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGB.'+key);await d.waitForTimeout(400);
let t=await d.textContent('#main');expect(/Will you attend\?/.test(t)&&/Bilal Testcase/.test(t)&&t.includes(W.title),'the link opens a page with their name and the workshop');
expect(/Please answer by/.test(await d.textContent('#wsc-by')),'the page says when the link ends');
await d.fill('#wsc-note','Clinical duty that day');await d.click('[data-wscv="no"]');await d.waitForTimeout(400);
expect(/Thank you/.test(await d.textContent('#wsc-thanks')),'answer sent: thank you');
let r=await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id);const r=w.regs.find(x=>x.id==='RGB');return{rsvp:r.rsvp,st:r.status,log:w.log[w.log.length-1].what}},W.id);
expect(r.rsvp.v==='no'&&r.rsvp.n==='Clinical duty that day'&&r.st==='Confirmed'&&/cannot attend/.test(r.log),'saved: cannot attend, with the note, in the history; status not changed by the link');
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGA.'+M.keys[0]);await d.waitForTimeout(300);await d.click('[data-wscv="yes"]');await d.waitForTimeout(300);
// back in the app
await d.goto('about:blank');await d.goto(U+'#ws-'+W.id);await d.waitForTimeout(1200);await d.evaluate(()=>{UI.rgTab='Confirmed';render()});await d.waitForTimeout(300);
box=await d.textContent('#wsc-box');expect(/1 will attend/.test(box)&&/0 cannot attend/.test(box)&&/1 asked, no reply/.test(box)&&/1 not asked yet/.test(box),'counts: '+box.replace(/\s+/g,' ').trim().slice(19,130));
r=await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id),g=k=>w.regs.find(x=>x.id===k);return{b:g('RGB').status,bn:g('RGB').note,d:g('RGD').status,up:!!g('RGD').wlUp}},W.id);
expect(r.b==='Cancelled'&&/cannot attend/.test(r.bn)&&r.d==='Confirmed'&&r.up,'"cannot attend" moved to Cancelled by itself; the waiting list moved up: '+JSON.stringify(r));
t=await d.textContent('main');expect(/Asma Madeup\s*Will attend/.test(t)&&/Dawood Later\s*Moved up from the waiting list/.test(t)&&/1 seat given up/.test(box)&&/1\s*moved up from the waiting list and not asked yet/.test(box),'the answer by each name; who moved up');
expect(!(await d.$('[data-act="wsc-cancel"]')),'no button needed to move them');
expect(/Ask 1 to confirm/.test(await d.textContent('[data-act="wsc-ask"]')),'"Ask" now only for the one who moved up (a running link is not sent again)');
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGB.'+key);await d.waitForTimeout(300);expect(/has been cancelled/.test(await d.textContent('#main')),'a cancelled registration cannot answer');
// the link ends after 2 days: no answer means not attending; the first on the waiting list gets the seat
await d.goto('about:blank');await d.goto(U+'#ws-'+W.id);await d.waitForTimeout(1200);
await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id),past=new Date(Date.now()-3600e3).toISOString();
 w.regs.push({id:'RGF',at:'2026-01-02T00:00:00.000Z',a:{name:'Fiza Second',mobile:'03006666666'},paid:false,status:'Waiting list'},{id:'RGE',at:'2026-01-01T00:00:00.000Z',a:{name:'Ehsan First',mobile:'03005555555'},paid:false,status:'Waiting list'});
 ['RGA','RGC'].forEach(k=>{w.regs.find(x=>x.id===k).wscUntil=past});persist()},W.id);
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGC.'+M.keys[2]);await d.waitForTimeout(400);
expect(/This link ended on/.test(await d.textContent('#main'))&&!(await d.$('[data-wscv]')),'an ended link: no answer buttons, says the seat goes to the waiting list');
r=await d.evaluate(async id=>await wscApi('dme_wsc_set',{p_wid:id,p_rid:'RGC',p_key:DB.workshops.find(x=>x.id===id).regs.find(x=>x.id==='RGC').ck,p_v:'yes',p_note:''}),W.id);expect(r.error==='expired','an answer after the end is refused');
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGA.'+M.keys[0]);await d.waitForTimeout(400);
expect(!(await d.$('[data-wscv="yes"]'))&&!!(await d.$('[data-wscv="no"]'))&&/If you can no longer come/.test(await d.textContent('#wsc-by')),'said "will attend": after the end they can still say they cannot come');
await d.goto('about:blank');await d.goto(U+'#ws-'+W.id);await d.waitForTimeout(1200);
r=await d.evaluate(id=>{const w=DB.workshops.find(x=>x.id===id),g=k=>w.regs.find(x=>x.id===k);return{a:g('RGA').status,c:g('RGC').status,auto:!!(g('RGC').rsvp&&g('RGC').rsvp.auto),e:g('RGE').status,f:g('RGF').status,log:w.log.map(x=>x.what).join(' | ')}},W.id);
expect(r.a==='Confirmed'&&r.c==='Cancelled'&&r.auto&&r.e==='Confirmed'&&r.f==='Waiting list'&&/given up/.test(r.log),'no reply in 2 days: Cancelled by itself; the first to register on the waiting list got the seat: '+JSON.stringify({...r,log:undefined}));
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGC.'+M.keys[2]);await d.waitForTimeout(400);expect(/did not receive your confirmation within 2 days/.test(await d.textContent('#main')),'their link then says the seat was given to the waiting list');
// poster
await d.goto('about:blank');await d.goto(U+'#ws-'+W.id);await d.waitForTimeout(1200);
await d.setViewportSize({width:600,height:900});const png=OUT+'poster-test.png';await d.screenshot({path:png});await d.setViewportSize({width:1280,height:900});
expect(!!(await d.$('[data-wspfile]')),'workshop page: "Add the poster"');
await d.setInputFiles('[data-wspfile]',png);await d.waitForTimeout(1500);
const P=await d.evaluate(id=>{const s=(DB.wsPosterLocal||{})[id]||'';return{jpg:s.startsWith('data:image/jpeg;base64,'),len:s.length}},W.id);
expect(P.jpg&&!!(await d.$('#wsp-fig img')),'poster saved (as a smaller JPEG picture) and shown on the workshop page');
await d.click('#wsp-fig [data-act="wsp-view"]');await d.waitForTimeout(400);expect(!!(await d.$('.sheet img'))&&!!(await d.$('.sheet a[download]')),'see full size and download');
await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(300);
await d.evaluate(v=>wscPublicPage(v),W.id+'.RGA.'+M.keys[0]);await d.waitForTimeout(500);expect(!!(await d.$('#main img.wsp-pub')),'the poster on the confirm-attendance page');
await d.goto('about:blank');await d.goto(U+'#ws-'+W.id);await d.waitForTimeout(1200);await d.click('[data-act="wsp-del"]');await d.waitForTimeout(100);await d.click('[data-act="wsp-del"]');await d.waitForTimeout(500);
expect(!(await d.$('#wsp-fig'))&&!(await d.evaluate(id=>(DB.wsPosterLocal||{})[id],W.id)),'poster removed (tap twice)');
await b.close()})();
