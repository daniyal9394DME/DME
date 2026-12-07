const path=require('path'),fs=require('fs');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* "A new version is ready" notice (p56 verNew): readable in light and dark themes (dark box, white text) and as wide as
   the phone allows, so the sentence is not broken into one word per line. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1200);
const lum=c=>{const m=c.match(/[\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*m[0]+.7152*m[1]+.0722*m[2]};
for(const th of ['light','dark']){
 const r=await d.evaluate(t=>{prefSet('theme',t);document.getElementById('verbar')?.remove();VER.shown=0;verNew();const v=document.getElementById('verbar'),s=v.querySelector('span:first-child'),cs=getComputedStyle(v),ss=getComputedStyle(s);
  const lh=parseFloat(ss.lineHeight)||20;return{bg:cs.backgroundColor,fg:ss.color,w:v.getBoundingClientRect().width,lines:Math.round(s.getBoundingClientRect().height/lh),right:v.getBoundingClientRect().right}},th);
 const L1=lum(r.bg),L2=lum(r.fg),ratio=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
 expect(ratio>=7,`${th} theme: notice text readable (contrast ${ratio.toFixed(1)})`);
 expect(r.w>=330&&r.lines<=2&&r.right<=390,`${th} theme: notice uses the phone's width (${Math.round(r.w)} px, ${r.lines} line(s))`)}
await d.screenshot({path:path.join(__dirname,'out','update-notice.png')});
await d.click('[data-act="ver-later"]');expect(!(await d.$('#verbar')),'"Later" closes it');
await b.close()})();
