const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Attendance by the morning check-in (p105): present if the first punch is by the duty start + grace, late after that,
   absent with no punch on a duty day; leave apart. The report lists absent and late PGTs in their own tables, PGTs on
   time every day in one line, PGTs on leave apart. The weekly review (v3) asks the focal person about absent days only.
   The "machine number but no punch yet" box is gone. Made-up punches only. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
expect(await d.evaluate(()=>mcOn()),'morning check-in is on by default');
/* last week Monday to Saturday; four PGTs of one department:
   A: Mon 08:05 on time, Tue 08:25 late, Wed no punch (absent), Thu 07:50 + 14:00, Fri 08:10 (exactly in by), Sat 09:00 late
   B: 08:00 every day (on time every day)   C: Mon 11:00 + 21:00 late, Thu no punch (absent), other days 07:58
   E: casual leave Tue to Thu, 08:00 on the other days   F: has a machine number, never punched */
const S=await d.evaluate(()=>{const mon=brevMon(iso(TODAY)),from=bioAdd(mon,-7),days=[0,1,2,3,4,5].map(i=>bioAdd(from,i));
 const ok=p=>days.every(D=>!bioWhy(p,D));const by={};surPop().filter(ok).forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});
 const spec=Object.keys(by).find(s=>by[s].length>=5),[a,bb,c,e,f]=by[spec];DB.pgts.forEach(p=>{p.bioNo=''});
 a.bioNo='951';bb.bioNo='952';c.bioNo='953';e.bioNo='954';f.bioNo='955';DB.bioex=[];DB.bioduty=[];DB.biorev=[];
 DB.leaves=DB.leaves.filter(l=>![a,bb,c,e,f].some(p=>p.id===l.pid));DB.leaves.push({id:uid('L'),pid:e.id,type:'Casual',start:days[1],end:days[3],by:ME});
 DB.settings.bio={...(DB.settings.bio||{}),off:[0],mc:{start:'08:00',grace:10}};DB.settings.bioHol=[];
 const P=(u,D,t)=>DB.bioLocal.push({u,t:D+' '+t+':00'});DB.bioLocal=[];
 P('951',days[0],'08:05');P('951',days[1],'08:25');P('951',days[3],'07:50');P('951',days[3],'14:00');P('951',days[4],'08:10');P('951',days[5],'09:00');
 days.forEach(D=>P('952',D,'08:00'));
 days.forEach((D,i)=>{if(i===0){P('953',D,'11:00');P('953',D,'21:00')}else if(i!==3)P('953',D,'07:58')});
 [0,4,5].forEach(i=>P('954',days[i],'08:00'));
 BIO.key='';persist();recompute();const o=p=>({id:p.id,name:p.name});return{spec,from,days,a:o(a),b:o(bb),c:o(c),e:o(e),f:o(f)}});
