const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Item analysis for the paper setters (p92): from an exam's Item analysis, "For paper setters" gives a report with no
   candidate names, marks or answers: each question's figures and a recommendation (check the key, remove or
   rewrite, rewrite, improve the options, keep); whole paper or one section; print or save as PDF, or Excel. The full
   Excel with candidates stays for the office. Made-up answer sheets. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1280,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,200)));await d.goto(U);await d.waitForTimeout(1200);
/* 20 made-up candidates of one specialty, 10 questions in two sections; ability decides most answers.
   Q3: the key says C but the strongest choose D (wrong key); Q7: weaker candidates do better; Q9: everyone right. */
const S=await d.evaluate(()=>{const by={};DB.pgts.filter(p=>p.reg==='Verified').forEach(p=>{(by[p.spec]=by[p.spec]||[]).push(p)});const sp=Object.keys(by).sort((a,b)=>by[b].length-by[a].length)[0];
 const P=by[sp].slice(0,20),x=DB.exams[0];x.cands=P.map(p=>p.id);x.added=[];x.omr={n:1,specs:{[sp]:{sid:'S1',n:10,opts:4,key:'ABCDABCDAB',sections:[{name:'Basics',from:1,to:5},{name:'Imaging',from:6,to:10}],drop:[],alt:{}}},scans:[]};
 const key='ABCDABCDAB'.split(''),L='ABCD';
 P.forEach((p,j)=>{const ab=1-j/P.length,ans=key.map((k,i)=>{const q=i+1;if(q===3)return ab>.5?'D':(j%2?'C':'A');if(q===7)return j<=4?(j<2?k:L[(L.indexOf(k)+j-1)%4]):ab<.5?k:L[(L.indexOf(k)+1+(j%3))%4];if(q===9)return k;return ab>(.15+((i*37+j*11)%50)/100)?k:L[(L.indexOf(k)+1+(j%3))%4]});
  x.omr.scans.push({id:'SC'+j,use:true,pid:p.id,spec:sp,ans:ans.join(''),fix:{},fl:{}})});
 persist();UI.exTab=UI.exTab||{};UI.exTab[x.id]='analysis';UI.iaSp=sp;return{id:x.id,sp,names:P.map(p=>p.name)}});
await d.evaluate(id=>{location.hash='#exam-'+id},S.id);await d.waitForTimeout(800);
const at=await d.$('[data-extab="analysis"]');if(at){await at.click();await d.waitForTimeout(600)}
expect(!!(await d.$('#ia')),'exam → Item analysis shows');
expect(!!(await d.$('#ia [data-act="ias-open"]'))&&/Full Excel \(with candidates\)/.test(await d.textContent('#ia')),'"For paper setters" next to the full Excel (with candidates)');
await d.click('#ia [data-act="ias-open"]');await d.waitForTimeout(400);
const opts=await d.$$eval('#ias-sec option',o=>o.map(x=>x.textContent));expect(opts.length===3&&/Basics only/.test(opts[1]),'whole paper or one section: '+opts.join(' | '));
// advice
const A=await d.evaluate(([id,sp])=>{const x=DB.exams.find(e=>e.id===id),D=iaSetterData(x,sp,'');return D.items.map(i=>i.q+':'+iaAdvice(i)[0])},[S.id,S.sp]);
expect(A.includes('3:Check the key'),'wrong key spotted: '+A.join(', '));
expect(A.includes('7:Remove or rewrite'),'weaker candidates did better: remove or rewrite');
expect(A.includes('9:Make harder'),'everyone right: make harder');
// Excel for the setters: no candidates
const X=await d.evaluate(([id,sp])=>{const r=EXPORTS.omrsetter(id,encodeURIComponent(sp),encodeURIComponent('Imaging'));return{file:r.file,sheets:r.sheets.map(s=>s.name||''),json:JSON.stringify(r)}},[S.id,S.sp]);
expect(!/Candidates/.test(X.sheets.join())&&!S.names.some(n=>X.json.includes(n)),'Excel for the setters: no candidate names ('+X.file+')');
const qs=await d.evaluate(([id,sp])=>{const x=DB.exams.find(e=>e.id===id);return iaSetterData(x,sp,'Imaging').items.map(i=>i.q).join()},[S.id,S.sp]);expect(qs==='6,7,8,9,10','one section: only its questions ('+qs+')');
const [dl]=await Promise.all([d.waitForEvent('download',{timeout:15000}).catch(()=>null),d.click('[data-act="ias-xl"]')]);expect(!!dl&&/paper setters/.test(dl.suggestedFilename()),'Excel downloads: '+(dl&&dl.suggestedFilename()));
// print page
const [pop]=await Promise.all([ctx.waitForEvent('page',{timeout:15000}),d.click('[data-act="ias-print"]')]);await pop.waitForLoadState().catch(()=>{});await pop.waitForTimeout(300);
const pt=await pop.textContent('body');
expect(/Item analysis for the paper setters/.test(pt)&&/Recommendation/.test(pt)&&/Check the key/.test(pt)&&/How to read the figures/.test(pt),'print / PDF page with the recommendations and how to read them');
expect(!S.names.some(n=>pt.includes(n)),'no candidate names on the printed report');
await pop.close();await b.close()})();
