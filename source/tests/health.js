const path=require('path'),{execFileSync}=require('child_process');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';require('fs').mkdirSync(OUT,{recursive:true});
/* Settings → Data and backup: health check (every record and page), problems log (saved, counted, copy for Claude,
   marked fixed, on the dashboard), storage used (records breakdown; database and file sizes from dme_usage()). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const PG=process.env.PGURL;
if(PG){const sql=q=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-f','-'],{encoding:'utf8',input:q+';'}).trim();
 const uid='11111111-1111-1111-1111-111111111111';
 sql(`insert into dme_staff(email,name,role,active,uid) values('usage-test@example.org','Test','Editor',true,'${uid}') on conflict(email) do update set uid='${uid}',active=true`);
 sql(`insert into storage.objects(bucket_id,name,metadata) values('dme-uploads','pgt/x/a.jpg','{"size":2048}'),('dme-uploads','obs/y/b.pdf','{"size":4096}')`);
 const asStaff=`set request.jwt.claims='{"email":"usage-test@example.org"}';set request.jwt.claim.sub='${uid}';`;
 const u=JSON.parse(sql(asStaff+'select public.dme_usage()'));
 expect(u.db_bytes>0&&u.files_bytes===6144&&u.files===2&&u.by_folder.pgt===2048&&u.by_folder.obs===4096,'db: sizes of the database and uploaded files: '+JSON.stringify({files:u.files,bytes:u.files_bytes,by:u.by_folder}));
 const anon=JSON.parse(sql('select public.dme_usage()'));expect(anon.error==='not_staff','db: not shown to anyone who is not DME&T staff');
 sql(`delete from storage.objects where name in ('pgt/x/a.jpg','obs/y/b.pdf');delete from dme_staff where email='usage-test@example.org'`)}else console.log('database part skipped: set PGURL (see public-form.js)');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1366,height:900},permissions:['clipboard-read','clipboard-write']});
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));
await d.goto(U);await d.waitForTimeout(1500);
await d.goto(U+'#settings');await d.waitForTimeout(400);await d.click('main .st-tab[data-sttab="data"]');await d.waitForTimeout(150);
const ids=await d.$$eval('main .st-grp:not([hidden]) > .panel',a=>a.map(x=>x.id));
expect(['set-health','set-problems','set-usage'].every(i=>ids.includes(i)),'Data and backup has Health check, Problems and Storage used');
// health check: all fine
await d.click('[data-act="hc-run"]');await d.waitForFunction(()=>UI.hc&&!UI.hc.running&&UI.hc.at,null,{timeout:60000});await d.waitForTimeout(200);
const n=await d.evaluate(()=>UI.hc.total);expect(n>300&&/All \d+ pages showed correctly/.test(await d.textContent('#set-health')),'health check: all '+n+' pages fine');
// a broken record: found, listed, logged
await d.evaluate(()=>{const p=DB.pgts[2];window.__v=vPgt;vPgt=function(){if(route.id===p.id)throw new Error('test broken record');return window.__v()}});
await d.click('[data-act="hc-run"]');await d.waitForFunction(()=>UI.hc&&!UI.hc.running&&UI.hc.at&&UI.hc.bad.length,null,{timeout:60000});await d.waitForTimeout(200);
const hc=await d.textContent('#set-health');expect(/1 of \d+ pages had a problem/.test(hc)&&/test broken record/.test(hc),'health check finds the broken record');
expect(await d.evaluate(()=>(DB.errs||[]).some(r=>/test broken record/.test(r.why)&&r.kind==='Health check')),'saved in the problems log');
// a page that fails while someone opens it: saved, counted once per 10 minutes
const pid=await d.evaluate(()=>DB.pgts[2].id);await d.goto(U+'#pgt-'+pid);await d.waitForTimeout(300);
expect(/could not be shown/.test(await d.textContent('main')),'the page opens with the note');
expect(await d.evaluate(()=>(DB.errs||[]).filter(r=>/test broken record/.test(r.why)).length)>=1,'page failure saved');
await d.evaluate(()=>{vPgt=window.__v});
await d.goto(U+'#overview');await d.waitForTimeout(400);expect(/problems? recorded in the app/i.test(await d.textContent('main')),'dashboard tells the Director');
await d.goto(U+'#settings');await d.waitForTimeout(300);await d.click('main .st-tab[data-sttab="data"]');await d.waitForTimeout(100);
expect(/test broken record/.test(await d.textContent('#set-problems')),'Problems list shows it');
await d.click('[data-act="err-copy"]');await d.waitForTimeout(300);
expect(/test broken record/.test(await d.evaluate(()=>navigator.clipboard.readText())),'"Copy for Claude" copies the details');
await d.click('[data-act="err-clear"]');await d.click('[data-act="err-clear"]');await d.waitForTimeout(300);
expect(/No problems recorded/.test(await d.textContent('#set-problems')),'marked as fixed');
// storage used
const us=await d.textContent('#set-usage');expect(/PGT records/.test(us)&&/Audit log|Workshops/.test(us)&&/show in the live app/.test(us),'storage used: records breakdown (sizes from Supabase in the live app)');
await d.screenshot({path:OUT+'health.png',fullPage:true});
await b.close()})();
