const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Induction data (p71): tables A (specialty wise) and B (supervisors and attached PGRs) for one level and intake,
   filled from specialties, the PGT register, supervisors and Accreditation; any cell corrected by hand and kept;
   beds kept on the specialty; the Excel file has both tables with merged cells, borders and the corrections. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const XLSX=require(N+'xlsx');const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
// made-up accreditation for one specialty
await d.evaluate(()=>{DB.accr=DB.accr||[];DB.accr.push({spec:'Interventional Cardiology',prog:'FCPS',body:{st:'Approved',on:'2015-08-18'},pmdc:{st:'Approved',on:'2025-11-14'}},{spec:'Paediatric Cardiology',prog:'UHS (MD)',body:{st:'Approved',on:'2016-12-24'},pmdc:{st:'Inspection done',on:'2026-08-20'}})});
await d.click('#nav a[href="#induct"]');await d.waitForTimeout(700);
expect(await d.textContent('main h2')==='Induction data','page opens from the menu');
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways page scroll (the tables scroll in their box)');
const T=await d.evaluate(()=>[...document.querySelectorAll('#ind-A .ind-t div')].map(x=>x.textContent));
expect(T[0]==='RAWALPINDI INSTITUTE OF CARDIOLOGY'&&T[1]==='DATA REGARDING (LEVEL-IV) ( Erstwhile LEVEL IV)'&&/INDUCATION FOR POSTGRADUATE TRAINING, JAN 2027 INTAKE/.test(T[2])&&T[3]==='A) Specialty Wise Details:','headings as on the paper: '+T.join(' | '));
// what the tables should say, worked out separately from the records
const want=await d.evaluate(()=>{const L=DB.specs.filter(s=>s.active&&s.teaching&&s.level==='Level 4');return L.map(s=>{const A=DB.pgts.filter(p=>p.reg==='Verified'&&p.spec===s.name&&CUR.get(p.id).active);
 const F=new Set(DB.faculty.filter(f=>f.active!==false&&(f.cpsp||f.uhs)&&f.spec===s.name).map(f=>f.id));A.forEach(p=>{const f=CUR.get(p.id).sup;if(f)F.add(f.id)});
 const sup=A.filter(p=>CUR.get(p.id).sup);return{name:s.name,sups:F.size,cp:sup.filter(p=>p.program==='FCPS').length,md:sup.filter(p=>p.program!=='FCPS').length}})});
