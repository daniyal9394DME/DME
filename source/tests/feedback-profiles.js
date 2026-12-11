const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* p103: feedback on the PGT's and the supervisor's profiles, delete a feedback round or a weekly review
   (Removed records, restore), preview a form without details, duty from punches off unless switched on again.
   Made-up responses only. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));d.on('dialog',x=>x.accept());await d.goto(U);await d.waitForTimeout(1200);
const nav=async h=>{await d.evaluate(h=>{location.hash=h},h);await d.waitForTimeout(450)};

/* ---- 1. duty from punches is off, also for Cardiology and for settings saved before ---- */
// duty from punches is only used with the morning check-in (p105) off
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),mc:{off:true}};persist()});
let s=await d.evaluate(()=>{const A=cdAll();A.Cardiology={on:true,a:"08:00",b:"14:00",c:"21:00",w:120};return{card:cdOn('Cardiology'),gen:cdOn('General Cardiology'),a:cdCfg('Cardiology').a}});
expect(!s.card&&!s.gen&&s.a==='08:00','duty from punches off for Cardiology (also a setting saved earlier); times kept');
await d.evaluate(()=>{location.hash='#bio';UI.bioView='duty';render()});await d.waitForTimeout(600);
expect(!!(await d.$('#cd-off')),'Duty hours says it is off unless switched on');
const sp=await d.evaluate(()=>{const c=document.querySelector('#cd-set [data-cd$="|on"]');const sp=decodeURIComponent(c.dataset.cd.split('|')[0]);c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));return sp});await d.waitForTimeout(300);
s=await d.evaluate(sp=>({on:cdOn(sp),v2:cdAll()[sp].v2}),sp);expect(s.on&&s.v2===1,'switching it on again works');
await d.evaluate(sp=>{const c=document.querySelector(`#cd-set [data-cd="${encodeURIComponent(sp)}|on"]`);c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}))},sp);await d.waitForTimeout(300);
expect(!(await d.evaluate(sp=>cdOn(sp),sp)),'and off again');

/* ---- made-up rounds ---- */
const I=await d.evaluate(()=>{const S=sfSups().filter(o=>o.pgts.length),o=S[0],f=o.f,p=o.pgts[0],p2=o.pgts[1]||S[1].pgts[0];
 const sq=sfDefQ(),ans=v=>{const a={};sq.forEach(q=>{if(q.type==="scale")a[q.k]=v;else if(q.type==="yn")a[q.k]="No";else if(q.opts&&q.opts.length)a[q.k]=q.opts[0]});a.strength="Calm in the emergency room.";return a};
 const a1=ans(4);a1.punct=2;a1.concern="Yes";a1.concern_d="Often late for the morning round.";
 const sr={id:uid("SF"),title:"Supervisors test round",from:iso(TODAY),to:addD(iso(TODAY),14),open:true,q:sq,log:[],
  resp:[{id:f.id+"-"+p.id,fid:f.id,pid:p.id,sup:facName(f),pgt:p.name,spec:p.spec,at:new Date().toISOString(),a:a1},{id:f.id+"-"+p2.id,fid:f.id,pid:p2.id,sup:facName(f),pgt:p2.name,spec:p2.spec,at:new Date().toISOString(),a:ans(5)}]};
 DB.sfb=[...(DB.sfb||[]),sr];
 const tq=tfDefQ(),ta=v=>{const a={};tq.forEach(q=>{if(q.type==="scale")a[q.k]=v;else if(q.opts&&q.opts.length)a[q.k]=q.opts[0]});return a};
 const other=DB.faculty.find(x=>x.id!==f.id);
 const t1=ta(2);t1.sup_c="Rarely on the ward in the evening.";
 const tr={id:uid("TF"),title:"Trainees test round",from:iso(TODAY),to:addD(iso(TODAY),14),open:true,q:tq,done:{},log:[],
  resp:[{sup:facName(f),unit:p.spec,a:t1},{sup:facName(f),unit:p.spec,a:ta(4)},{sup:facName(f),unit:p.spec,a:ta(3)},{sup:facName(other),unit:"Cardiology",a:ta(5)}]};
 DB.tfb=[...(DB.tfb||[]),tr];persist();
 return{fid:f.id,pid:p.id,sr:sr.id,tr:tr.id,nq:sq.length}});

/* ---- 2. the PGT's profile ---- */
await nav('#pgt-'+I.pid);
s=await d.evaluate(()=>{const P=document.getElementById('pgt-sfb');if(!P)return null;const dt=P.querySelector('details.sfp');
 return{open:dt&&dt.open,rows:P.querySelectorAll('.sfp-qa tr:not(.fb-sec)').length,secs:P.querySelectorAll('.sfp-qa tr.fb-sec').length,an:P.querySelectorAll('.sfp-an tbody tr').length,
  concern:/Concern/.test(P.textContent),lo:/Needs work:/.test(P.textContent),fac:!!P.querySelector('summary a[href^="#fac-"]'),detail:/Often late for the morning round/.test(P.textContent)}});
