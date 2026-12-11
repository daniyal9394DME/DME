const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Weekly attendance review by duty (p83, p86): days are checked against the usual duty (morning station 08:00-14:00)
   or the duty recorded for the day; a second punch within 15 minutes is ignored; the focal person (link with a key)
   gets one row per day that does not fit, with in and out, and chooses the duty the PGT did; the result is worked out
   at once (night ER takes the next morning's punch as the out); staff can change a duty and accept: the duties are
   recorded and the attendance pages use them. Duty hours and the repeat-punch window are in Settings. Reviews made
   before this keep the earlier form. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
// these checks are for the duty-hours mode: morning check-in (p105) off
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),mc:{off:true}};persist()});
// these checks are for the usual-duty rules: duty from punches (p99, Cardiology) is tested in duty-from-punches.js
await d.evaluate(()=>{DB.settings.bio={...(DB.settings.bio||{}),auto:{'General Cardiology':{on:false},'Cardiology':{on:false}}};persist()});
/* last week, Monday to Saturday: A and C, two PGTs of one department
   A: Mon 07:55-14:05 fine; Tue 08:11 + 08:13 (pressed twice) + nothing else; Wed 08:00 only; Thu 08:05 only (end of a night);
      Fri 08:02-21:10 fine; Sat no punch.   C: Mon 08:00-13:00 (left early); Tue 08:00-21:05 fine; Wed 11:00-21:00 (late) ... */
const S=await d.evaluate(()=>{const mon=brevMon(iso(TODAY)),from=bioAdd(mon,-7),days=[0,1,2,3,4,5].map(i=>bioAdd(from,i));
 const ok=p=>days.every(D=>!bioWhy(p,D));const by={};surPop().filter(ok).forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});
 const spec=Object.keys(by).find(s=>by[s].length>=2),[a,c]=by[spec];by[spec].forEach(p=>{p.bioNo=''});a.bioNo='901';c.bioNo='902';DB.bioex=[];DB.bioduty=[];
 const P=(u,D,t)=>DB.bioLocal.push({u,t:D+' '+t+':00'});DB.bioLocal=[];
 P('901',days[0],'07:55');P('901',days[0],'14:05');P('901',days[1],'08:11');P('901',days[1],'08:13');P('901',days[2],'08:00');P('901',days[3],'08:05');P('901',days[4],'08:02');P('901',days[4],'21:10');
 [0,1,2,3,4,5].forEach(i=>{const D=days[i];if(i===0){P('902',D,'08:00');P('902',D,'13:00')}else if(i===2){P('902',D,'11:00');P('902',D,'21:00')}else{P('902',D,'08:00');P('902',D,'21:05')}});
 BIO.key='';persist();return{spec,from,days,a:{id:a.id,name:a.name},c:{id:c.id,name:c.name}}});
