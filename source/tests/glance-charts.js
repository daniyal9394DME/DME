const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* p101: the dashboard's "Charts at a glance" (where the PGTs are, completions in the next 12 months, fingerprint
   attendance by department), the PGT profile "at a glance" row, empty sections last and balanced columns,
   PGTs without a machine number not counted absent, department chips counting every PGT, "starts in 0 days"
   wording, a registration without answers, and the trainee register's columns. Made-up data only. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
const open=async(w,h,o)=>{const ctx=await b.newContext(Object.assign({viewport:{width:w,height:h}},o||{}));for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
 await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1200);return d};
const go=async(d,h)=>{await d.evaluate(h=>{location.hash=h},h);await d.waitForTimeout(600)};
let d=await open(1366,900);

/* ---- dashboard charts ---- */
await go(d,'#overview');
let s=await d.evaluate(()=>{const c=document.querySelector('#main>.dcharts');const A=verified().filter(p=>CUR.get(p.id).active);
 const sum=[...document.querySelectorAll('[data-dch="where"] .dch-row .dch-v')].reduce((a,x)=>a+ +x.textContent,0);
 const specs=new Set(A.map(p=>p.spec)).size;
 const comp=A.filter(p=>{const c=CUR.get(p.id);if(!c.comp||c.comp<iso(TODAY))return false;const e=new Date(TODAY.getFullYear(),TODAY.getMonth()+12,1);return P(c.comp)<e}).length;
 const cols=[...document.querySelectorAll('[data-dch="comp"] .dch-cv')].reduce((a,x)=>a+(+x.textContent||0),0);
 return{has:!!c,blk:c&&c.dataset.blk,cards:[...document.querySelectorAll('.dcharts [data-dch]')].map(x=>x.dataset.dch),sum,A:A.length,rows:document.querySelectorAll('[data-dch="where"] .dch-row').length,specs,comp,cols,ncol:document.querySelectorAll('[data-dch="comp"] .dch-col').length,
  leg:document.querySelectorAll('[data-dch="where"] .dch-leg span').length}});
expect(s.has&&s.blk==='charts','dashboard has "Charts at a glance", arranged as a block of its own');
expect(s.cards.join()==='where,comp','two charts while no PGT has a machine number: '+s.cards.join());
expect(s.sum===s.A&&s.rows===s.specs,`where the PGTs are: bars add up to the ${s.A} active PGTs, one per specialty (${s.rows})`);
expect(s.leg===4,'legend names all four groups');
expect(s.ncol===12&&s.cols===s.comp,`completions: 12 months, ${s.cols} PGTs = ${s.comp}`);
/* the order: after "Needs attention" */
s=await d.evaluate(()=>[...document.querySelectorAll('#main>[data-blk]')].map(x=>x.dataset.blk).join());
expect(/attention,charts/.test(s),'placed after "Needs attention": '+s);
/* hover gives the figure */
const seg=await d.$('[data-dch="where"] .dch-bar i');await seg.scrollIntoViewIfNeeded();await d.waitForTimeout(150);const bb=await seg.boundingBox();await d.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2);await d.waitForTimeout(150);
s=await d.evaluate(()=>{const t=document.getElementById('dch-tip');return t&&!t.hidden?t.textContent:''});
expect(/^\d+ at RIC/.test(s),'hovering a bar shows its figure: '+s.replace(/\n/g,' | '));
await d.mouse.move(5,5);await d.waitForTimeout(100);expect(await d.evaluate(()=>{const t=document.getElementById('dch-tip');return !t||t.hidden}),'the tooltip goes away');
/* table view */
await d.click('[data-dch-tbl="where"]');await d.waitForTimeout(300);
s=await d.evaluate(()=>{const t=document.querySelector('[data-dch="where"] table');return t?{rows:t.querySelectorAll('tbody tr').length,btn:document.querySelector('[data-dch-tbl="where"]').textContent}:null});
expect(s&&s.rows>0&&s.btn==='Chart','"Table" shows the figures as a table');
await d.click('[data-dch-tbl="where"]');await d.waitForTimeout(300);expect(!!(await d.$('[data-dch="where"] .dch-bar')),'"Chart" brings the chart back');
/* tapping a specialty opens its list */
const sp=await d.evaluate(()=>document.querySelector('[data-dch="where"] .dch-row').dataset.dspec);
await d.click('[data-dch="where"] .dch-row');await d.waitForTimeout(600);
s=await d.evaluate(()=>({r:route.v,spec:UI.spec,n:document.querySelectorAll('#main table tbody tr.click').length,want:verified().filter(p=>p.spec===UI.spec&&CUR.get(p.id).active).length}));
expect(s.r==='pgts'&&s.spec===sp&&s.n===s.want,`tapping ${sp} opens the register for it (${s.n} PGTs)`);
await d.evaluate(()=>{UI.spec=''});
/* arrange dialog lists it */
await go(d,'#overview');await d.click('[data-act="dash-arrange"]');await d.waitForTimeout(300);
expect(await d.evaluate(()=>/Charts at a glance/.test(document.getElementById('arr-b').textContent)),'"Arrange dashboard" lists "Charts at a glance"');
await d.keyboard.press('Escape');await d.waitForTimeout(200);

