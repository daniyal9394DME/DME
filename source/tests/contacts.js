const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Contacts for phone (p78): a .vcf file of WhatsApp numbers labelled "Name (PGT Cardiology)"; groups and filters;
   people from other hospitals (workshop participants, rotating trainees, observers); each number once; only people
   not downloaded before; past downloads can be downloaded again; buttons on the lists. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
// made-up people: two PGTs with numbers, a workshop participant from another hospital (and one who shares a PGT's number), a rotating trainee, an observer
const S=await d.evaluate(()=>{const P=verified().filter(p=>CUR.get(p.id).active);DB.pgts.forEach(p=>{p.mobile="";p.mobile2=""});P[0].mobile="0300-1110001";P[1].mobile="0300 1110002";
 const w=DB.workshops[0];w.reg=w.reg||{};w.regs=(w.regs||[]);w.regs.push({id:'RV1',at:'2026-12-01T05:00:00Z',status:'Confirmed',a:{name:'Dr. Hamza Tariq',mobile:'03211110003',atric:'Another institution',inst:'Holy Family Hospital'}},{id:'RV2',at:'2026-12-01T05:00:00Z',status:'Confirmed',a:{name:'Same Number',mobile:'03001110001'}},{id:'RV3',at:'2026-12-01T05:00:00Z',status:'Cancelled',a:{name:'Cancelled One',mobile:'03211110009'}});
 visList().push({id:'VR1',kind:'rot',name:'Bilal Ahmed',inst:'Benazir Bhutto Hospital',unit:'Cardiology',start:'2026-11-01',end:'2027-01-31',mobile:'0333-1110004'},{id:'VO1',kind:'obs',name:'Sana Iqbal',title:'Ms.',inst:'Pak Austria Institute',unit:'Cath Lab',mobile:'03451110005',fees:[]});
 (DB.staff||[]).forEach(s=>delete s.mobile);DB.vcf=[];persist();recompute();return{p0:P[0],p1:P[1],w:w.id}});
// buttons on the lists
for(const[h,pre] of [['pgts','pgt'],['observers','obs'],['rotating','rot'],['messages','all']]){await d.evaluate(h=>{location.hash='#'+h},h);await d.waitForTimeout(350);expect(await d.$(`main [data-act="vcf-open"][data-pre="${pre}"]`)!==null,`"Contacts for phone" on #${h}`)}
// everyone
await d.click('main [data-act="vcf-open"][data-pre="all"]');await d.waitForTimeout(300);
const sum=await d.textContent('#vcf-sum');expect(/\b5\b contacts in the file/.test(sum),'5 people, each number once (cancelled left out): '+sum);
const tb=await d.textContent('#vcf-tbl');
expect(tb.includes(`${S.p0.name} (PGT ${S.p0.spec})`)&&!/Same Number/.test(tb),'a number shared with a PGT is saved once, as the PGT');
expect(/Hamza Tariq \(Workshop\)/.test(tb)&&!/Dr\. Hamza/.test(tb),'workshop participant from another hospital, "Dr." left off');
expect(/Bilal Ahmed \(Rotation, Benazir Bhutto Hospital\)/.test(tb)&&/Sana Iqbal \(Observer\)/.test(tb),'rotating trainee and observer');
const [f1]=await Promise.all([d.waitForEvent('download'),d.click('[data-act="vcf-dl"]')]);const t1=fs.readFileSync(await f1.path(),'utf8');fs.writeFileSync(OUT+'contacts.vcf',t1);
expect(/\.vcf$/.test(f1.suggestedFilename()),'file: '+f1.suggestedFilename());
expect((t1.match(/BEGIN:VCARD/g)||[]).length===5&&t1.includes('TEL;TYPE=CELL:+923001110001')&&t1.includes('TEL;TYPE=CELL:+923001110002')&&t1.includes('ORG:RIC DME&T'),'vCard: 5 contacts, numbers as +92…, company RIC DME&T');
expect(new RegExp(`FN:${S.p0.name} \\(PGT ${S.p0.spec}\\)`).test(t1),'saved name "Name (PGT specialty)"');
await d.waitForTimeout(300);expect(/Nobody new to download/.test(await d.textContent('#vcf-sum')),'after the download: nobody new');
expect(await d.evaluate(()=>DB.vcf.length===1&&DB.vcf[0].nums.length===5),'the download is remembered');
// a new workshop participant: only they are in the next file
await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(200);
await d.evaluate(w=>{DB.workshops.find(x=>x.id===w).regs.push({id:'RV4',at:'2026-12-04T05:00:00Z',status:'Waiting list',a:{name:'Ayesha Noor',mobile:'03121110006',atric:'Another institution',inst:'CMH Rawalpindi'}});persist()},S.w);
await d.evaluate(w=>sheetContacts('ws:'+w),S.w);await d.waitForTimeout(300);
expect(await d.$eval('[data-vcf="g:ws"]',e=>e.checked)&&!(await d.$eval('[data-vcf="g:pgt"]',e=>e.checked)),'from a workshop: only that workshop ticked');
expect(/\b1\b contact in the file/.test(await d.textContent('#vcf-sum'))&&/Ayesha Noor/.test(await d.textContent('#vcf-tbl')),'only the new participant');
const [f2]=await Promise.all([d.waitForEvent('download'),d.click('[data-act="vcf-dl"]')]);const t2=fs.readFileSync(await f2.path(),'utf8');expect((t2.match(/BEGIN:VCARD/g)||[]).length===1&&/Ayesha Noor \(Workshop\)/.test(t2),'second file: only the new person');
// everyone again (untick "only new")
await d.click('[data-vcf="newOnly"]');await d.waitForTimeout(200);{const s=await d.textContent('#vcf-sum'),t=await d.textContent('#vcf-tbl');expect(/Hamza Tariq/.test(t)&&/Ayesha Noor/.test(t)&&/Same Number/.test(t),'untick "only new": everyone in the workshop again (a PGT number counts here when PGTs are not ticked): '+s)};await d.click('[data-vcf="newOnly"]');await d.waitForTimeout(200);
// PGT filters
await d.click('[data-vcf="g:pgt"]');await d.waitForTimeout(200);await d.click('[data-vcf="newOnly"]');await d.waitForTimeout(200);
await d.selectOption('[data-vcf="spec"]',S.p0.spec);await d.waitForTimeout(200);expect((await d.textContent('#vcf-tbl')).includes(S.p0.name),'PGTs by specialty');
// past downloads
await d.click('#vcf-body details summary');await d.waitForTimeout(150);const [f3]=await Promise.all([d.waitForEvent('download'),d.click('#vcf-body [data-act="vcf-again"]')]);
const t3=fs.readFileSync(await f3.path(),'utf8');expect((t3.match(/BEGIN:VCARD/g)||[]).length>=1,'past download: download again');
expect(await d.evaluate(()=>DB.vcf.length===2),'downloading again does not add another record');
await d.screenshot({path:OUT+'contacts.png'});
// phone width
await d.setViewportSize({width:390,height:800});await d.waitForTimeout(200);expect(await d.evaluate(()=>document.documentElement.scrollWidth<=392),'fits a phone screen');
await b.close()})();
