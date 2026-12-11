const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Fingerprint attendance (p77): staff and others on the numbers kept free (added, checked, shown on the attendance page
   by day and month); new PGTs numbered automatically (only those registered after numbering started); PGTs with a
   number but no punch listed; the profile shows attendance % for this month and last month; a PGT on a post-IMM
   rotation outside RIC is not absent and the reason says where; the enrolment list filters, prints and downloads. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
const openSet=async()=>{await d.evaluate(()=>{location.hash='#zk'});await d.waitForTimeout(400);await d.click('[data-zktab="people"]');await d.waitForTimeout(200)};
// numbers by the rules (1-10 kept free)
await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(300);await d.click('.head details.more-acts>summary');await d.click('[data-act="bio-nos"]');await d.waitForTimeout(300);await d.click('[data-act="bion-fill"]');await d.waitForTimeout(100);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
// 1. staff and others
await openSet();expect(await d.isVisible('#set-biopeople'),'Fingerprint machine → Staff and others');
await d.click('[data-act="biop-add"]');await d.waitForTimeout(300);
expect(await d.$eval('#sheetform [name="no"]',e=>e.value)==='1','the first free number is suggested');
await d.fill('#sheetform [name="no"]','50');await d.fill('#sheetform [name="name"]','Imran Ahmed');await d.fill('#sheetform [name="role"]','Data entry operator');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(200);
expect(/not kept free/.test(await d.textContent('#sheeterr')),'a number not kept free is refused');
await d.fill('#sheetform [name="no"]','3');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
expect(/Imran Ahmed DMET/.test(await d.textContent('#set-biopeople')),'added; on the machine as "Imran Ahmed DMET"');
// p88: is the person on the machine now, and what the office computer last did with names
expect(/Not yet/.test(await d.textContent('[data-biop-on="3"]')),'not on the machine yet: "Not yet"');
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'IMRAN AHMED DMET',sn:'X'}];render()});await d.waitForTimeout(200);
expect(/^Yes$/.test((await d.textContent('[data-biop-on="3"]')).trim()),'on the machine with that name: "Yes"');
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'OLD NAME',sn:'X'}];render()});await d.waitForTimeout(200);
expect(/under an older name/.test(await d.textContent('[data-biop-on="3"]')),'number there with another name: "under an older name"');
await d.evaluate(()=>{BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.2',named:0,pending:1,nameerr:null,refused:[['3','Cannot set user']]}}]};render()});await d.waitForTimeout(200);
let ln=await d.textContent('#biop-state');expect(/last checked the machine/.test(ln)&&/1 name still waiting/.test(ln)&&/refused number 3 \(Cannot set user\)/.test(ln),'the office computer\'s last round: names waiting, numbers refused: '+ln.trim());
// bridge 1.2 says all done, but the machine's list shows otherwise (as seen on the office computer): say so, offer 1.3
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'OLD NAME',sn:'X'}];BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.2',named:0,pending:0,nameerr:null,refused:[]}}]};render()});await d.waitForTimeout(200);
ln=await d.textContent('#biop-state');expect(!/All names are on the machine/.test(ln)&&/does not show/.test(ln)&&/Bridge 1.3/.test(ln)&&!!(await d.$('#biop-state a[href$="dme-bridge.py"]')),'bridge 1.2 "all done" but the machine disagrees: said plainly, new bridge offered');
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'OLD NAME',sn:'X'}];BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.3',named:0,pending:1,notkept:['3'],nameerr:null,refused:[]}}]};render()});await d.waitForTimeout(200);
ln=await d.textContent('#biop-state');expect(/did not keep number 3/.test(ln)&&!/Bridge 1.3 checks/.test(ln),'bridge 1.3: a name the machine did not keep is named');
// the database's list of names for the office computer has no staff (an older dme_bio_roster): said plainly
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'OLD NAME',sn:'X'}];BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.3',named:null,pending:0,roster:bioRosterPgts(),notkept:[],nameerr:null,refused:[]}}]};render()});await d.waitForTimeout(200);
ln=await d.textContent('#biop-state');expect(/without the 1 staff/.test(ln)&&/14_bio_people\.sql/.test(ln),'roster without the staff: run 14 again ('+ln.trim().slice(0,160)+')');
expect(/On the machine as: OLD NAME/.test(await d.textContent('[data-biop-on="3"]')),'the name on the machine now is shown');
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'IMRAN AHMED DMET',sn:'X'}];BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.3',named:null,pending:0,roster:bioRosterPgts()+1,notkept:[],nameerr:null,refused:[]}}]};render()});await d.waitForTimeout(200);
ln=await d.textContent('#biop-state');expect(/Nothing to change on the machine/.test(ln)&&!/14_bio_people/.test(ln),'roster with the staff, nothing to do: "Nothing to change"');
await d.evaluate(()=>{DB.bioUsers=[{u:'3',n:'IMRAN AHMED DMET',sn:'X'}];BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.3',named:1,pending:0,notkept:[],nameerr:null,refused:[]}}]};render()});await d.waitForTimeout(200);
expect(/All names are on the machine/.test(await d.textContent('#biop-state')),'bridge 1.3, all kept: "All names are on the machine"');
await d.evaluate(()=>{BIO.st={keys:[{label:'PC',seen:new Date(Date.now()-3600e3).toISOString(),info:{version:'1.2',named:null,nameerr:'the machine did not give its list of people'}}]};render()});await d.waitForTimeout(200);
ln=await d.textContent('#biop-state');expect(/over 30 minutes ago/.test(ln)&&/could not be put on the machine: the machine did not give its list of people/.test(ln),'no recent contact, and why names could not be sent, are shown');
await d.evaluate(()=>{BIO.st={keys:[{label:'PC',seen:new Date().toISOString(),info:{version:'1.0'}}]};render()});await d.waitForTimeout(200);
expect(/older bridge/.test(await d.textContent('#biop-state')),'an older bridge is pointed out');
await d.evaluate(()=>{BIO.st=null;DB.bioUsers=[];render()});await d.waitForTimeout(200);
await d.click('[data-act="biop-add"]');await d.waitForTimeout(300);await d.fill('#sheetform [name="no"]','3');await d.fill('#sheetform [name="name"]','Second Person');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(200);
expect(/already given/.test(await d.textContent('#sheeterr')),'one number, one person');await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(200);
// a day: a PGT present, one on post-IMM rotation outside RIC, staff member present
const plan=await d.evaluate(()=>{let D=null;for(let i=1;i<40&&!D;i++){const x=new Date(TODAY);x.setDate(x.getDate()-i);const s=iso(x);if(!bioCfg().off.includes(x.getDay())&&DB.pgts.filter(p=>p.bioNo&&!bioWhy(p,s)).length>=2)D=s}
 const L=DB.pgts.filter(p=>p.bioNo&&!bioWhy(p,D));const r=L[1];DB.trots=DB.trots||[];DB.trots.push({id:'TRX',pid:r.id,out:true,place:'CMH Rawalpindi',dept:'Thoracic Surgery',start:D,end:'2099-01-01'});persist();recompute();
 return{D,a:L[0],r}});
const lines=[`${plan.a.bioNo}\t${plan.D} 07:58:00\t1\t0`,`${plan.a.bioNo}\t${plan.D} 15:10:00\t1\t0`,`3\t${plan.D} 08:05:00\t1\t0`,`3\t${plan.D} 16:00:00\t1\t0`];
fs.writeFileSync(OUT+'staff_attlog.dat',lines.join('\r\n'));await d.evaluate(()=>{location.hash='#bio'});await d.waitForTimeout(300);await d.setInputFiles('#bio-file',OUT+'staff_attlog.dat');await d.waitForTimeout(500);
await d.evaluate(D=>{UI.bioD=D;UI.bioView='day';UI.bioF='All';render()},plan.D);await d.waitForTimeout(500);
const st=await d.textContent('#bio-people');expect(/Imran Ahmed/.test(st)&&/08:05/.test(st)&&/Present/.test(st),'staff and others: own table on the attendance page');
expect(!/Machine numbers not linked/.test(await d.textContent('main')),'their number is not listed as unknown');
const rr=await d.$eval(`main a[href="#pgt-${plan.r.id}"]`,a=>a.closest('tr').innerText);expect(/Not on duty/.test(rr)&&/post-IMM\) · CMH Rawalpindi, Thoracic Surgery/.test(rr),'post-IMM rotation outside RIC: not absent, says where');
// not enrolled yet
expect(!/have a machine number but no punch yet/.test(await d.textContent('main')),'the blue "machine number but no punch yet" box is gone (p105)');
// month: % column, staff table
await d.evaluate(D=>{UI.bioM=D.slice(0,7);UI.bioView='month';render()},plan.D);await d.waitForTimeout(600);
const ma=await d.$eval(`main a[href="#pgt-${plan.a.id}"]`,a=>a.closest('tr').innerText);expect(/%/.test(ma),'month view: attendance % for each PGT: '+ma.replace(/\s+/g,' '));
expect(/Staff and others/.test(await d.textContent('main'))&&/Imran Ahmed/.test(await d.textContent('main')),'month view: staff and others too');
// profile %
await d.evaluate(id=>{location.hash='#pgt-'+id},plan.a.id);await d.waitForTimeout(900);
const pb=await d.textContent('#pgt-bio');const m1=await d.evaluate(()=>TODAY.toLocaleDateString('en-GB',{month:'long'}));
expect(new RegExp(m1).test(pb)&&/%/.test(pb)&&/Present/.test(pb),'profile: attendance % for this month and last month');
// automatic numbers for new PGTs only
await d.evaluate(()=>{const old=DB.pgts.find(p=>p.bioNo&&+p.bioNo<60);window.__oldNo=old.bioNo;delete old.bioNo;window.__old=old.id;
 const s=DB.specs.find(x=>x.active&&x.teaching);DB.pgts.push({id:'PAUTO',code:'PGT/27/1/01',name:'Newly Inducted',program:'FCPS',spec:s.name,start:iso(TODAY),dur:4,reg:'Verified',regAt:new Date(Date.now()+1000).toISOString(),notes:''});persist()});
await d.waitForTimeout(1200);await d.evaluate(()=>render());await d.waitForTimeout(300);
const au=await d.evaluate(()=>({nw:DB.pgts.find(p=>p.id==='PAUTO').bioNo,old:DB.pgts.find(p=>p.id===window.__old).bioNo,freed:window.__oldNo,hi:Math.max(...DB.pgts.filter(p=>p.bioNo&&p.id!=='PAUTO').map(p=>+p.bioNo)),since:bioNum().since}));
expect(au.since&&au.nw&&+au.nw===au.hi+1&&au.nw!==au.freed&&!au.old,'a new PGT gets the next number after the highest in use (a freed number is not reused); one removed by hand is not put back: '+JSON.stringify(au));
// enrolment list
await d.evaluate(()=>{location.hash='#bio';UI.bioView='day'});await d.waitForTimeout(400);await d.click('main .head details.more-acts>summary');await d.click('main .head [data-act="bio-list"]');await d.waitForTimeout(300);
const all=await d.$$eval('#biol-tbl tbody tr',t=>t.length);
await d.selectOption('[data-biol="where"]','ric');await d.waitForTimeout(150);
const ric=await d.$$eval('#biol-tbl tbody tr',t=>t.map(r=>r.children[3]&&r.children[3].textContent));expect(ric.length>0&&ric.length<all&&ric.every(x=>x==='At RIC'),`filter "At RIC": ${ric.length} of ${all}`);
const rotOpt=await d.$$eval('[data-biol="where"] option',o=>o.map(x=>x.value).find(v=>v.startsWith('site:')));
if(rotOpt){await d.selectOption('[data-biol="where"]',rotOpt);await d.waitForTimeout(150);const rs=await d.$$eval('#biol-tbl tbody tr',t=>t.map(r=>r.children[3]&&r.children[3].textContent));expect(rs.length>0&&rs.every(x=>x===rotOpt.slice(5)),`filter "${rotOpt.slice(5)}": ${rs.length}`)}
await d.selectOption('[data-biol="where"]','all');await d.check('[data-biol="newOnly"]');await d.waitForTimeout(150);
const nw=await d.$$eval('#biol-tbl tbody tr',t=>t.map(r=>r.children[4]&&r.children[4].textContent));expect(nw.length>0&&nw.every(x=>x==='Not yet'),'filter "no punch yet"');
expect(!(await d.$$eval('#biol-tbl tbody tr',t=>t.some(r=>/Imran Ahmed/.test(r.textContent)))),'Imran has punched: not on the "to enrol" list');
await d.uncheck('[data-biol="newOnly"]');await d.waitForTimeout(150);expect(await d.$$eval('#biol-tbl tbody tr',t=>t.some(r=>/Imran Ahmed/.test(r.textContent))),'staff and others included');
await d.evaluate(()=>{window.__printed='';window.open=()=>({document:{write:h=>{window.__printed+=h},close(){}}})});await d.click('[data-act="biol-print"]');await d.waitForTimeout(200);
expect(/Fingerprint enrolment list/.test(await d.evaluate(()=>window.__printed))&&/Imran Ahmed DMET/.test(await d.evaluate(()=>window.__printed)),'print: the list with names on the machine');
const [dl]=await Promise.all([d.waitForEvent('download'),d.click('[data-act="biol-xl"]')]);expect(/^Enrolment list .*\.xlsx$/.test(dl.suggestedFilename()),'Excel: '+dl.suggestedFilename());
await d.screenshot({path:OUT+'bio-people.png',fullPage:true});
await b.close()})();