/* ---- attendance: machine numbers and punches (made up) ---- */
const info=await d.evaluate(()=>{const sp=bioPgts().find(p=>p.spec)?.spec;const L=bioPgts().filter(p=>p.spec===sp).slice(0,3);L.forEach((p,i)=>p.bioNo=String(901+i));
 const rows=[];const t=iso(TODAY);for(let k=1;k<=12;k++){const D=iso(new Date(TODAY.getFullYear(),TODAY.getMonth(),TODAY.getDate()-k));
  if(D.slice(0,7)!==t.slice(0,7)&&D.slice(0,7)!==iso(new Date(TODAY.getFullYear(),TODAY.getMonth()-1,1)).slice(0,7))continue;
  rows.push({u:'901',t:D+' 07:55:00'},{u:'901',t:D+' 14:10:00'},{u:'902',t:D+' 08:40:00'},{u:'902',t:D+' 14:05:00'})}
 DB.bioLocal=rows;BIO.key='';persist();return{sp,ids:L.map(p=>p.id),other:bioPgts().find(p=>!p.bioNo&&p.spec===sp)?.id}});
/* a PGT with no machine number is not absent */
s=await d.evaluate(async id=>{await bioLoad(iso(TODAY),iso(TODAY),true);const r=bioDay(iso(new Date(TODAY.getFullYear(),TODAY.getMonth(),TODAY.getDate()-1))).rows.find(x=>x.p.id===id);return r?{st:r.st,why:r.why,notes:r.notes.join()}:null},info.other);
expect(s&&s.st==='Not on duty'&&/No machine number/.test(s.why)&&!/no machine number/.test(s.notes),'a PGT with no machine number: "Not on duty · No machine number yet", not absent');
/* department chips count every PGT */
await go(d,'#bio');await d.waitForTimeout(400);
s=await d.evaluate(sp=>{const c=[...document.querySelectorAll('[data-biosp]')].find(x=>x.dataset.biosp===sp);return{n:c?+c.querySelector('.c').textContent:-1,want:bioPgts().filter(p=>p.spec===sp).length,all:+document.querySelector('[data-biosp=""] .c').textContent,allWant:bioPgts().filter(p=>p.spec).length}},info.sp);
expect(s.n===s.want&&s.all===s.allWant,`department chips count every PGT (${s.n}, all ${s.all})`);
/* the dashboard's attendance chart */
await go(d,'#overview');await d.waitForTimeout(800);
s=await d.evaluate(sp=>{const c=document.querySelector('[data-dch="bio"]');if(!c)return null;const row=[...c.querySelectorAll('.dch-row')].find(r=>r.dataset.dbio===sp);
 const m=iso(TODAY).slice(0,7);const R=bioMonthRows(m).filter(o=>o.p.spec===sp&&o.no);const dd=R.reduce((a,o)=>a+o.exp-o.exc,0),pr=R.reduce((a,o)=>a+o.pres,0);
 return{rows:c.querySelectorAll('.dch-row').length,v:row&&row.querySelector('.dch-v').textContent,want:dd?Math.round(pr/dd*100)+'%':'none'}},info.sp);
expect(s&&s.rows===1&&s.v===s.want,`fingerprint attendance chart: ${info.sp} ${s&&s.v} (worked out ${s&&s.want}); only departments with numbers`);
if(s&&s.v){await d.click('[data-dch="bio"] .dch-row');await d.waitForTimeout(700);
 s=await d.evaluate(()=>({r:route.v,sp:UI.bioSp,v:UI.bioView}));expect(s.r==='bio'&&s.sp===info.sp&&s.v==='month','tapping the department opens its month on PGT attendance')}

/* ---- PGT profile at a glance ---- */
const pid=await d.evaluate(ids=>{const R=bioMonthRows(iso(TODAY).slice(0,7));return ids.find(id=>{const o=R.find(x=>x.p.id===id);return o&&o.exp-o.exc>0})||ids[0]},info.ids);await go(d,'#pgt-'+pid);await d.waitForTimeout(500);
s=await d.evaluate(id=>{const p=DB.pgts.find(x=>x.id===id),c=CUR.get(id);const g=document.querySelector('#main .pgt-glance');if(!g)return null;
 const t=[...g.querySelectorAll('.gl-t')].map(x=>x.querySelector('.gl-l').textContent+': '+x.querySelector('.gl-v').textContent);
 const want=p.start&&c.comp?Math.max(0,Math.min(100,Math.round((TODAY-P(p.start))/(P(c.comp)-P(p.start))*100))):null;
 return{t,inHead:!!g.closest('.panel').querySelector('h2'),want}},pid);