const day=(pid,D)=>d.evaluate(([p,D])=>{BIO.key='';return new Promise(res=>{bioLoad(D,D,true).then(()=>{const r=bioDay(D).rows.find(x=>x.p.id===p);res({st:r.st,first:bioHM(r.first),why:r.why||'',notes:r.notes.join('; '),late:r.mcLate||0})})})},[pid,D]);
let x=await day(S.a.id,S.days[0]);expect(x.st==='Present'&&x.first==='08:05','08:05 (in by 08:10): present');
x=await day(S.a.id,S.days[1]);expect(x.st==='Late'&&x.late===25&&/25 min after 08:00/.test(x.notes),'08:25: late, 25 min after 08:00 ('+x.notes+')');
x=await day(S.a.id,S.days[2]);expect(x.st==='Absent','no punch on a duty day: absent');
x=await day(S.a.id,S.days[3]);expect(x.st==='Present'&&!/out|left/.test(x.notes),'07:50 in, 14:00 out: present; the out time is not judged');
x=await day(S.a.id,S.days[4]);expect(x.st==='Present','08:10 exactly: present');
x=await day(S.c.id,S.days[0]);expect(x.st==='Late'&&x.late===180,'11:00: late by 180 min');
x=await day(S.e.id,S.days[2]);expect(x.st==='Not on duty'&&/leave/i.test(x.why),'on leave: not absent ('+x.why+')');
// a department's own time
await d.evaluate(s=>{DB.settings.bio.mc.dept={[s]:{g:30}};persist()},S.spec);
x=await day(S.a.id,S.days[1]);expect(x.st==='Present','department grace 30 min: 08:25 is on time');
await d.evaluate(()=>{delete DB.settings.bio.mc.dept;persist()});
x=await day(S.a.id,S.days[1]);expect(x.st==='Late','back to the usual grace: late again');
// the page
await d.evaluate(D=>{UI.bioView='day';UI.bioD=D;UI.bioSp='';UI.bioWh='';location.hash='#bio';render()},S.days[1]);await d.waitForTimeout(800);
expect(/on time if in by/.test(await d.textContent('#mc-note'))&&/08:10/.test(await d.textContent('#mc-note')),'the page says the rule: on time if in by 08:10');
expect(!/machine number but no punch yet/.test(await d.textContent('main')),'no blue "machine number but no punch yet" box (PGT F has a number and no punch)');
// settings on the Duty hours tab
await d.evaluate(()=>{UI.bioView='duty';render()});await d.waitForTimeout(400);
expect(await d.isVisible('#mc-set')&&await d.isChecked('#mc-set [data-mc="on"]'),'Duty hours tab: Morning check-in settings first, switched on');
expect(await d.evaluate(()=>{const o=document.getElementById('mc-old');return!!o&&!o.open}),'old duty hours folded away while it is on');
await d.fill('#mc-set [data-mc="grace"]','20');await d.dispatchEvent('#mc-set [data-mc="grace"]','change');await d.waitForTimeout(300);
expect(await d.evaluate(()=>DB.settings.bio.mc.grace===20&&mcBy('x')==='08:20'),'grace saved: in by 08:20');
await d.fill('#mc-set [data-mc="grace"]','10');await d.dispatchEvent('#mc-set [data-mc="grace"]','change');await d.waitForTimeout(300);
// the report
await d.evaluate(S=>{UI.bioView='range';UI.rgF=S.days[0];UI.rgT=S.days[5];UI.bioSp=S.spec;render()},S);await d.waitForTimeout(1200);
expect(await d.isVisible('#mc-report')&&await d.isVisible('#mc-sum'),'report: summary by department');
const sec=`.mc-sec[data-mcsec="${S.spec}"]`,txt=async q=>(await d.$(q))?await d.textContent(q):'';
const abs=await txt(sec+' .mc-abs'),late=await txt(sec+' .mc-late'),okl=await txt(sec+' .mc-ok'),lv=await txt(sec+' .mc-lv');
expect(abs.includes(S.a.name)&&abs.includes(S.c.name)&&!abs.includes(S.b.name)&&!abs.includes(S.e.name),'absent PGTs in their own table');
expect(late.includes(S.a.name)&&late.includes(S.c.name)&&!late.includes(S.b.name),'late PGTs in their own table');
expect(okl.includes(S.b.name)&&!okl.includes(S.a.name)&&!okl.includes(S.c.name)&&(await d.$$(sec+' .mc-ok a')).length>=1,'on time every day: names in one line');
expect(lv.includes(S.e.name)&&/Casual leave/.test(lv),'PGTs on leave listed apart, with the leave');
const sum=await d.evaluate(s=>{const g=mcGroups(UI.rgF,UI.rgT).find(g=>g.s===s);return g&&g.sum},S.spec);
expect(sum&&sum.abs>=3&&sum.late>=3&&sum.lv>=1,'summary counts absent, late and leave: '+JSON.stringify(sum));
const xs=await d.evaluate(()=>{const x=EXPORTS.bio();return x.sheets.map(s=>s.name||s[0]||'').join('|')+'#'+x.file});
expect(/Summary/.test(xs)&&/Absent/.test(xs)&&/Late/.test(xs)&&/On leave/.test(xs),'Excel: Summary, Absent, Late, On leave sheets ('+xs+')');
await d.screenshot({path:OUT+'morning-report.png',fullPage:true});
// phone width
await d.setViewportSize({width:390,height:800});await d.waitForTimeout(400);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=392),'report fits a phone screen');
await d.setViewportSize({width:1366,height:900});
// weekly review: absences only
await d.evaluate(S=>{UI.bioView='week';UI.brW=S.from;UI.bioSp='';render()},S);await d.waitForTimeout(800);
await d.click('[data-act="brev-make"][data-spec="'+S.spec+'"]');await d.waitForTimeout(600);
const id=await d.evaluate(()=>DB.biorev[0]&&DB.biorev[0].id);
const K=(p,i)=>p.id+'|'+S.days[i];
const RV=await d.evaluate(i=>{const r=brevGet(i);return{v:r.v,need:r.rows.flatMap(o=>o.days.filter(brevNeeds).map(x=>o.pid+'|'+x.d)),lv:r.rows.some(o=>o.days.some(x=>x.lv))}},id);
expect(RV.v===3,'new review is a review of absences (v3)');
expect(RV.need.includes(K(S.a,2))&&RV.need.includes(K(S.c,3))&&!RV.need.includes(K(S.a,1))&&!RV.need.includes(K(S.c,0))&&!RV.need.some(k=>k.startsWith(S.e.id)),'only days with no punch are to review; late days are not ('+RV.need.length+')');
expect(RV.lv,'the leave days are kept on the review');
await d.evaluate(i=>{location.hash='#brevpre-'+i},id);await d.waitForTimeout(700);
await d.setViewportSize({width:390,height:800});await d.waitForTimeout(300);await d.screenshot({path:OUT+'morning-review-form.png',fullPage:true});await d.setViewportSize({width:1366,height:900});
const ft=await d.textContent('#brevform');
expect(ft.includes(S.a.name)&&ft.includes(S.c.name)&&!/Shift|What duty/.test(ft),'focal person: the absent PGTs, no shift or duty questions');
expect(await d.$$eval('#brevform select[name^="w|"]',s=>s.length)===RV.need.length,'one question per absent day');
expect(!(await d.$('#brevform select[name="w|'+K(S.a,1)+'"]')),'late day not asked');
expect((await txt('#brevform #brev-lv')).includes(S.e.name),'PGTs on leave listed apart on the form');
expect((await txt('#brevform #brev-ok')).includes(S.b.name),'PGTs who punched in every day named in one line');
await d.click('[data-act="brp-go"]');await d.waitForTimeout(150);expect(/Choose what happened/.test(await d.textContent('#breverr')),'every absent day must be answered');
await d.selectOption('#brevform select[name="w|'+K(S.a,2)+'"]','Official duty elsewhere');
await d.selectOption('#brevform select[name="w|'+K(S.c,3)+'"]','Absent');
await d.fill('#brevform [name="n|'+K(S.a,2)+'"]','Made-up workshop');
// F never punched: "same answer for all days"
await d.selectOption('#brevform select[data-brall="'+S.f.id+'"]','Absent');await d.waitForTimeout(100);
expect(await d.evaluate(()=>[...document.querySelectorAll('#brevform select[name^="w|"]')].every(s=>s.value)),'"same answer for all days" fills the rest');
await d.fill('#brevform [name="by"]','Dr. Focal Madeup');await d.click('[data-act="brp-go"]');await d.waitForTimeout(500);
expect(await d.isVisible('#brev-thanks'),'sent');
// staff accept
await d.evaluate(i=>{location.hash='#brev-'+i},id);await d.waitForTimeout(600);
expect(await d.isVisible('#brev-v3')&&!(await d.$$eval('#brev-tbl th',t=>t.map(x=>x.textContent))).includes('Shift'),'office page: days with no punch only, no Shift column');
expect((await txt('main #brev-lv')).includes(S.e.name),'office page: PGTs on leave apart');
await d.click('[data-act="brev-apply"]');await d.waitForTimeout(400);
const ap=await d.evaluate(([i,a,c])=>{const r=brevGet(i);return{n:r.applied&&r.applied.n,abs:r.applied&&r.applied.abs,ex:DB.bioex.filter(e=>e.pid===a&&e.rev===i).map(e=>e.why),ab:!!bdRec(c,'')||DB.bioduty.some(x=>x.pid===c&&x.k==='ab')}},[id,S.a.id,S.c.id]);
expect(ap.n===1&&ap.abs===7&&/Official duty elsewhere/.test(ap.ex[0]||'')&&ap.ab,'accepted: one day excused, one absence confirmed '+JSON.stringify(ap));
x=await day(S.a.id,S.days[2]);expect(x.st==='Excused','the excused day now shows Excused');
x=await day(S.c.id,S.days[3]);expect(x.st==='Absent'&&/confirmed absent/.test(x.notes),'the confirmed absence says so');
await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(500);
await d.evaluate(S=>{UI.bioView='range';UI.rgF=S.days[0];UI.rgT=S.days[5];UI.bioSp=S.spec;render()},S);await d.waitForTimeout(900);
expect(/confirmed/.test(await txt(sec+' .mc-abs'))&&(await txt(sec+' .mc-exc')).includes(S.a.name),'report: confirmed absence marked; excused day listed');
// switched off: the earlier duty-hours report comes back
await d.evaluate(()=>{UI.bioView='duty';render()});await d.waitForTimeout(300);
await d.click('#mc-set [data-mc="on"]');await d.waitForTimeout(400);
expect(await d.evaluate(()=>!mcOn()),'can be switched off');
await d.evaluate(()=>{UI.bioView='range';render()});await d.waitForTimeout(700);
expect(!(await d.$('#mc-report'))&&!(await d.$('#mc-note')),'off: the earlier report, no rule line');
await d.evaluate(()=>{DB.settings.bio.mc.off=false;persist();render()});
await b.close()})();
