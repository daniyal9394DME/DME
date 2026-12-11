const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* p104: a PGT on leave who is based at RIC stays in every "At RIC" filter, with "on leave until …" against the name:
   PGT attendance (Where), Fingerprint machine (Who), the enrolment list, Contacts for phone. Made-up data. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1200);
/* three PGTs at RIC with machine numbers: one on leave now, one at work; one on rotation and on leave */
const I=await d.evaluate(()=>{recompute();const C=DB.pgts.filter(p=>p.reg==='Verified'&&(CUR.get(p.id)||{}).active&&(CUR.get(p.id)||{}).pk==='ric'&&!(CUR.get(p.id)||{}).leave);
 const R=DB.pgts.find(p=>p.reg==='Verified'&&(CUR.get(p.id)||{}).pk==='rot');const a=C[0],w=C[1];
 a.bioNo='801';w.bioNo='802';if(R)R.bioNo='803';const end=addD(iso(TODAY),6);
 DB.leaves=DB.leaves.filter(l=>![a.id,w.id,R&&R.id].includes(l.pid));DB.leaves.push({id:uid('L'),pid:a.id,type:'Casual',start:iso(TODAY),end,by:ME});
 if(R)DB.leaves.push({id:uid('L'),pid:R.id,type:'Casual',start:iso(TODAY),end,by:ME});
 DB.bioUsers=[{u:'801',n:'A'},{u:'802',n:'W'},...(R?[{u:'803',n:'R'}]:[])];DB.bioFp={'801':0,'802':2,'803':0};DB.bioFpAt=new Date().toISOString();
 persist();recompute();return{a:a.id,an:a.name,w:w.id,r:R?R.id:null,end:fd(end)}});
let s=await d.evaluate(I=>{const P=id=>DB.pgts.find(p=>p.id===id);const ok=v=>{UI.bioWh=v;const r=[bioWhereOk(P(I.a)),bioWhereOk(P(I.w)),I.r?bioWhereOk(P(I.r)):null];UI.bioWh='';return r};
 return{ric:ok('ric'),out:ok('out'),lv:ok('On leave'),why:bioWhy(P(I.a),iso(TODAY))}},I);
expect(s.ric[0]&&s.ric[1]&&s.ric[2]===(I.r?false:null),'PGT attendance, Where = At RIC: the PGT on leave stays, the one on rotation does not '+JSON.stringify(s.ric));
expect(!s.out[0]&&(I.r?s.out[2]:true),'Not at RIC: the PGT on leave at RIC is left out');
expect(s.lv[0]&&!s.lv[1],'"On leave" still lists them');
expect(s.why==='Casual leave until '+I.end,'the day says until when: '+s.why);
await d.evaluate(()=>{location.hash='#bio';UI.bioView='day';UI.bioD=iso(TODAY);UI.bioWh='ric';UI.bioSp='';render()});await d.waitForTimeout(900);
const t=await d.evaluate(n=>{const tr=[...document.querySelectorAll('#main tr')].find(x=>x.textContent.includes(n));return tr?tr.textContent:''},I.an);
expect(/leave until/.test(t),'day page with At RIC: the row says on leave until ('+t.replace(/\s+/g,' ').slice(0,120)+')');
for(const v of ['io','month']){await d.evaluate(v=>{UI.bioView=v;render()},v);await d.waitForTimeout(700);
 const tag=await d.evaluate(id=>{const a=document.querySelector(`#main a[href="#pgt-${id}"]`);const t=a&&a.parentElement.querySelector('.lv-tag');return t?t.textContent:''},I.a);
 expect(/^On leave until /.test(tag),v+' view: "On leave until …" by the name')}
await d.evaluate(()=>{UI.bioView='range';render()});await d.waitForTimeout(700);
{const lv=await d.evaluate(id=>{const a=document.querySelector(`#main .mc-lv a[href="#pgt-${id}"]`);return a?a.closest('tr').textContent:''},I.a);
 expect(/leave, .* to /.test(lv),'report: the PGT on leave is listed apart under On leave, with the dates ('+lv.replace(/\s+/g,' ').slice(0,90)+')')}
await d.evaluate(()=>{UI.bioView='month';render()});await d.waitForTimeout(500);
const other=await d.evaluate(id=>{const a=document.querySelector(`#main a[href="#pgt-${id}"]`);return a?!a.parentElement.querySelector('.lv-tag'):true},I.w);expect(other,'no tag for a PGT at work');
/* fingerprint machine */
s=await d.evaluate(()=>{UI.zkWh='ric';const r=no=>{const w=zkWho(no);return{ok:zkWhOk({w,wh:zkWhere(w)}),s:w.s}};const o={a:r('801'),w:r('802'),r:DB.bioUsers[2]?r('803'):null};UI.zkWh='out';o.aout=zkWhOk({w:zkWho('801'),wh:zkWhere(zkWho('801'))});UI.zkWh='';return o});
expect(s.a.ok&&s.w.ok&&(!s.r||!s.r.ok)&&!s.aout,'Fingerprint machine, Who = PGTs at RIC: the PGT on leave stays');
expect(/At RIC, on leave until/.test(s.a.s)&&!/leave/.test(s.w.s),'the machine list says "At RIC, on leave until …" by the name');
await d.evaluate(()=>{location.hash='#zk';UI.zkTab='machine';UI.zkWh='ric';UI.zkF='nofp';render()});await d.waitForTimeout(600);
const zr=await d.evaluate(()=>{const tr=document.querySelector('#zk-users tr[data-zkno="801"]');return tr?tr.textContent:''});
expect(/No fingerprint yet/.test(zr)&&/on leave until/.test(zr),'machine page, PGTs at RIC + No fingerprint yet: listed with on leave until');
/* enrolment list and contacts */
s=await d.evaluate(I=>{UI.bioL={...UI.bioL,where:'ric',spec:'',prog:'',newOnly:false,noFp:false};const L=bioListRows();const a=L.find(r=>r.no==='801');
 UI.bioL.where='all';const v=vcfPool({g:{pgt:true},where:'ric',spec:''});const p=DB.pgts.find(x=>x.id===I.a);
 const nm=vcfClean(p.name);return{a:a?a.where:null,r:!!L.find(r=>r.no==='803'),vc:v.list.some(e=>e.name===nm)||v.no.some(e=>e.name===nm)}},I);
expect(/^At RIC · on leave until/.test(s.a||'')&&!s.r,'enrolment list, At RIC: listed as "At RIC · on leave until …" ('+s.a+')');
expect(s.vc,'Contacts for phone, At RIC: the PGT on leave is included');
await b.close()})();
