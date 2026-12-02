const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';require('fs').mkdirSync(OUT,{recursive:true});
/* Rotations (p73): the rotation rules are editable in Settings and move the PGTs that follow them; each PGT's pre-IMM
   rotation dates open filled in from the rule and can be changed (e.g. kept at RIC first, sent out later) or switched off;
   post-IMM rotations within or outside RIC are added, show on the profile and timeline, and outside ones put the PGT
   "on rotation"; rotating trainees get a kiosk attendance time (usual, per trainee, or any time). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(1200);
// a made-up FCPS trainee in a rotating specialty, joined a year ago, no rotation recorded
const pid=await d.evaluate(()=>{const s=DB.specs.find(x=>x.rotational&&x.dur&&x.dur.FCPS&&x.active&&x.teaching);const x=new Date(TODAY);x.setFullYear(x.getFullYear()-1);
 DB.pgts.push({id:'PRT1',code:'PGT/25/1/77',name:'Rotation Testcase',program:'FCPS',spec:s.name,start:iso(x),dur:s.dur.FCPS,reg:'Verified',notes:''});persist();render();return 'PRT1'});
const C=()=>d.evaluate(()=>{recompute();const c=CUR.get('PRT1');return{rotStart:c.rotStart,ret:c.ret,pk:c.pk,phase:c.phase,rotational:c.rotational}});
const addY=(iso,y)=>{const x=new Date(iso+'T00:00:00');x.setMonth(x.getMonth()+Math.round(y*12));return x.toISOString().slice(0,10)};
const start=await d.evaluate(()=>DB.pgts.find(p=>p.id==='PRT1').start);
let c=await C();expect(c.rotStart===start&&c.ret===await d.evaluate(s=>iso(addM(s,24)),start),'rule: FCPS out for the first 2 years');
// 1. the rules are in Settings and editable
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(500);await d.click('main .st-tab[data-sttab="specs"]');await d.waitForTimeout(200);
expect(await d.isVisible('#set-rotrules'),'Settings → Specialties: rotation rules table');
const spec=await d.evaluate(()=>DB.pgts.find(p=>p.id==='PRT1').spec);
const inp=`#set-rotrules input[data-rrspec="${spec}"][data-rr="0"]`;await d.fill(inp,'3');await d.dispatchEvent(inp,'change');await d.waitForTimeout(300);
c=await C();expect(c.ret===await d.evaluate(s=>iso(addM(s,36)),start),'changing the rule to 3 years moves this PGT\'s return date: '+c.ret);
await d.fill(inp,'2');await d.dispatchEvent(inp,'change');await d.waitForTimeout(200);
expect(await d.evaluate(()=>DB.audit[0].what.startsWith('Rotation rule:')),'rule changes are in the audit log');
// 2. this PGT's own dates: kept at RIC for a year first, then out for two
await d.evaluate(()=>{location.hash='#pgt-PRT1'});await d.waitForTimeout(500);
expect(/Pre-IMM rotation/.test(await d.textContent('#pgt-rots'))&&/From the rule/.test(await d.textContent('#pgt-rots')),'profile: pre-IMM rotation from the rule');
c=await C();await d.click('#pgt-rots [data-act="rot"]');await d.waitForTimeout(300);
const pre=await d.evaluate(()=>[document.querySelector('#sheetform [name="start"]').value,document.querySelector('#sheetform [name="ret"]').value,document.querySelector('.sheet header h2').textContent]);
expect(pre[0]===c.rotStart&&pre[1]===c.ret&&/Pre-IMM rotation/.test(pre[2]),'the form opens filled in from the rule: '+pre.join(' / '));
const s2=addY(start,1.5),r2=addY(start,3.5);
await d.evaluate(([s,r])=>{const f=document.getElementById('sheetform');f.querySelector('[name="start"]').value=s;f.querySelector('[name="ret"]').value=r},[s2,r2]);
await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
c=await C();expect(c.rotStart===s2&&c.ret===r2,'dates set by hand are used: '+c.rotStart+' – '+c.ret);
expect(/Set by hand/.test(await d.textContent('#pgt-rots')),'profile says set by hand');
const n0=await d.evaluate(()=>DB.rots.filter(r=>r.pid==='PRT1').length);await d.click('#pgt-rots [data-act="rot"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>document.querySelector('#sheetform [name="start"]').value)===s2,'opening it again edits the same dates');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(200);
expect(await d.evaluate(()=>DB.rots.filter(r=>r.pid==='PRT1').length)===n0,'no second pre-IMM record');
// not rotating
await d.click('[data-act="rr-norot"][data-v="1"]');await d.waitForTimeout(300);c=await C();
expect(!c.rotational&&/kept at RIC for the whole training/.test(await d.textContent('#pgt-rots')),'not rotating: kept at RIC');
await d.click('[data-act="rr-norot"][data-v="0"]');await d.waitForTimeout(300);c=await C();expect(c.rotational,'follows the rule again');
// 3. post-IMM rotations
await d.click('[data-act="tr-add"]');await d.waitForTimeout(300);
const t0=await d.evaluate(()=>{const x=new Date(TODAY);x.setDate(x.getDate()-10);return iso(x)}),t1=await d.evaluate(()=>{const x=new Date(TODAY);x.setDate(x.getDate()+50);return iso(x)});
await d.selectOption('#sheetform [name="out"]','1');await d.fill('#sheetform [name="place"]','CMH Rawalpindi');await d.fill('#sheetform [name="dept"]','Thoracic Surgery');
await d.fill('#sheetform [name="start"]',t0);await d.fill('#sheetform [name="end"]',t1);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
c=await C();expect(c.pk==='rot'&&/post-IMM/.test(c.phase)&&/CMH Rawalpindi/.test(c.phase)&&c.ret===t1,'outside RIC now: on rotation at CMH until the end date: '+c.phase);
const pr=await d.textContent('#pgt-rots');expect(/CMH Rawalpindi, Thoracic Surgery/.test(pr)&&/Current/.test(pr),'profile lists the post-IMM rotation');
expect(/Post-IMM rotation: CMH Rawalpindi/.test(await d.textContent('main')),'timeline shows it');
expect(await d.evaluate(s2=>document.querySelector('main').textContent.includes(fd(s2)),s2),'pre-IMM dates still shown as set');
// within RIC
await d.click('[data-act="tr-edit"]');await d.waitForTimeout(300);await d.selectOption('#sheetform [name="out"]','0');await d.fill('#sheetform [name="dept"]','Paediatric Cardiology');await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
c=await C();expect(c.pk!=='rot'&&/Now rotating in/.test(await d.textContent('main'))&&/RIC, Paediatric Cardiology/.test(await d.textContent('main')),'within RIC: still at RIC, shows where they are rotating');
await d.click('[data-act="tr-edit"]');await d.waitForTimeout(300);await d.click('[data-act="tr-del"]');await d.click('[data-act="tr-del"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>(DB.trots||[]).length===0),'post-IMM rotation removed');
await d.screenshot({path:OUT+'rotations-profile.png',fullPage:true});
// 4. rotating trainees: attendance time
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(400);await d.click('main .st-tab[data-sttab="trainees"]');await d.waitForTimeout(200);
expect(/any time/.test(await d.textContent('#set-rotatt')),'Settings → Trainees: rotating trainees can mark at any time until a time is set');
await d.click('#set-rotatt [data-act="rw-def"]');await d.waitForTimeout(300);await d.check('#sheetform [name="rwmode"][value="own"]');
const later=await d.evaluate(()=>{const n=new Date(),h=(n.getHours()+2)%24,h2=(n.getHours()+3)%24,f=x=>String(x).padStart(2,'0')+':00';return h2>h?[f(h),f(h2)]:['00:00','00:01']});
await d.fill('#sheetform [name="rwfrom"]',later[0]);await d.fill('#sheetform [name="rwto"]',later[1]);await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>DB.settings.rotWin&&DB.settings.rotWin.from)===later[0],'usual time saved');
await d.evaluate(()=>{const t=iso(TODAY),add=n=>{const x=new Date(TODAY);x.setDate(x.getDate()+n);return iso(x)};DB.visitors=DB.visitors||[];
 DB.visitors.push({id:'VAT1',kind:'rot',name:'Kiosk Testcase',inst:'Test Hospital',program:'FCPS',spec:'Surgery',unit:'Cardiac Surgery',start:add(-3),end:add(40),pin:'4321',att:{},mobile:'',docs:{}});persist();render()});
expect(await d.evaluate(()=>!rotWinOpen(DB.visitors.find(v=>v.id==='VAT1'))),'outside the usual time: closed');
await d.evaluate(()=>{location.hash='#kiosk'});await d.waitForTimeout(500);
const sel=await d.$('[data-kio-sel="VAT1"]');
if(sel){expect(/closed now/.test(await sel.textContent()),'kiosk: the trainee\'s button shows the time, closed now');await sel.click();await d.waitForTimeout(300);
 expect(/you can mark your attendance only between/.test(await d.textContent('body')),'kiosk: refuses outside the time')}else console.log('ERR expected: kiosk lists the rotating trainee');
/* the kiosk stays in kiosk mode in its own tab: the office opens the profile in another tab */
await d.close();const d2=await ctx.newPage();d2.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));await d2.goto(U+'#rot-VAT1');await d2.waitForTimeout(1200);
expect(/Attendance time/.test(await d2.textContent('#rot-att-time'))&&/the usual time/.test(await d2.textContent('#rot-att-time')),'profile: attendance time, the usual one');
await d2.click('[data-act="rw-one"]');await d2.waitForTimeout(300);await d2.check('#sheetform [name="rwmode"][value="any"]');await d2.click('.sheet footer [data-act="save"]');await d2.waitForTimeout(300);
expect(await d2.evaluate(()=>rotWinOpen(DB.visitors.find(v=>v.id==='VAT1'))&&/any time/.test(document.getElementById('rot-att-time').textContent)),'this trainee: any time, kiosk open for them');
await d2.click('[data-act="rw-one"]');await d2.waitForTimeout(300);await d2.check('#sheetform [name="rwmode"][value="own"]');await d2.fill('#sheetform [name="rwfrom"]','00:00');await d2.fill('#sheetform [name="rwto"]','23:59');await d2.click('.sheet footer [data-act="save"]');await d2.waitForTimeout(300);
expect(await d2.evaluate(()=>{const v=DB.visitors.find(x=>x.id==='VAT1');return v.attWin.from==='00:00'&&rotWinOpen(v)}),'this trainee: their own time');
expect(await d2.evaluate(()=>{const o=(DB.visitors||[]).find(v=>v.kind==='obs');return !o||rotWinOf(o)===null}),'observers keep their own attendance time rules');
await b.close()})();
