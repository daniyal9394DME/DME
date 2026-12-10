const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* p102: detailed feedback forms. Trainees on their supervisor, department, teaching and wellbeing (anonymous);
   supervisors on each PGT by the six core competencies. The detailed forms are the standard; the short ones stay
   available from the question editors ("Detailed form" / "Short form"); questions that only show after an answer. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));d.on('dialog',x=>x.accept());await d.goto(U);await d.waitForTimeout(1200);

/* the trainee form */
let s=await d.evaluate(()=>{const L=tfDefQ(),S=tfShortQ(),k=L.map(q=>q.k);
 return{n:L.length,short:S.length,uniq:new Set(k).size===k.length,keep:['sup_all','dep_all','sup_c','dep_c','wb_bully','wb_safe','dme_help','tp_more'].every(x=>k.includes(x)),
  sup:L.filter(q=>q.type==='scale'&&tfAbout(q)==='sup').length,unit:L.filter(q=>q.type==='scale'&&tfAbout(q)==='unit').length,
  wb:L.filter(q=>q.k.startsWith('wb_')||q.k==='dme_help').every(q=>tfAbout(q)===''),
  by:condMet(L.find(q=>q.k==='wb_by'),{wb_bully:'Yes'})&&!condMet(L.find(q=>q.k==='wb_by'),{wb_bully:'No'}),
  wording:L.every(q=>q.t.length<=120&&!/\bhe\b|\bhis\b/i.test(q.t))}});
expect(s.n>=40&&s.short<s.n&&s.uniq,`trainee form: ${s.n} questions (short form ${s.short}), each key once`);
expect(s.keep,'keeps the keys of the short form, so results of older rounds line up');
expect(s.sup>=15&&s.unit>=9&&s.wb,`results grouped: ${s.sup} supervisor ratings by supervisor, ${s.unit} department ratings by department, wellbeing apart`);
expect(s.by,'"Who was it from?" shows only when bullying or harassment is answered Yes');
expect(s.wording,'plain, short questions, no "he"/"his"');

/* the supervisors' form */
s=await d.evaluate(()=>{const L=sfDefQ(),k=L.map(q=>q.k),secs=[...new Set(L.map(q=>q.section))];const all=L.find(q=>q.k==='all'),c=L.find(q=>q.k==='concern'),cd=L.find(q=>q.k==='concern_d');
 return{n:L.length,uniq:new Set(k).size===k.length,secs,all:!!all&&all.type==='scale',concern:c&&c.opts.join()==='No,Yes',cd:!!cd&&condMet(cd,{concern:'Yes'})&&!condMet(cd,{concern:'No'}),short:sfShortQ().length}});
expect(s.n>=24&&s.uniq&&s.short<s.n,`supervisors' form: ${s.n} questions (short form ${s.short})`);
expect(['Patient care and clinical skills','Medical knowledge','Communication','Professionalism','Training progress','Overall'].every(x=>s.secs.includes(x)),'by the core competencies: '+s.secs.join(', '));
expect(s.all&&s.concern&&s.cd,'keeps the overall score ("all") and the concern flag; the concern asks what it is when Yes');

/* the question editors: detailed or short */
const tid=await d.evaluate(()=>{const r={id:uid('TF'),title:'Made-up round',from:iso(TODAY),to:iso(TODAY),msg:'',open:false,q:tfShortQ(),done:{},resp:[],at:new Date().toISOString(),by:ME,log:[]};tfList().push(r);persist();return r.id});
await d.evaluate(i=>{location.hash='#tfedit-'+i},tid);await d.waitForTimeout(500);
expect(!!(await d.$('#fq-sets [data-fqset="det"]'))&&!!(await d.$('#fq-sets [data-fqset="short"]')),'trainee question editor: "Detailed form" and "Short form"');
await d.click('[data-fqset="det"]');await d.waitForTimeout(300);
s=await d.evaluate(()=>({n:UI.fd.qs.length,cards:document.querySelectorAll('.qcard').length,want:tfDetQ().length}));
expect(s.n===s.want&&s.cards>=s.want,`"Detailed form" fills the editor (${s.n} questions)`);
await d.click('[data-act="fe-save"]');await d.waitForTimeout(400);
expect(await d.evaluate(i=>tfGet(i).q.length===tfDetQ().length,tid),'saved on the round');
await d.evaluate(i=>{location.hash='#tfedit-'+i},tid);await d.waitForTimeout(500);await d.click('[data-fqset="short"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>UI.fd.qs.length===tfShortQ().length),'"Short form" brings the short questions back');
const sid=await d.evaluate(()=>{const r={id:uid('SF'),title:'Made-up round',from:iso(TODAY),to:iso(TODAY),msg:'',open:false,q:sfShortQ(),resp:[],at:new Date().toISOString(),by:ME,log:[]};sfList().push(r);persist();return r.id});
await d.evaluate(i=>{location.hash='#sfedit-'+i},sid);await d.waitForTimeout(500);
await d.click('[data-fqset="det"]');await d.waitForTimeout(300);await d.click('[data-act="fe-save"]');await d.waitForTimeout(400);
expect(await d.evaluate(i=>sfGet(i).q.length===sfDetQ().length,sid),'supervisors\' question editor: detailed form saved on the round');
await d.screenshot({path:OUT+'feedback-forms-editor.png'});
/* the form as the PGT sees it: sections, and "Who was it from?" hidden until Yes */
s=await d.evaluate(()=>{const div=document.createElement('div');div.innerHTML=formHtml(tfDetQ(),{},'tf-');document.body.append(div);
 const L=[...div.querySelectorAll('legend')].map(x=>x.textContent),by=div.querySelector('[data-show]');const r={L,hid:!!by&&by.hidden,n:div.querySelectorAll('.q').length};div.remove();return r});
expect(s.n===45&&s.hid&&s.L.length===6,'the form shows 6 sections ('+s.L.join(' | ')+'), the follow-up question hidden at first');
await b.close()})();
