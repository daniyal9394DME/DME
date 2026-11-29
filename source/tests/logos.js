const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Both logos (RIC and DME&T) on certificates, challans, rotation certificates, OMR sheets, result and attendance sheets,
   form headers and the kiosk. Each PDF is checked for two pictures in its header. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1300,height:900},acceptDownloads:true});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
await d.goto(U);await d.waitForTimeout(800);
// the emblem has clean edges on dark backgrounds: almost no whitish pixels left along its outline (the white-background rim was trimmed)
const em=await d.evaluate(async()=>{const im=new Image();im.src=DMET_EMBLEM;await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const x=c.getContext('2d');x.drawImage(im,0,0);
 const {data:D,width:W,height:H}=x.getImageData(0,0,c.width,c.height);const A=(i,j)=>i<0||j<0||i>=W||j>=H?0:D[(j*W+i)*4+3];let e=0,w=0;
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){const k=(j*W+i)*4;if(D[k+3]<=64)continue;let near=false;for(let dj=-2;dj<=2&&!near;dj++)for(let di=-2;di<=2;di++)if(A(i+di,j+dj)<20){near=true;break}
  if(!near)continue;e++;const mn=Math.min(D[k],D[k+1],D[k+2]),mx=Math.max(D[k],D[k+1],D[k+2]);if(mn>170&&mx-mn<50)w++}
 let wp=0;for(let j=Math.floor(H*.3);j<H;j++)for(let i=0;i<W;i++){const k=(j*W+i)*4;if(D[k+3]>200&&Math.min(D[k],D[k+1],D[k+2])>215&&D[k]-D[k+2]<30)wp++}
 return{W,e,w,r:w/e,wp}});
expect(em.wp<150,'no white patches or white outlines around the snake (white pixels below the aorta: '+em.wp+')');
expect(em.W>=336&&em.r<0.06,'emblem sharp enough for phones (width '+em.W+') with clean edges: '+(em.r*100).toFixed(1)+'% whitish edge pixels');
const r=await d.evaluate(async()=>{await bioLoadPdf();const out={};const{jsPDF}=window.jspdf;
 /* count the pictures each document adds */
 const count=fn=>{let n=0;const o=jsPDF.API.addImage;jsPDF.API.addImage=function(){n++;return o.apply(this,arguments)};const s=jsPDF.API.save;jsPDF.API.save=function(){};return Promise.resolve(fn()).then(()=>{jsPDF.API.addImage=o;jsPDF.API.save=s;return n})};
 DB.visitors=[{id:'VR1',kind:'rot',name:'Test Trainee',inst:'X',unit:'Cardiology',start:'2026-09-01',end:'2026-11-20',cert:{signer:SELF,sdesig:'Director',on:iso(TODAY)}},
  {id:'VO1',kind:'obs',name:'Test Observer',inst:'Y',unit:'CCU',regAt:new Date().toISOString(),blocks:1,fees:[{id:'F1',kind:'first',challan:'OBS-26-0001',amt:5000,blocks:1,status:'unpaid'}]}];
 out.rot=await count(()=>rotCertPdf(DB.visitors[0]));
 out.challan=await count(()=>{const dd=new jsPDF({unit:'mm',format:'a4'});obsDrawChallan(dd,DB.visitors[1],DB.visitors[1].fees[0],obsCfg())});
 out.omr=await count(()=>{const dd=new jsPDF({unit:'mm',format:'a4'});omrSheet(dd,{exam:'E',session:'S',spec:'Cardiology',n:50,opts:5,sections:[],cand:null,qr:'RICDME|T|S1|B|50',logo:document.querySelector('img[alt="RIC logo"]').src,logo2:DMET_EMBLEM},qrcode)});
 out.cert=(certArt({name:'A',serial:'1',t:{title:'T',sub:'S',pres:'P',desc:'D'},vals:{},sigs:[],nameStyle:''}).match(/<img class="logo/g)||[]).length;
 out.head=(formHead(null,'T','S').match(/<img/g)||[]).length;
 out.copies=OBS_COPIES.map(c=>c[0]).join();
 return out});
expect(r.rot===2,'rotation certificate: RIC and DME&T ('+r.rot+')');
expect(r.challan===8,'challan: both logos on each of the 4 copies ('+r.challan+' pictures)');
expect(r.omr===2,'OMR sheet: RIC in the header, DME&T in the footer ('+r.omr+')');
expect(r.cert===2,'workshop certificate: both logos');
expect(r.head===2,'form and sheet headers: both logos');
expect(/DME&T COPY/.test(r.copies),'challan copy named "DME&T COPY"');
// the OMR reader still finds every marker on a sheet with the DME&T emblem in the footer
const fr=await d.evaluate(async()=>{const{jsPDF}=window.jspdf;const dd=new jsPDF({unit:'mm',format:'a4'});omrSheet(dd,{exam:'E',session:'S',spec:'Cardiology',n:100,opts:5,sections:[],cand:null,qr:'RICDME|T|S1|B|100',logo:document.querySelector('img[alt="RIC logo"]').src,logo2:DMET_EMBLEM},qrcode);
 return dd.output('datauristring')});
const fs=require('fs'),OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(OUT+'omr-logo.pdf',Buffer.from(fr.split(',')[1],'base64'));
const {execFileSync}=require('child_process');let png=null;try{execFileSync('pdftoppm',['-r','160','-f','1','-l','1','-png','-singlefile',OUT+'omr-logo.pdf',OUT+'omr-logo']);png=OUT+'omr-logo.png'}catch(e){console.log('OMR reading check skipped: pdftoppm is not installed')}
if(png){const data='data:image/png;base64,'+fs.readFileSync(png).toString('base64');
 const F=await d.evaluate(async src=>{const im=await new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.src=src});const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);
  const F=omrFrame(omrGray(c));return F.error?{error:F.error}:{found:F.found,of:F.of}},data);
 expect(F.found===16,'OMR reader still finds all 16 squares with the emblem in the footer: '+JSON.stringify(F))}
await b.close()})();
