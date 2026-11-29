const path=require('path'),fs=require('fs'),http=require('http');const N=path.join(__dirname,'node_modules')+'/';
/* The live page (served over http like GitHub Pages, with its service worker): the notification panel opened from the
   bell must not stay on "Checking…": it shows the device's state within seconds, starting the background helper
   (service worker) itself if it is not running. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const root=path.join(__dirname,'..','..'),site=path.join(__dirname,'out','live-site');fs.mkdirSync(site,{recursive:true});
 for(const f of ['index.html','sw.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png'])fs.copyFileSync(path.join(root,f),path.join(site,f));
 fs.writeFileSync(path.join(site,'config.js'),'window.DME_SUPABASE={url:"https://test.supabase.co",anonKey:"test-anon"};');
 const srv=http.createServer((q,s)=>{const f=path.join(site,decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/,'')||'index.html');if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){s.statusCode=404;return s.end()}
  s.setHeader('content-type',f.endsWith('.js')?'application/javascript':f.endsWith('.html')?'text/html':f.endsWith('.png')?'image/png':'application/json');s.end(fs.readFileSync(f))});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const port=srv.address().port;
 const b=await chromium.launch();
 for(const host of ['localhost','127.0.0.1']){/* on 127.0.0.1 the app does not start the helper at load, so the panel must start it */
  const ctx=await b.newContext({viewport:{width:390,height:844}});
  await ctx.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({path:N+'@supabase/supabase-js/dist/umd/supabase.js',contentType:'application/javascript'}));
  await ctx.route('https://test.supabase.co/**',r=>r.fulfill({status:200,headers:{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'*'},body:'{}'}));
  await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
  const d=await ctx.newPage();await d.addInitScript(()=>{try{Object.defineProperty(Notification,'permission',{get:()=>'default'})}catch(e){}});
  d.on('pageerror',e=>console.log('ERR',e.message));
  await d.goto(`http://${host}:${port}/index.html`);await d.waitForTimeout(2500);
  await d.evaluate(()=>{DB={pgts:[],faculty:[],creds:[],status:[],rots:[],sups:[],leaves:[],workshops:[],tasks:[],exams:[],orients:[],audit:[],bin:[],events:[],visitors:[],specs:[],sites:[],leaveTypes:[],units:[],uprefs:[],errs:[],accr:[],settings:{push:{pub:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'}}};
   DB.staff=[{name:'Test',email:'t@example.org',role:'Admin',sections:[],seeAll:true}];ME='Test';SYNC.email='t@example.org';location.hash='#overview';route=parse();render();document.getElementById('overlay').innerHTML='';ntSheet()});
  await d.waitForTimeout(1500);const t=await d.textContent('.sheet #set-notif');
  expect(!/Checking/.test(t)&&/Off on this device/.test(t)&&!!(await d.$('.sheet [data-act="nt-on"]')),`${host}: the panel shows the device's state and "Turn on" (not stuck on Checking)`);
  expect(await d.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())),`${host}: the background helper is running`);
  expect(await d.evaluate(()=>{const s=document.querySelector('.sheet');return s.scrollWidth<=s.clientWidth+1}),`${host}: the panel fits a phone`);
  if(host==='localhost'){/* the Director's "Check the function": older code without CORS headers, then the new code */
   await d.evaluate(()=>{closeSheet();document.getElementById('main').innerHTML=pushSetupPanel()});await d.waitForTimeout(200);
   /* two real servers on another address, so the browser applies its cross-site rules: one like the older code (no CORS), one like the new */
   const mk=cors=>http.createServer((q,s)=>{if(cors){s.setHeader('access-control-allow-origin','*');s.setHeader('access-control-allow-headers','authorization, x-client-info, apikey, content-type')}if(q.method==='OPTIONS'){s.statusCode=cors?200:404;return s.end()}s.setHeader('content-type','application/json');s.end('{"sent":0,"failed":0}')});
   const oldF=mk(false),newF=mk(true);await new Promise(r=>oldF.listen(0,'127.0.0.1',r));await new Promise(r=>newF.listen(0,'127.0.0.1',r));
   await d.evaluate(u=>{SUPA.url=u},`http://127.0.0.1:${oldF.address().port}`);
   await d.click('[data-act="ps-check"]');await d.waitForTimeout(1200);const oc=await d.textContent('#ps-check-out');expect(/older code/.test(oc),'Check the function: older code is named, not "could not reach": '+oc.slice(0,60));
   await d.evaluate(u=>{SUPA.url=u},`http://127.0.0.1:${newF.address().port}`);
   await d.click('[data-act="ps-check"]');await d.waitForTimeout(1200);expect(/Working/.test(await d.textContent('#ps-check-out')),'Check the function: the new code says Working');oldF.close();newF.close()}
  await ctx.close()}
 await b.close();srv.close()})();
