const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';require('fs').mkdirSync(OUT,{recursive:true});
/* Removing what was entered by mistake (p75): a wrong file taken off its record from any View/Open button (accreditation
   letter in the form and on the card, leave document, rotating trainee's movement order), an exam deleted, a workshop
   registration removed, a task update deleted, an accreditation programme cleared; each one in Settings → Removed
   records and restored from there; viewers see no Remove. Made-up records only. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
const bin=()=>d.evaluate(()=>DB.bin.map(x=>x.kind+'|'+x.label));
const restore=async(kind)=>{await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(400);await d.click('main .st-tab[data-sttab="data"]');await d.waitForTimeout(200);
 const id=await d.evaluate(k=>DB.bin.find(x=>x.kind===k).id,kind);await d.click(`[data-act="bin-restore"][data-id="${id}"]`);await d.click(`[data-act="bin-restore"][data-id="${id}"]`);await d.waitForTimeout(300)};
// made-up records with files
await d.evaluate(()=>{const s=DB.specs.find(x=>x.active&&x.teaching&&x.dur&&x.dur.FCPS);DB.accr=DB.accr||[];DB.accr.push({spec:s.name,prog:'FCPS',body:{st:'Approved',on:'2020-01-01',doc:{path:'accr/test/wrong-letter.pdf',name:'wrong-letter.pdf'}},pmdc:{st:'Applied'}});
 const p=DB.pgts.find(x=>x.reg==='Verified');const ls=new Date(TODAY),le=new Date(TODAY);ls.setDate(ls.getDate()-1);le.setDate(le.getDate()+1);DB.leaves.push({id:'LRM1',pid:p.id,type:'Casual',start:iso(ls),end:iso(le),reason:'Test',doc:{path:'leave/test/wrong.jpg',name:'wrong.jpg'},by:'Test'});
 DB.visitors=DB.visitors||[];const t=new Date(TODAY);t.setDate(t.getDate()-2);DB.visitors.push({id:'VRM1',kind:'rot',name:'Removal Testcase',inst:'Test Hospital',program:'FCPS',spec:'Surgery',unit:'Cardiac Surgery',start:iso(t),end:'2099-01-01',src:'form',checked:false,att:{},docs:{movement:'rotating/test/wrong-order.jpg'}});
 persist();window.__spec=s.name;render()});
// 1. accreditation letter: in the form
const spec=await d.evaluate(()=>window.__spec);
await d.evaluate(()=>{location.hash='#accr'});await d.waitForTimeout(400);
expect(!!(await d.$('main [data-act="file-rm"][data-path="accr/test/wrong-letter.pdf"]')),'accreditation card: Remove next to the letter');
await d.click(`main [data-act="ac-edit"][data-spec="${spec}"][data-prog="FCPS"]`);await d.waitForTimeout(300);
const rm='#overlay [data-act="file-rm"][data-path="accr/test/wrong-letter.pdf"]';
expect(!!(await d.$(rm)),'accreditation form: Remove next to the letter on file');
await d.click(rm);expect(/Tap again/.test(await d.textContent(rm)),'asks to tap again');await d.click(rm);await d.waitForTimeout(300);
expect(await d.evaluate(s=>{const a=acFind(s,'FCPS');return !a.body.doc&&a.body.st==='Approved'},spec),'letter taken off; the rest of the entry kept');
await d.waitForFunction(()=>(DB.bin||[]).some(x=>x.kind==='file'),null,{timeout:5000}).catch(()=>{});
expect((await bin()).some(x=>/^file\|File "wrong-letter.pdf" · Accreditation/.test(x)),'in Removed records');
await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
expect(await d.evaluate(s=>!acFind(s,'FCPS').body.doc,spec),'saving the form does not bring it back');
await restore('file');expect(await d.evaluate(s=>acFind(s,'FCPS').body.doc&&acFind(s,'FCPS').body.doc.name==='wrong-letter.pdf',spec),'restored from Removed records');
// 2. leave document, on the Leave page
await d.evaluate(()=>{location.hash='#leaves'});await d.waitForTimeout(400);
const lr='main [data-act="file-rm"][data-path="leave/test/wrong.jpg"]';expect(!!(await d.$(lr)),'leave page: Remove next to the document');
await d.click(lr);await d.click(lr);await d.waitForTimeout(300);expect(await d.evaluate(()=>!DB.leaves.find(l=>l.id==='LRM1').doc),'leave document removed, leave kept');
// 3. rotating trainee's movement order: removed, so it is asked for again
await d.evaluate(()=>{location.hash='#rot-VRM1'});await d.waitForTimeout(400);
const mr='main [data-act="file-rm"][data-path="rotating/test/wrong-order.jpg"]';await d.click(mr);await d.click(mr);await d.waitForTimeout(400);
expect(await d.evaluate(()=>!DB.visitors.find(v=>v.id==='VRM1').docs.movement)&&/Movement order not received yet/.test(await d.textContent('main')),'wrong movement order removed: the upload button is back');
// 4. exam
const xid=await d.evaluate(()=>{const x=DB.exams.find(e=>!e.practice);return x.id});
await d.evaluate(x=>{location.hash='#exam-'+x},xid);await d.waitForTimeout(400);await d.click('[data-act="ex-delete"]');await d.waitForTimeout(300);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(500);
expect(await d.evaluate(x=>!DB.exams.some(e=>e.id===x),xid)&&await d.evaluate(()=>location.hash)==='#exams','exam deleted, back to Examinations');
await restore('exam');expect(await d.evaluate(x=>DB.exams.some(e=>e.id===x),xid),'exam restored');
// 5. workshop registration
const w=await d.evaluate(()=>{const w=DB.workshops.find(x=>x.stage===3||x.stage===4)||DB.workshops[0];w.stage=3;w.regOpen=true;UI.rgTab='Confirmed';w.regs=[...(w.regs||[]),{id:'RGRM1',at:new Date().toISOString(),a:{name:'Test Duplicate',mobile:'0300-0000000'},status:'Confirmed',paid:false}];regSync(w);persist();return w.id});
await d.evaluate(w=>{location.hash='#ws-'+w},w);await d.waitForTimeout(400);
const tab=await d.$('main [data-wstab="reg"],main [data-wstab="registration"]');if(tab){await tab.click();await d.waitForTimeout(300)}
const sel=await d.$('select[data-rgmove="RGRM1"]');
if(sel){expect(await d.$eval('select[data-rgmove="RGRM1"]',s=>[...s.options].some(o=>o.value==='__rm')),'registration: "Remove (entered by mistake)" in the list');
 await d.selectOption('select[data-rgmove="RGRM1"]','__rm');await d.waitForTimeout(300);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
 expect(await d.evaluate(w=>!DB.workshops.find(x=>x.id===w).regs.some(r=>r.id==='RGRM1'),w),'registration removed');
 await restore('reg');expect(await d.evaluate(w=>DB.workshops.find(x=>x.id===w).regs.some(r=>r.id==='RGRM1'),w),'registration restored')}
else console.log('ERR expected: the registration list on the workshop page');
// 6. task update
const tid=await d.evaluate(()=>{const t=visibleTasks()[0];t.notes=[...(t.notes||[]),{at:new Date().toISOString(),by:ME,text:'Posted by mistake'}];persist();return t.id});
await d.evaluate(t=>{location.hash='#task-'+t},tid);await d.waitForTimeout(400);
const tn='main [data-act="tn-del"]';expect(!!(await d.$(tn)),'task: Delete on my own update');await d.click(tn);await d.click(tn);await d.waitForTimeout(300);
expect(await d.evaluate(t=>!DB.tasks.find(x=>x.id===t).notes.some(n=>n.text==='Posted by mistake'),tid),'update deleted');
await restore('note');expect(await d.evaluate(t=>DB.tasks.find(x=>x.id===t).notes.some(n=>n.text==='Posted by mistake'),tid),'update restored');
// 7. accreditation: clear a programme from the specialty settings
await d.evaluate(()=>{location.hash='#accr'});await d.waitForTimeout(300);await d.click(`main [data-act="ac-edit"][data-spec="${spec}"][data-prog="FCPS"]`);await d.waitForTimeout(300);
const cl='#overlay [data-act="ac-del"]';expect(/Clear all entries/.test(await d.textContent(cl)),'accreditation: clear a programme\'s entries');await d.click(cl);await d.click(cl);await d.waitForTimeout(300);
expect(await d.evaluate(s=>!acFind(s,'FCPS'),spec)&&(await bin()).some(x=>x.startsWith('accr|')),'cleared, with a copy in Removed records');
await restore('accr');expect(await d.evaluate(s=>!!acFind(s,'FCPS'),spec),'accreditation entries restored');
// the bin says what each item is
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(300);await d.click('main .st-tab[data-sttab="data"]');await d.waitForTimeout(200);
expect(await d.evaluate(()=>DB.bin.length===0||/File|Exam|Task update|Accreditation|Workshop registration/.test(document.getElementById('set-bin').textContent)),'Removed records names the kind of item');
// viewers: no Remove
const viewer=await d.evaluate(()=>(DB.staff.find(s=>s.role==='Viewer')||{}).name);
if(viewer){await d.selectOption('#whoami',viewer);await d.waitForTimeout(300);await d.evaluate(()=>{location.hash='#leaves'});await d.waitForTimeout(400);expect(!(await d.$('[data-act="file-rm"]')),'a viewer sees no Remove')}
await b.close()})();