expect(s&&s.inHead&&s.t.length===6,'profile: "at a glance" row in the header, 6 tiles: '+(s&&s.t.join(' · ')));
expect(s&&s.t[0]===`Training: ${s.want}% done`,'training tile shows how far through: '+(s&&s.t[0]));
expect(s&&/^Attendance this month: \d+%$/.test(s.t[5]),'attendance tile shows this month\'s %: '+(s&&s.t[5]));
/* a tile opens its section */
await d.click('.pgt-glance [data-glsec="Exams"]');await d.waitForTimeout(300);
s=await d.evaluate(()=>{const on=document.querySelector('#main .secbar [aria-pressed="true"]');return on&&on.dataset.sec});
expect(s==='Exams','tapping "Internal exams" shows the Exams section');
await d.click('#main .secbar [data-sec=""]');await d.waitForTimeout(200);
/* empty sections last, columns balanced */
s=await d.evaluate(()=>{const M=[...document.querySelector('#main').children];const cols=M.findIndex(x=>x.matches('.cols.side'));
 const empty=M.filter(x=>x.matches('.panel')&&/· 0( attended)?$/.test((x.querySelector('h3')||{}).textContent||''));
 const L=document.querySelector('.cols.side>.pgt-left'),Rr=document.querySelector('.cols.side>.pgt-left+div');
 return{after:empty.every(x=>M.indexOf(x)>cols),n:empty.length,left:L?[...L.children].map(x=>x.id||(x.querySelector('h3')||{}).textContent).join():'',
  chips:[...document.querySelectorAll('#main .secbar [data-sec]')].map(x=>x.dataset.sec).filter(Boolean),diff:L&&Rr?Math.round(Math.abs(L.getBoundingClientRect().height-Rr.getBoundingClientRect().height)):-1}});
expect(s.after,`sections with nothing in them come after the details (${s.n})`);
expect(/pgt-rots/.test(s.left),'wide screen: Rotations moved under Timeline to balance the columns: '+s.left);
expect(s.chips.indexOf('Training')<s.chips.indexOf('Documents')&&(s.n?s.chips.slice(-s.n).every(c=>['Exams','Workshops','Conduct'].includes(c)):true),'section chips follow the page order: '+s.chips.join(','));

/* ---- wording, odd records, register ---- */
s=await d.evaluate(()=>{const x=DB.exams.find(e=>e.stage===0);if(!x)return null;const m=x.month;x.month=iso(TODAY).slice(0,7);const f=exFlags(x).join(' | ');x.month=m;return f});
expect(s===null||(/has started/.test(s)&&!/in 0 days/.test(s)),'exam flag: "exam month has started", not "starts in 0 days": '+s);
expect(await d.evaluate(()=>startsIn(0)==='starts today'&&startsIn(1)==='starts tomorrow'&&startsIn(5)==='starts in 5 days'),'"starts today", "starts tomorrow", "starts in 5 days"');
const wid=await d.evaluate(()=>{const w=DB.workshops.find(x=>(x.regs||[]).length)||DB.workshops[0];w.regs=w.regs||[];w.regs.push({id:'R-ODD',status:'Confirmed'},null);shapeFix();return w.id});
await go(d,'#ws-'+wid);s=await d.evaluate(()=>({h:!!document.querySelector('#main h2'),err:!!document.querySelector('#main .pagefail, #main [data-pagefail]')}));
expect(s.h&&!s.err,'a registration saved without its answers no longer stops the workshop page');
await go(d,'#pgts');
s=await d.evaluate(()=>[...document.querySelectorAll('#main table thead th')].map(x=>x.textContent.replace(/[▲▼]/g,'').trim()));
expect(!s.includes('Expected completion')&&s[5]==='Status'&&s.includes('Completes'),'trainee register: one completion column, Status after the programme: '+s.join(','));
s=await d.evaluate(()=>{const t=document.querySelector('#main table'),w=t.closest('.tblwrap'),st=[...t.querySelectorAll('thead th')].find(x=>x.textContent.trim()==='Status');return st.getBoundingClientRect().right<=w.getBoundingClientRect().right});
expect(s,'the Status column is in view without scrolling at 1366 px');
await d.screenshot({path:OUT+'glance-register.png'});

/* ---- phone and dark ---- */
const ph=await open(390,844,{colorScheme:'dark'});
await go(ph,'#overview');await ph.waitForTimeout(400);
s=await ph.evaluate(()=>({w:document.documentElement.scrollWidth,c1:getComputedStyle(document.documentElement).getPropertyValue('--c1').trim(),has:!!document.querySelector('.dcharts')}));
expect(s.has&&s.w<=390,'phone: dashboard charts fit the screen ('+s.w+' px)');
expect(s.c1==='#338ced','dark mode uses the dark set of chart colours');
await ph.evaluate(()=>document.querySelector('.dcharts').scrollIntoView());await ph.screenshot({path:OUT+'glance-dash-phone-dark.png'});
const p2=await ph.evaluate(()=>DB.pgts.find(x=>x.reg==='Verified').id);await go(ph,'#pgt-'+p2);
s=await ph.evaluate(()=>({w:document.documentElement.scrollWidth,g:!!document.querySelector('.pgt-glance'),left:!!document.querySelector('.pgt-left')}));
expect(s.g&&s.w<=390&&!s.left,'phone: profile "at a glance" fits, columns left as one');
await ph.screenshot({path:OUT+'glance-profile-phone.png'});
await b.close()})();