const rowsA=await d.$$eval('#ind-A tr',tr=>tr.slice(3).map(r=>[...r.children].map(c=>c.innerText.trim())));
expect(rowsA.length===want.length,'one row per Level 4 specialty: '+rowsA.length);
expect(rowsA.every((r,i)=>r[11]===(want[i].sups?String(want[i].sups):'–')),'approved supervisors counted per specialty: '+rowsA.map(r=>r[11]).join(',')+' vs '+want.map(w=>w.sups).join(','));
const ic=rowsA.find(r=>/Interventional/.test(r[1]));
expect(ic&&ic[12]==='Approved\n(14-11-2025)'&&ic[14]==='Approved\n(18-08-2015)'&&ic[4]==='Rawalpindi Institute of Cardiology, Rawalpindi','PMDC and CPSP status with dates, as on the paper: '+JSON.stringify(ic&&[ic[12],ic[14]]));
const pc=rowsA.find(r=>/Paediatric Cardiology/.test(r[1]));expect(pc&&pc[13]==='Inspection done\n(20-08-2026)'&&pc[15]==='Approved'&&/CPSP\nUHS/.test(pc[5]),'MD: PMDC inspection, university approved, CPSP and UHS');
// B: trainees attached add up
const sumB=await d.$$eval('#ind-B tr',tr=>{let cp=0,md=0;tr.slice(3).forEach(r=>{const c=[...r.children].map(x=>x.innerText.trim());const off=c.length-4;const n=v=>/^\d+$/.test(v)?+v:0;cp+=n(c[off]);md+=n(c[off+1])});return[cp,md]});
expect(sumB[0]===want.reduce((a,w)=>a+w.cp,0)&&sumB[1]===want.reduce((a,w)=>a+w.md,0),'B: CPSP and MD/MS trainees attached add up: '+sumB.join('/'));
expect(await d.$$eval('#ind-B tr',tr=>tr.slice(3).length)===want.reduce((a,w)=>a+Math.max(1,w.sups),0),'B: one row per supervisor');
// completing by: a date far ahead counts everyone attached
await d.click('.ind-more summary');await d.fill('#ind-cut','2035-12');await d.dispatchEvent('#ind-cut','change');await d.waitForTimeout(300);
const sumC=await d.$$eval('#ind-B tr',tr=>{let s=0;tr.slice(3).forEach(r=>{const c=[...r.children].map(x=>x.innerText.trim());const n=v=>/^\d+$/.test(v)?+v:0;s+=n(c[c.length-2])+n(c[c.length-1])});return s});
const wantC=await d.evaluate(()=>DB.pgts.filter(p=>p.reg==='Verified'&&CUR.get(p.id).active&&CUR.get(p.id).sup&&DB.specs.some(s=>s.name===p.spec&&s.level==='Level 4'&&s.active&&s.teaching)&&CUR.get(p.id).comp&&CUR.get(p.id).comp<='2035-12-31').length);
expect(sumC===wantC&&wantC>0,'completing by December 2035: every attached trainee with an end date ('+sumC+'/'+wantC+')');
expect(/Completing by or before December 2035/.test(await d.textContent('#ind-B')),'the date shows in the heading');
// correct a cell by hand; it stays and is shaded
const cell='#ind-A tr:nth-child(4) td:nth-child(4)';
await d.click(cell);await d.keyboard.press('Control+A');await d.keyboard.type('7');await d.keyboard.press('Enter');await d.waitForTimeout(300);
expect(await d.textContent(cell)==='7'&&await d.$eval(cell,e=>e.classList.contains('ind-ov')),'a cell corrected by hand is kept and shaded');
await d.evaluate(()=>render());await d.waitForTimeout(100);expect(await d.textContent(cell)==='7','still there after the page is redrawn');
expect(await d.evaluate(()=>DB.induct.length===1&&Object.values(DB.induct[0].ov).includes('7')),'saved for this level and intake');
// beds: kept on the specialty
const bedsCell='#ind-A tr:nth-child(4) td:nth-child(7)';
await d.click(bedsCell);expect(await d.evaluate(()=>document.activeElement.dataset.indk==='beds|Interventional Cardiology'),'tapping an empty cell edits that cell');await d.keyboard.press('Escape');await d.waitForTimeout(200);
await d.click(bedsCell);await d.keyboard.type('54');await d.keyboard.press('Enter');await d.waitForTimeout(300);
expect(await d.evaluate(()=>DB.specs.find(s=>s.level==='Level 4'&&s.active&&s.teaching).beds===54),'beds kept on the specialty');
expect(await d.textContent('#ind-B tr:nth-child(4) td:nth-child(7)')==='54','and shown in table B too');
// headings
await d.fill('#ind-t3','INDUCTION FOR POSTGRADUATE TRAINING, JAN 2027 INTAKE');await d.dispatchEvent('#ind-t3','change');await d.waitForTimeout(200);
// Excel
const [dl]=await Promise.all([d.waitForEvent('download'),d.click('[data-act="ind-xl"]')]);const f=OUT+'induction.xlsx';await dl.saveAs(f);
expect(/^Induction data Level 4 JAN 2027 intake\.xlsx$/.test(dl.suggestedFilename()),'file name: '+dl.suggestedFilename());
const wb=XLSX.readFile(f,{cellStyles:true});expect(wb.SheetNames.join('|')==='A Specialty wise|B Supervisors','two sheets');
const A=wb.Sheets[wb.SheetNames[0]],Bs=wb.Sheets[wb.SheetNames[1]];
expect(A.A1.v==='RAWALPINDI INSTITUTE OF CARDIOLOGY'&&A.A3.v==='INDUCTION FOR POSTGRADUATE TRAINING, JAN 2027 INTAKE'&&A.A4.v==='A) Specialty Wise Details:','Excel headings, with the corrected line 3');
const mg=s=>(s['!merges']||[]).map(m=>XLSX.utils.encode_range(m));
expect(['H6:L6','M6:N6','H7:L7','M7:N7','O7:O8','P7:P8','A1:P1'].every(r=>mg(A).includes(r)),'A: merged cells as on the paper');
expect(['H6:L6','M6:N6','O7:P7','H7:L7'].every(r=>mg(Bs).includes(r)),'B: merged cells as on the paper');
expect(String(A.D9.v)==='7'&&String(A.G9.v)==='54','the hand correction and beds are in the Excel file');
const xml=fs.readFileSync(f).toString('latin1');expect(/<left style="thin">/.test(xml)&&/orientation="landscape"/.test(xml)&&/fitToWidth="1"/.test(xml),'borders, landscape, one page wide');
expect(/Director Medical Education/.test(xml),'signature block');
// undo every correction
await d.click('[data-act="ind-reset"]');await d.click('[data-act="ind-reset"]');await d.waitForTimeout(200);
expect(await d.$eval(cell,e=>!e.classList.contains('ind-ov')),'corrections undone');
// print: only the two tables
await d.evaluate(()=>{window.print=()=>{window.__printed=!!document.getElementById('ind-print-css')}});await d.click('[data-act="ind-print"]');await d.waitForTimeout(200);
expect(await d.evaluate(()=>window.__printed===true),'Print uses the two-table print layout');
await d.screenshot({path:OUT+'induction.png',fullPage:true});
// accreditation page links here
await d.click('#nav a[href="#accr"]');await d.waitForTimeout(300);expect(!!(await d.$('main a[href="#induct"]')),'Accreditation page has an Induction data button');
// a phone: no sideways page scroll
await d.setViewportSize({width:390,height:844});await d.click('main a[href="#induct"]');await d.waitForTimeout(400);
expect(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'phone: no sideways page scroll');
// a viewer can read and download, not change
const viewer=await d.evaluate(()=>(DB.staff.find(s=>s.role==='Viewer')||{}).name);
if(viewer){await d.setViewportSize({width:1366,height:900});await d.selectOption('#whoami',viewer);await d.waitForTimeout(300);await d.evaluate(()=>{location.hash='#induct'});await d.waitForTimeout(400);
 const ok=await d.evaluate(()=>!!document.getElementById('ind-A'));
 if(ok)expect(!(await d.$('#ind-A [contenteditable]'))&&!!(await d.$('[data-act="ind-xl"]')),'a viewer cannot change cells but can download');else console.log('ok: viewer has no access to this page (section not given)')}
await b.close()})();
