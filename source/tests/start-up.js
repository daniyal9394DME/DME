const path=require('path'),fs=require('fs'),http=require('http');const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Opening on slow or blocking networks (p87, sw.js, register.html): the live page loads its libraries from its own
   site, so it opens with the CDNs blocked and the fonts never answering; once installed, it opens from the copy on the
   device when the site does not answer within 4 s; a library that never loads ends in a message with "Try again",
   "Use the second address" and "Test the connection" (a "Still connecting" notice first); database requests have time
   limits at any point of a visit; the registration page also loads the library from the site. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const ROOT=path.join(__dirname,'..','..'),site=path.join(OUT,'site-start');fs.rmSync(site,{recursive:true,force:true});fs.mkdirSync(site,{recursive:true});
 for(const f of fs.readdirSync(ROOT))if(/^(index|register|check)\.html$|^sw\.js$|^lib-.*\.js$|^manifest\.webmanifest$|^icon-.*\.png$/.test(f))fs.copyFileSync(path.join(ROOT,f),path.join(site,f));
 fs.writeFileSync(path.join(site,'config.js'),'window.DME_SUPABASE={url:"https://test.supabase.co",anonKey:"test-anon"};');
 fs.writeFileSync(path.join(site,'net.js'),'window.DME_PROXY="https://dme-proxy.example.workers.dev";');
 const mode={hang:false,nolib:false},T={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.png':'image/png'};
 const srv=http.createServer((q,s)=>{const u=new URL(q.url,'http://x');let f=u.pathname==='/'?'/index.html':u.pathname;
  if(mode.hang&&/\.html$/.test(f))return;                                   // the site does not answer
  if(mode.nolib&&f==='/lib-supabase.js'){s.writeHead(404);return s.end()}
  const p=path.join(site,path.normalize(f));if(!p.startsWith(site)||!fs.existsSync(p)){s.writeHead(404);return s.end()}
  s.writeHead(200,{'content-type':T[path.extname(p)]||'application/octet-stream','cache-control':'no-cache'});fs.createReadStream(p).pipe(s)});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const URL0=`http://localhost:${srv.address().port}/`;
 const b=await chromium.launch();
 const setup=async ctx=>{await ctx.route(/https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\//,r=>r.abort('blockedbyclient'));
  await ctx.route('https://fonts.googleapis.com/**',()=>{});                 // fonts never answer
  await ctx.route('https://test.supabase.co/**',r=>r.fulfill({status:200,headers:{'content-type':'application/json','access-control-allow-origin':'*'},body:'{}'}))};
 // 1. CDNs blocked, fonts hanging: the app still opens
 let ctx=await b.newContext({viewport:{width:420,height:900}});await setup(ctx);let p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 let t0=Date.now();await p.goto(URL0+'index.html',{waitUntil:'commit'});
 await p.waitForSelector('#main h2',{timeout:20000}).catch(()=>{});let took=(Date.now()-t0)/1000;
 expect(/Sign in/.test(await p.textContent('#main').catch(()=>'')),`opens with the CDNs blocked and the fonts not answering (${took.toFixed(1)} s)`);
 expect(await p.evaluate(()=>!!(window.supabase&&window.qrcode&&window.XLSX)),'database, QR and Excel libraries came from the site');
 expect(took<10,'no long wait for the fonts or the CDNs');
 expect(await p.evaluate(()=>[netWait('/rest/v1/x','GET',0),netWait('/rest/v1/x','POST',0),netWait('/storage/v1/object/x','POST',0),netWait('/rest/v1/x','GET',1)].join())==='20000,45000,0,30000','database requests have time limits later in a visit too (uploads excepted)');
 // 2. installed: the site stops answering; the app opens from the copy on the device
 await p.evaluate(()=>Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(r,15000))]));await p.reload({waitUntil:'commit'});await p.waitForSelector('#main h2',{timeout:20000}).catch(()=>{});await p.waitForTimeout(1500);
 expect(await p.evaluate(()=>!!navigator.serviceWorker.controller),'the service worker is in charge');
 expect(await p.evaluate(async()=>(await caches.keys()).includes('dme-lib-1')&&!!(await (await caches.open('dme-lib-1')).match('./lib-supabase.js'))),'libraries kept in their own store (an update does not empty it)');
 mode.hang=true;t0=Date.now();await p.goto(URL0+'index.html',{waitUntil:'commit',timeout:30000}).catch(()=>{});await p.waitForSelector('#main h2',{timeout:20000}).catch(()=>{});took=(Date.now()-t0)/1000;
 expect(/Sign in/.test(await p.textContent('#main').catch(()=>''))&&took<10,`site not answering: opens from the device's copy (${took.toFixed(1)} s)`);
 mode.hang=false;
 // 3. the registration page loads the library from the site
 await p.goto(URL0+'register.html',{waitUntil:'domcontentloaded'});await p.waitForTimeout(500);
 expect(await p.evaluate(async()=>{try{await sbReady();return !!window.supabase}catch(e){return 'error '+e.message}})===true,'registration page: library from the site with the CDN blocked');
 expect(errs.length===0,'no errors: '+errs.join(' | '));
 await ctx.close();
 // 4. the library cannot be had at all: a notice, then a clear message with what to do
 ctx=await b.newContext({viewport:{width:420,height:900},serviceWorkers:'block'});await setup(ctx);await ctx.unroute(/https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\//);
 await ctx.route(/https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\//,()=>{});                    // the CDN hangs
 mode.nolib=true;p=await ctx.newPage();await p.goto(URL0+'index.html',{waitUntil:'commit'});
 await p.waitForSelector('#netslow',{timeout:20000}).catch(()=>{});
 expect(/Still connecting/.test(await p.textContent('#netslow').catch(()=>''))&&!!(await p.$('#netslow [data-netslow="proxy"]')),'after 15 s: "Still connecting", with "Use the second address"');
 await p.waitForSelector('#main h2',{timeout:20000}).catch(()=>{});
 const m=await p.textContent('#main').catch(()=>'');
 expect(/Cannot connect/.test(m)&&/database library/.test(m)&&!!(await p.$('#main [data-netslow="again"]'))&&!!(await p.$('#main a[href="check.html"]')),'then: "Cannot connect" with Try again and Test the connection');
 await p.waitForTimeout(1500);expect(!(await p.$('#netslow')),'the notice goes once the message shows');
 await p.click('#main [data-netslow="proxy"]');await p.waitForTimeout(500);
 expect(await p.evaluate(()=>+localStorage.getItem('dme-net-proxy')>0),'"Use the second address" switches to the forwarder');
 mode.nolib=false;await b.close();srv.close()})();
