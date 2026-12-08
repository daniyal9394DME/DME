const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Training extension policy (p93): internal exams from June 2026, specialty paper only. 2 failed in a row → three
   months, 3 → six months, 4 → termination; a pass resets; an absence is counted or not as the office decides.
   Made-up exams and marks. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,200)));await d.goto(U);await d.waitForTimeout(1200);
/* five exams: Dec 2025 (before the policy), Jun 2026, Dec 2026, Jun 2027, Dec 2027 (all with one specialty's PGTs).
   A: fail(2025) pass fail fail fail fail → 4 in a row (2025 not counted) → termination
   B: fail fail pass fail → 1 → at risk, and three months earlier
   C: fail fail fail → 3 → six months (only 3 exams as candidate: left out of the last)
   D: fail absent(decide) fail → 2 counted until decided; "count as failed" → 3
   E: pass pass pass pass → clear */
const S=await d.evaluate(()=>{const by={};DB.pgts.filter(p=>p.reg==='Verified').forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});const sp=Object.keys(by).sort((a,b)=>by[b].length-by[a].length)[0];
 const P=by[sp].slice(0,5),[A,B,C,D,E]=P;DB.exams=[];
 const mk=(id,month,marks,absent,cands)=>{const x={id,title:'Internal assessment',session:month,month,date:month+'-15',specs:[sp],cands:cands||P.map(p=>p.id),added:[],marks,absent:absent||{},passMark:50};DB.exams.push(x);return x};
 const F=30,Pp=70;
 mk('X0','2025-12',{[A.id]:F,[B.id]:Pp,[C.id]:Pp,[D.id]:Pp,[E.id]:Pp});
 mk('X1','2026-06',{[A.id]:Pp,[B.id]:F,[C.id]:F,[D.id]:F,[E.id]:Pp});
 mk('X2','2026-12',{[A.id]:F,[B.id]:F,[C.id]:F,[E.id]:Pp},{[D.id]:true});
 mk('X3','2027-06',{[A.id]:F,[B.id]:Pp,[C.id]:F,[D.id]:F,[E.id]:Pp});
 mk('X4','2027-12',{[A.id]:F,[B.id]:F,[E.id]:Pp,[A.id]:F,[D.id]:Pp},{},[A.id,B.id,D.id,E.id]);
 DB.settings.expol={};persist();
 const pass=DB.exams.map(x=>P.map(p=>exPass(x,p,30)?1:0).join('')+'/'+P.map(p=>exPass(x,p,70)?1:0).join(''));
 return{sp,ids:P.map(p=>p.id),names:P.map(p=>p.name),pass}});
