const path=require('path'),fs=require('fs');const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');
/* Start-up screen: shown at once with the DME&T emblem, shows the loading step, fades when the first page appears,
   comes back for "Loading the DME&T records…" after signing in, and is in the live page before any script. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const live=fs.readFileSync(path.join(__dirname,'..','dist','index.html'),'utf8');
expect(live.indexOf('id="splash"')>0&&live.indexOf('id="splash"')<live.indexOf('<script'),'live page: the start-up screen comes before any script, so it shows at once');
expect(/splashMsg\("Connecting…"\)/.test(live)&&/splashMsg\("Loading the DME&T records…"\)/.test(live),'live page: connecting and loading steps shown on it');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const d=await b.newPage({viewport:{width:390,height:800}});d.on('pageerror',e=>console.log('ERR',e.message));
await d.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
await d.goto(U,{waitUntil:'domcontentloaded'});
expect(await d.$eval('#splash .sp-logo',i=>/^data:image\/png/.test(i.src)),'emblem on the start-up screen');
await d.waitForTimeout(2000);expect(!(await d.$('#splash')),'gone once the dashboard appears');
await d.evaluate(()=>splashMsg('Loading the DME&T records…'));await d.waitForTimeout(100);
expect(/Loading the DME&T records/.test(await d.textContent('#splash-msg')),'comes back for the loading step after signing in');
await d.evaluate(()=>render());await d.waitForTimeout(1600);expect(!(await d.$('#splash')),'fades away when the records are shown');
await b.close()})();