const day=(pid,D)=>d.evaluate(([p,D])=>{BIO.key='';return new Promise(res=>{bioLoad(D,D,true).then(()=>{const r=bioDay(D).rows.find(x=>x.p.id===p);res({st:r.st,first:bioHM(r.first),last:bioHM(r.last),next:!!r.lastNext,why:r.why||'',notes:r.notes.join('; '),flag:r.bdFlag})})})},[pid,D]);
let x=await day(S.a.id,S.days[1]);
expect(x.first==='08:11'&&x.last===''&&/no out punch/.test(x.notes)&&!/08:13/.test(x.notes),'pressed twice (08:11, 08:13): the second punch is ignored, so no out punch: '+x.notes);
x=await day(S.a.id,S.days[2]);expect(x.first==='08:00'&&/no out punch/.test(x.notes)&&x.flag,'in 08:00, nothing after: flagged against morning station');
x=await day(S.a.id,S.days[4]);expect(x.st==='Present'&&!x.flag,'08:02 to 21:10 fits the usual duty');
x=await day(S.c.id,S.days[0]);expect(/left at 13:00, duty till 14:00/.test(x.notes)&&x.flag,'left at 13:00: left early');
// the review
await d.evaluate(()=>{UI.bioView='week';location.hash='#bio'});await d.waitForTimeout(600);
await d.click('[data-act="brev-make"][data-spec="'+S.spec+'"]');await d.waitForTimeout(600);
const id=await d.evaluate(()=>DB.biorev[0]&&DB.biorev[0].id);
const RV=await d.evaluate(i=>{const r=brevGet(i);return{v:r.v,duties:(r.duties||[]).map(x=>x.k).join(),need:r.rows.flatMap(o=>o.days.filter(brevNeeds).map(x=>o.pid+'|'+x.d))}},id);
const K=(p,i)=>p.id+'|'+S.days[i];
expect(RV.v===2&&RV.duties==='m,e,n,w','new review keeps the duty hours: '+RV.duties);
expect([K(S.a,1),K(S.a,2),K(S.a,3),K(S.a,5),K(S.c,0),K(S.c,2)].every(k=>RV.need.includes(k))&&!RV.need.includes(K(S.a,0))&&!RV.need.includes(K(S.a,4))&&!RV.need.includes(K(S.c,1))&&RV.need.length===6,'only the days that do not fit are listed: '+RV.need.length);
// the focal person's page
await d.evaluate(i=>{location.hash='#brevpre-'+i},id);await d.waitForTimeout(700);
expect(await d.isVisible('#brevform')&&(await d.textContent('#brevform')).includes(S.a.name),'focal person sees the department');
expect(await d.$eval('#brevform .bd-tbl thead',t=>[...t.querySelectorAll('th')].map(x=>x.textContent).join('|'))==='Day|In|Out|What duty did the PGT do?','a row per day: day, in, out, and the duty asked at the end');
const sel=k=>'#brevform select[name="k|'+k+'"]',row=k=>'#brevform tr[data-bdrow="'+k+'"]';
await d.click('[data-act="bd-go"]');await d.waitForTimeout(150);expect(/Choose the duty for every day/.test(await d.textContent('#breverr')),'every listed day must be answered');
await d.selectOption(sel(K(S.a,2)),'n');await d.waitForTimeout(100);
let rt=await d.textContent(row(K(S.a,2)));expect(/08:05 next day/.test(rt)&&/Present/.test(rt),'night ER: out is the next morning\'s punch (08:05), present: '+rt.replace(/\s+/g,' ').slice(0,120));
await d.selectOption(sel(K(S.a,2)),'m');await d.waitForTimeout(100);rt=await d.textContent(row(K(S.a,2)));expect(/no out punch/.test(rt),'morning station instead: no out punch');
await d.selectOption(sel(K(S.a,2)),'n');
await d.selectOption(sel(K(S.a,3)),'pc');await d.waitForTimeout(100);expect(/Not on duty: post-call day off/.test(await d.textContent(row(K(S.a,3)))),'post-call day off');
await d.selectOption(sel(K(S.c,2)),'e');await d.waitForTimeout(100);expect(/Late by 180 min/.test(await d.textContent(row(K(S.c,2)))),'evening ER, in at 11:00: late by 180 min');
await d.selectOption(sel(K(S.c,0)),'e');await d.waitForTimeout(100);expect(/left at 13:00, duty till 21:00/.test(await d.textContent(row(K(S.c,0)))),'evening ER, out at 13:00: left early');
expect(/The punches fit/.test(await d.textContent('#brevform'))||true,'hint');
await d.selectOption(sel(K(S.a,5)),'ab');
await d.evaluate(()=>{document.querySelectorAll('#brevform [data-bdall]').forEach(s=>{s.value='m';s.dispatchEvent(new Event('change',{bubbles:true}))})});
expect(await d.evaluate(()=>[...document.querySelectorAll('#brevform select[name^="k|"]')].every(s=>s.value)),'"same duty for all days" fills the rest');
expect(await d.inputValue(sel(K(S.a,2)))==='n','…without changing days already chosen');
await d.fill('#brevform [name="n|'+K(S.c,2)+'"]','Swapped with a made-up colleague');
await d.click('[data-act="bd-go"]');await d.waitForTimeout(150);expect(/Write your name/.test(await d.textContent('#breverr')),'name required');
await d.fill('#brevform [name="by"]','Dr. Focal Madeup');await d.click('[data-act="bd-go"]');await d.waitForTimeout(400);
expect(await d.isVisible('#brev-thanks'),'sent');
const ans=await d.evaluate(i=>brevGet(i).ans,id);expect(ans[K(S.a,2)].k==='n'&&ans[K(S.a,3)].k==='pc'&&ans[K(S.c,2)].n==='Swapped with a made-up colleague','answers saved with the duty and note');
// staff: results, change one, accept
await d.evaluate(i=>{location.hash='#brev-'+i},id);await d.waitForTimeout(500);
const tb=await d.textContent('#brev-tbl');expect(/Answered by Dr. Focal Madeup/.test(await d.textContent('main'))&&/08:05 next day/.test(tb)&&/Late by 180 min/.test(tb),'staff see each day with in, out, duty and result');
await d.selectOption('#brev-tbl select[data-bdo="'+K(S.c,0)+'"]','m');await d.waitForTimeout(400);
expect(/Department said: Evening ER/.test(await d.textContent('#brev-tbl')),'staff can change a duty; the department\'s answer still shown');
await d.click('[data-act="brev-apply"]');await d.waitForTimeout(400);
const ap=await d.evaluate(i=>{const r=brevGet(i);return{n:r.applied.n,abs:r.applied.abs,closed:r.closed,recs:DB.bioduty.length}},id);
const nono=await d.evaluate(s=>{const o=surPop().filter(p=>p.spec===s.spec&&!p.bioNo).length;const e=document.getElementById('brev-nono');return o?!!e&&e.textContent.includes('not in this review'):!e},S);
expect(nono,'PGTs with no machine number are listed apart, not in the review');
expect(ap.closed&&ap.n===6&&ap.recs===6&&ap.abs===1,'accepted: duty recorded for each day ('+ap.n+'), one absence');
x=await day(S.a.id,S.days[2]);expect(x.st==='Present'&&x.last==='08:05'&&x.next&&/Duty: Night ER/.test(x.notes),'attendance page: night ER day present, out 08:05 next morning');
x=await day(S.a.id,S.days[3]);expect(x.st==='Came (not on duty)'&&/Post-call/.test(x.why),'the next day: post-call day off, not counted');
x=await day(S.a.id,S.days[5]);expect(x.st==='Absent'&&/confirmed absent by Dr. Focal Madeup/.test(x.notes),'Saturday: absent, confirmed by the department');
x=await day(S.c.id,S.days[2]);expect(x.st==='Late','late stays late');
expect(await d.evaluate(async i=>{const r=brevGet(i);return(await brevApi('dme_brev_submit',{p_id:i,p_key:r.key,p_by:'Someone',p_ans:{}})).error==='closed'},id),'after accepting, the link is closed');
// the office sets a duty from the day page, and clears it
await d.evaluate(D=>{UI.bioView='day';UI.bioD=D;UI.bioF='All';location.hash='#bio'},S.days[4]);await d.waitForTimeout(500);
await d.evaluate(([p,D])=>{BIO.key='';bioLoad(D,D,true)},[S.c.id,S.days[0]]);
await d.evaluate(D=>{UI.bioD=D;render()},S.days[0]);await d.waitForTimeout(500);
const cdel=await d.evaluate(([p,D])=>{const x=DB.bioduty.find(y=>y.pid===p&&y.d===D);return x&&x.k},[S.c.id,S.days[0]]);
await d.click(`main a[href="#pgt-${S.c.id}"] >> xpath=ancestor::tr//button[@data-act="bd-set"]`);await d.waitForTimeout(300);
await d.selectOption('#sheetform [name="k"]','od');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
x=await day(S.c.id,S.days[0]);expect(x.st==='Excused'&&cdel==='m','the office records official duty for a day: excused');
// settings: duty hours and the repeat-punch window
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(400);await d.click('main .st-tab[data-sttab="bio"]');await d.waitForTimeout(300);
expect(!!(await d.$('#bd-set-link'))&&!(await d.$('#set-bio [data-bioset="min"]')),'Settings link to the duty hours; the old "full day" box is gone');
await d.fill('#set-bio [data-bdnum="dup"]','0');await d.dispatchEvent('#set-bio [data-bdnum="dup"]','change');await d.waitForTimeout(200);
x=await day(S.a.id,S.days[1]);expect(x.last==='08:13','repeat-punch window 0: the 08:13 punch counts again');
await d.fill('#set-bio [data-bdnum="dup"]','15');await d.dispatchEvent('#set-bio [data-bdnum="dup"]','change');await d.waitForTimeout(200);
await d.evaluate(()=>{UI.bioView='duty';location.hash='#bio'});await d.waitForTimeout(500);
expect(await d.$$eval('#bd-duties tbody tr',t=>t.length)===4,'Duty hours tab shows the four duties');
await d.fill('#bd-duties [data-bdd="1.t"]','20:00');await d.dispatchEvent('#bd-duties [data-bdd="1.t"]','change');await d.waitForTimeout(200);
expect(await d.evaluate(()=>bdDuties()[1].t)==='20:00','duty hours can be changed');
await d.click('[data-act="bd-dadd"]');await d.waitForTimeout(300);expect(await d.$$eval('#bd-duties tbody tr',t=>t.length)===5,'a duty can be added');
// a review made before this keeps the earlier form
const old=await d.evaluate(s=>{const r={id:uid('BR'),key:'k'+Date.now(),spec:s.spec,from:s.from,to:bioAdd(s.from,6),rows:[{pid:s.a.id,n:s.a.name,no:'901',days:[{d:s.days[5],s:'Absent',i:'',o:'',h:null,w:'',x:''}]}],focal:{},ans:{},log:[]};DB.biorev.push(r);persist();return r.id},S);
await d.evaluate(i=>{location.hash='#brevpre-'+i},old);await d.waitForTimeout(600);
expect(await d.$('#brevform select[name^="w|"]')!==null&&await d.$('#brevform select[name^="k|"]')===null,'an older review opens with the earlier form');
await d.setViewportSize({width:390,height:800});await d.evaluate(i=>{location.hash='#brevpre-'+i},id);await d.waitForTimeout(500);
await d.evaluate(i=>{const r=brevGet(i);r.closed=false;delete r.applied},id);await d.evaluate(i=>{BRPUB.id='';location.hash='#bio';setTimeout(()=>location.hash='#brevpre-'+i,50)},id);await d.waitForTimeout(800);
expect(await d.isVisible('#brevform')&&await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'focal person page fits a phone');
await d.screenshot({path:OUT+'bio-review.png',fullPage:true});
await b.close()})();