console.log('  pass checks (30/70):',S.pass.join(' '));
const st=()=>d.evaluate(ids=>{const A=expAll();return ids.map(id=>{const o=A.find(z=>z.p.id===id);return o?o.s+':'+o.pend.length+':'+o.peaks.length:'-'})},S.ids);
let s=await st();console.log('  streaks',s.join(' '));
// A: X1 pass, X2..X4 fail = 3? X1 pass then X2,X3,X4 fail → 3. Adjust expectations below.
expect(s[0]==='3:0:0','A: 3 failed in a row from June 2026 (the 2025 failure not counted): '+s[0]);
expect(s[1]==='1:0:1','B: failed the last one (at risk) and three months earlier: '+s[1]);
expect(s[2]==='3:0:0','C: 3 in a row (not a candidate in the last one): '+s[2]);
expect(s[3]==='0:1:1'||s[3].startsWith('0:1'),'D: pass in the last resets, absence to decide listed: '+s[3]);
expect(s[4]==='0:0:0','E: clear: '+s[4]);
await d.evaluate(()=>{location.hash='#expol'});await d.waitForTimeout(700);
const t=await d.textContent('#main');
expect(/Training extension policy/.test(t)&&/Six months' extension/.test(t)&&/Absences to decide · 1/.test(t),'page: levels and absences to decide');
expect(!!(await d.$('nav a[href="#expol"], [href="#expol"]')),'menu has the Extension policy');
const rows=await d.$$eval('#exp-tbl tbody tr[data-exp]',r=>r.map(x=>x.dataset.exp));expect(rows.length===4&&!rows.includes(S.ids[4]),'"Needs attention": 4 PGTs, not the clear one ('+rows.length+')');
// decide D's absence: counted as failed. Then D: fail, fail, fail, pass → 0 but three→ six months earlier
await d.click('#exp-dec [data-act="exp-abs"][data-v="fail"]');await d.waitForTimeout(400);
s=await st();expect(s[3]==='0:0:1','D after "count as failed": earlier six months, now clear: '+s[3]);
const pk=await d.evaluate(id=>expAll().find(o=>o.p.id===id).peaks.map(k=>k.n).join(),S.ids[3]);expect(pk==='3','D: earlier run was 3 ('+pk+')');
expect(!(await d.$('#exp-dec')),'no absences left to decide');
// "do not count" instead: D fail, (skip), fail, pass → earlier 2
await d.evaluate(()=>{DB.settings.expol.abs={};});await d.evaluate(()=>render());await d.waitForTimeout(300);
await d.click('#exp-dec [data-act="exp-abs"][data-v="skip"]');await d.waitForTimeout(300);
const pk2=await d.evaluate(id=>expAll().find(o=>o.p.id===id).peaks.map(k=>k.n).join(),S.ids[3]);expect(pk2==='2','D with "do not count": earlier run of 2 ('+pk2+')');
// filter chip and specialty
await d.click('[data-expf="3"]');await d.waitForTimeout(300);
const r3=await d.$$eval('#exp-tbl tbody tr[data-exp]',r=>r.map(x=>x.dataset.exp));expect(r3.length===2&&r3.includes(S.ids[0])&&r3.includes(S.ids[2]),'"Six months" filter: A and C');
await d.click('[data-expf="all"]');await d.waitForTimeout(300);
// leave out an exam: X3 out → A: X1 pass, X2 fail, X4 fail → 2
await d.evaluate(()=>{document.getElementById('exp-set').open=true});
await d.uncheck('[data-expx="X3"]');await d.waitForTimeout(300);
s=await st();expect(s[0]==='2:0:0','leaving out an exam: A now 2 in a row ('+s[0]+')');
await d.check('[data-expx="X3"]');await d.waitForTimeout(300);
// record decision
await d.click(`tr[data-exp="${S.ids[0]}"] [data-act="exp-rec"]`);await d.waitForTimeout(300);
await d.fill('#sheet [name="note"], .sheet [name="note"]','Office order 12');await d.click('#sheet .btn.primary, .sheet .btn.primary');await d.waitForTimeout(400);
expect(/Office order 12/.test(await d.textContent(`tr[data-exp="${S.ids[0]}"]`)),'decision recorded on the row');
// Excel
const X=await d.evaluate(()=>{const r=EXPORTS.expol();return r.sheets[0].name+'|'+JSON.stringify(r).length});expect(/^PGTs\|/.test(X),'Excel has the PGTs sheet');
// WhatsApp
await d.click('[data-act="exp-wa"]');await d.waitForTimeout(300);
const wa=await d.evaluate(()=>UI.msg.recs?UI.msg.recs.length:(UI.msg.list||[]).length);expect(wa===3,'WhatsApp reminder for the 3 PGTs who failed the last one or more ('+wa+')');
// Examinations page line and profile flag
await d.evaluate(()=>{location.hash='#exams'});await d.waitForTimeout(500);
expect(/Training extension policy: .*liable/.test(await d.textContent('#exp-line')),'Examinations page shows the policy line');
await d.evaluate(id=>{location.hash='#pgt-'+id},S.ids[0]);await d.waitForTimeout(500);
expect(/3 internal assessments failed in a row/.test(await d.textContent('#pgt-expol')),'PGT profile flag');
await d.setViewportSize({width:390,height:800});await d.evaluate(()=>{location.hash='#expol'});await d.waitForTimeout(500);
const w=await d.evaluate(()=>document.documentElement.scrollWidth);expect(w<=392,'phone: page not wider than the screen ('+w+')');
await b.close()})();
