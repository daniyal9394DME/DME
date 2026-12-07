const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Weekly attendance review (p83): the week view lists departments; "Make the link" copies the week into a review;
   the focal person (link with a key) answers each absent or late day and each PGT's shift; staff accept the answers:
   accepted days become excuses, "Absent" stays absent; focal persons are set once; closed reviews refuse answers. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));d.on('dialog',x=>x.accept());
await d.goto(U);await d.waitForTimeout(1200);
const S=await d.evaluate(()=>{const mon=brevMon(iso(TODAY)),from=bioAdd(mon,-7),days=[0,1,2,3,4,5].map(i=>bioAdd(from,i));
 const ok=p=>days.every(D=>!bioWhy(p,D));const by={};surPop().filter(ok).forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});
 const spec=Object.keys(by).find(s=>by[s].length>=2),[a,c]=by[spec];a.bioNo='901';c.bioNo='902';DB.bioex=[];
 DB.bioLocal=[];days.forEach((D,i)=>{if(i!==1){DB.bioLocal.push({u:'901',t:D+' 07:55:00'},{u:'901',t:D+' 14:05:00'})}
  DB.bioLocal.push({u:'902',t:D+(i===2?' 11:00:00':' 08:00:00')},{u:'902',t:D+' 15:00:00'})});persist();
 return{spec,from,days,a:{id:a.id,name:a.name},c:{id:c.id,name:c.name}}});
await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(400);
await d.click('[data-bioview="week"]');await d.waitForTimeout(600);
expect(/Weekly review/.test(await d.textContent('main'))&&(await d.textContent('#brev-list')).includes(S.spec),'attendance page: Weekly review lists departments');
await d.click('[data-act="brev-focal"]');await d.waitForTimeout(200);
const idx=await d.evaluate(s=>brevSpecs().indexOf(s),S.spec);await d.fill('#sheetform [name="fn'+idx+'"]','Dr. Focal Madeup');await d.fill('#sheetform [name="fm'+idx+'"]','0300-1231231');
await d.click('.sheet [data-act="save"]');await d.waitForTimeout(300);
expect((await d.textContent('#brev-list')).includes('Dr. Focal Madeup'),'focal person set');
await d.click('[data-act="brev-make"][data-spec="'+S.spec+'"]');await d.waitForTimeout(500);
const id=await d.evaluate(()=>DB.biorev[0]&&DB.biorev[0].id);
const RV=await d.evaluate(i=>{const r=brevGet(i);return{key:r.key,rows:r.rows.length,need:r.rows.flatMap(o=>o.days.filter(brevNeeds).map(x=>o.pid+'|'+x.d+'|'+x.s))}},id);
expect(RV.key.length>=20,'review has its own key');
expect(RV.need.includes(S.a.id+'|'+S.days[1]+'|Absent')&&RV.need.includes(S.c.id+'|'+S.days[2]+'|Late'),'absent and late days marked for review: '+RV.need.length);
await d.click('[data-act="brev-send"][data-id="'+id+'"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>location.hash==='#messages'&&UI.msg.recs.length===1&&UI.msg.recs[0].mobile==='0300-1231231'&&/attendance/.test(UI.msg.text)),'WhatsApp to the focal person');
// the focal person's page
await d.evaluate(i=>{location.hash='#brevpre-'+i},id);await d.waitForTimeout(600);
expect(await d.isVisible('#brevform')&&(await d.textContent('#brevform')).includes(S.a.name),'focal person sees the week');
const sel=(n)=>'#brevform select[name="'+n+'"]';
await d.click('[data-act="brp-go"]');await d.waitForTimeout(150);expect(/Choose what happened/.test(await d.textContent('#breverr')),'every marked day must be answered');
await d.evaluate(()=>{document.querySelectorAll('#brevform [data-brall]').forEach(s=>{s.value='Night duty';s.dispatchEvent(new Event('change',{bubbles:true}))})});expect(await d.evaluate(()=>[...document.querySelectorAll('#brevform .brev-pgt')].filter(f=>f.querySelector('[data-brall]')).every(f=>[...f.querySelectorAll('select[name^="w|"]')].every(s=>s.value==='Night duty'))),'same answer for all of a PGT\'s days');await d.evaluate(()=>document.querySelectorAll('#brevform select[name^="w|"]').forEach(s=>{if(!s.value)s.value='Night duty'}));
await d.selectOption(sel('w|'+S.a.id+'|'+S.days[1]),'Absent');await d.selectOption(sel('w|'+S.c.id+'|'+S.days[2]),'Duty swapped or changed');
await d.fill('#brevform [name="n|'+S.c.id+'|'+S.days[2]+'"]','Swapped with a made-up colleague');await d.selectOption(sel('sh|'+S.c.id),'Evening');
await d.click('[data-act="brp-go"]');await d.waitForTimeout(150);expect(/Write your name/.test(await d.textContent('#breverr')),'name required');
await d.fill('#brevform [name="by"]','Dr. Focal Madeup');await d.click('[data-act="brp-go"]');await d.waitForTimeout(300);
expect(await d.isVisible('#brev-thanks'),'sent');
// with a wrong key
expect(await d.evaluate(async i=>(await brevApi('dme_brev_get',{p_id:i,p_key:'wrong'})).error==='not_found',id),'a wrong key is refused');
// staff accept
await d.evaluate(i=>{location.hash='#brev-'+i},id);await d.waitForTimeout(400);
expect(/Answered by Dr. Focal Madeup/.test(await d.textContent('main'))&&/Evening/.test(await d.textContent('#brev-tbl')),'answers and shift shown');
const nOk=await d.$$eval('.brev-ok',x=>x.length);
await d.click('[data-act="brev-apply"]');await d.waitForTimeout(300);
const ap=await d.evaluate(([i,a,c,da,dc])=>{const r=brevGet(i);return{n:r.applied.n,abs:r.applied.abs,closed:r.closed,exA:bioEx().some(e=>e.pid===a&&e.date===da),exC:bioEx().find(e=>e.pid===c&&e.date===dc)}},[id,S.a.id,S.c.id,S.days[1],S.days[2]]);
expect(ap.n===nOk&&ap.abs===1&&ap.closed&&!ap.exA&&ap.exC&&/Duty swapped/.test(ap.exC.why),'accepted days excused ('+ap.n+'); the absence stays absent');
await d.evaluate(D=>{UI.bioView='day';UI.bioD=D;location.hash='#bio'},S.days[2]);await d.waitForTimeout(500);
expect(await d.evaluate(([c,D])=>bioDay(D).rows.find(r=>r.p.id===c).st==='Excused',[S.c.id,S.days[2]]),'the day page shows the late day as excused');
// closed: the link refuses new answers
expect(await d.evaluate(async i=>{const r=brevGet(i);return(await brevApi('dme_brev_submit',{p_id:i,p_key:r.key,p_by:'Someone',p_ans:{}})).error==='closed'},id),'after accepting, the link is closed');
await d.setViewportSize({width:390,height:800});await d.evaluate(i=>{location.hash='#brevpre-'+i},id);await d.waitForTimeout(500);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'focal person page fits a phone');
await b.close()})();