expect(s&&s.open&&s.secs===6&&s.an===6&&s.concern&&s.lo&&s.fac&&s.detail,'PGT profile: feedback open, every section with its questions and answers, analysis by area, concern, link to the supervisor '+JSON.stringify(s));
expect(s&&s.rows>=I.nq-2,'PGT profile: the questions are all listed ('+(s&&s.rows)+' of '+I.nq+')');

/* ---- 3. the supervisor's profile ---- */
await nav('#fac-'+I.fid);
s=await d.evaluate(()=>{const P=document.getElementById('fac-tfb'),G=document.getElementById('fac-sfb');if(!P)return null;const T=P.querySelector('details.tff');
 return{open:T&&T.open,n:/3 responses/.test(T.querySelector('summary').textContent),rows:P.querySelectorAll('.tff-tbl tbody tr:not(.fb-sec)').length,low:P.querySelectorAll('.tff-tbl .d-red').length,
  cm:/Rarely on the ward in the evening/.test(P.textContent),each:P.querySelectorAll('details.tff details details').length,given:G?G.querySelectorAll('tbody tr').length:0,
  dept:/Your department/.test(P.textContent)}});
expect(s&&s.open&&s.n&&s.rows>=10&&s.cm&&s.each===3&&!s.dept,'supervisor profile: PGTs\' feedback with each question, comments and each response (supervisor questions only) '+JSON.stringify(s));
expect(s&&s.given===2,'supervisor profile: the feedback they gave on 2 PGTs');
await nav('#tfr-'+I.tr);
expect(!!(await d.$(`#tf-sup a[href="#fac-${I.fid}"]`)),'round results: the supervisor\'s name opens their profile');
await nav('#sfr-'+I.sr);
expect(!!(await d.$(`#sf-res a[href="#fac-${I.fid}"]`)),'supervisors\' results: the supervisor\'s name opens their profile');

/* ---- 4. preview without details ---- */
await nav('#tfpre-'+I.tr);
s=await d.evaluate(()=>({form:!!document.querySelector('#pvform'),qs:document.querySelectorAll('#pvform .q').length,id:!!document.querySelector('#tfid'),step:!!document.querySelector('#pv-step1')}));
expect(s.form&&s.qs>=40&&!s.id&&s.step,'training feedback preview opens straight on the questions '+JSON.stringify(s));
await d.click('[data-act="pv-check"]');await d.waitForTimeout(200);
expect(/Please answer/.test(await d.textContent('#pverr')),'preview: Send says what is missing');
await d.evaluate(()=>{document.querySelectorAll('#pvform .q').forEach(q=>{const r=q.querySelector('input[type=radio]');if(r){const g=q.querySelectorAll('input[type=radio]');g[g.length-1].click()}})});
await d.evaluate(()=>{document.querySelectorAll('#pvform .q').forEach(q=>{if(q.hidden)return;const r=[...q.querySelectorAll('input[type=radio]')].find(x=>x.value==='No');if(r)r.click()})});
await d.click('[data-act="pv-check"]');await d.waitForTimeout(200);
s=await d.evaluate(()=>({done:!!document.getElementById('pv-done'),err:document.getElementById('pverr').textContent,n:tfGet(location.hash.slice(7)).resp.length}));
expect(s.done&&s.n===4,'preview: filled in, nothing saved '+JSON.stringify(s));
await d.click('[data-act="pv-full"]');await d.waitForTimeout(700);
expect(!!(await d.$('#tfhost [data-act="pv-simple"]'))&&!(await d.$('#pvform')),'"Try it with real details" opens the full preview, with a way back');
await d.click('[data-act="pv-simple"]');await d.waitForTimeout(400);expect(!!(await d.$('#pvform')),'back to the preview without details');
await nav('#sfpre-'+I.sr);
s=await d.evaluate(()=>({form:!!document.querySelector('#pvform'),qs:document.querySelectorAll('#pvform .q').length,id:!!document.querySelector('#sfid')}));
expect(s.form&&s.qs>=20&&!s.id,'supervisors\' preview opens straight on the questions');

/* ---- 5. delete a round, restore ---- */
await nav('#tfr-'+I.tr);
await d.evaluate(()=>document.querySelector('[data-act="fbr-del"]').click());await d.waitForTimeout(300);
expect(/4 responses/.test(await d.textContent('#sheetform')),'delete round: says how many responses go with it');
await d.click('[data-act="save"]');await d.waitForTimeout(500);
s=await d.evaluate(id=>({gone:!tfGet(id),hash:location.hash,bin:(DB.bin||[]).find(b=>b.kind==='tfb'&&b.rec.id===id)?.id}),I.tr);
expect(s.gone&&s.hash==='#tfb'&&s.bin,'training feedback round deleted, in Removed records');
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(500);
expect(/Training feedback/.test(await d.evaluate(()=>document.getElementById('set-bin')?.textContent||'')),'Removed records names the kind');
await d.evaluate(id=>binRestore(id),s.bin);await d.waitForTimeout(300);
expect(await d.evaluate(id=>!!tfGet(id)&&tfGet(id).resp.length===4,I.tr),'restored with its responses');
await nav('#sfr-'+I.sr);
await d.evaluate(()=>document.querySelector('[data-act="fbr-del"]').click());await d.waitForTimeout(300);await d.click('[data-act="save"]');await d.waitForTimeout(500);
expect(await d.evaluate(id=>!sfGet(id)&&UI.tfTab==='sf'&&(DB.bin||[]).some(b=>b.kind==='sfb'),I.sr),'supervisors\' round deleted');

/* ---- 6. weekly reviews: delete one, delete those not answered ---- */
const W=await d.evaluate(()=>{const mon=x=>{const t=P(x);t.setDate(t.getDate()-((t.getDay()+6)%7));return iso(t)};const M=bioAdd(mon(iso(TODAY)),-14),S=brevSpecs();
 DB.biorev=[];const mk=(spec,from,ans)=>{const r={id:uid("BR"),key:"k",spec,from,to:bioAdd(from,6),rows:[],focal:{},ans:ans?{note:"x"}:{},at:new Date().toISOString(),by:ME,log:[]};if(ans){r.ansAt=new Date().toISOString();r.ansBy="Focal"}DB.biorev.push(r);return r.id};
 const ids=[mk(S[0],M,false),mk(S[1]||S[0],M,false),mk(S[0],bioAdd(M,-7),false),mk(S[0],bioAdd(M,7),true)];persist();UI.brW=M;return{ids,M}});
await d.evaluate(()=>{location.hash='#bio';UI.bioView='week';render()});await d.waitForTimeout(800);
s=await d.evaluate(()=>({bulk:document.getElementById('brvx-btn')?.textContent||'',del:document.querySelectorAll('#brev-list [data-act="brvx-del"]').length}));
expect(/Delete 3 reviews not answered/.test(s.bulk)&&s.del>=1,'weekly review list: Delete on each review, and "Delete 3 reviews not answered" '+JSON.stringify(s));
await nav('#brev-'+W.ids[0]);
await d.evaluate(()=>document.querySelector('[data-act="brvx-del"]').click());await d.waitForTimeout(300);await d.click('[data-act="save"]');await d.waitForTimeout(500);
expect(await d.evaluate(id=>!brevGet(id)&&location.hash==='#bio'&&DB.bin.some(b=>b.kind==='brev'&&b.rec.id===id),W.ids[0]),'review page: Delete review');
await d.evaluate(()=>{UI.bioView='week';render()});await d.waitForTimeout(500);
await d.click('#brvx-btn');await d.waitForTimeout(300);
expect((await d.$$('#sheetform .brvx')).length===2,'bulk delete lists the 2 left without an answer');
await d.click('[data-act="save"]');await d.waitForTimeout(500);
s=await d.evaluate(ids=>({left:brevList().map(r=>r.id),ans:ids[3]}),W.ids);
expect(s.left.length===1&&s.left[0]===s.ans,'only the answered review is left');
const bid=await d.evaluate(id=>DB.bin.find(b=>b.kind==='brev'&&b.rec.id===id).id,W.ids[1]);await d.evaluate(id=>binRestore(id),bid);
expect(await d.evaluate(id=>!!brevGet(id),W.ids[1]),'a deleted review can be restored');

/* ---- 7. viewers: no delete ---- */
const viewer=await d.evaluate(()=>(DB.staff.find(s=>s.role==='Viewer')||{}).name),me=await d.evaluate(()=>ME);
if(viewer){await d.selectOption('#whoami',viewer);await d.waitForTimeout(300);await nav('#tfr-'+I.tr);expect(!(await d.$('[data-act="fbr-del"]')),'viewer: no Delete round');
 await d.evaluate(()=>{location.hash='#bio';UI.bioView='week';render()});await d.waitForTimeout(500);expect(!(await d.$('[data-act="brvx-del"]')),'viewer: no Delete review');
 await d.selectOption('#whoami',me);await d.waitForTimeout(300)}

/* ---- 8. phone ---- */
await d.setViewportSize({width:390,height:800});
for(const h of ['#pgt-'+I.pid,'#fac-'+I.fid,'#tfpre-'+I.tr]){await nav(h);const w=await d.evaluate(()=>document.documentElement.scrollWidth);expect(w<=392,h+' fits a phone ('+w+')')}
await b.close()})();
