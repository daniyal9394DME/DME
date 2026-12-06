const path=require('path'),fs=require('fs'),{execFileSync}=require('child_process');const N=path.join(__dirname,'node_modules')+'/';const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Second address (p80, net.js, register.html, check.html): when the network blocks Supabase, the live page, the PGT
   registration page and the check page use the Cloudflare forwarder instead, remember it for an hour, and keep working
   when the forwarder is down but Supabase answers. Supabase is replaced by a stand-in that runs the real database
   functions in a local Postgres (PGURL). Skipped when PGURL is not set. */
const PG=process.env.PGURL;if(!PG){console.log('skipped: set PGURL to a test database loaded with 02_pilot_setup.sql');process.exit(0)}
const sql=(q,p)=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-v','p='+(p||''),'-f','-'],{encoding:'utf8',input:q+';'}).trim();
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const site=path.join(OUT,'site-net');fs.mkdirSync(site,{recursive:true});const ROOT=path.join(__dirname,'..','..');
 for(const f of ['index.html','register.html','check.html'])fs.copyFileSync(path.join(ROOT,f),path.join(site,f));
 fs.writeFileSync(path.join(site,'config.js'),'window.DME_SUPABASE={url:"https://test.supabase.co",anonKey:"test-anon"};');
 fs.writeFileSync(path.join(site,'net.js'),'window.DME_PROXY="https://dme-proxy.example.workers.dev/";');
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:420,height:900},acceptDownloads:true});
 const R={'supabase-js@2.117.3/dist/umd/supabase.js':'@supabase/supabase-js/dist/umd/supabase.js','qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
 for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
 await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
 let block={direct:true,proxy:false};const hits={direct:0,proxy:0};
 const answer=r=>{const u=new URL(r.request().url()),m=r.request().method(),H={'content-type':'application/json','access-control-allow-origin':'*'},body=r.request().postData()||'{}';
  if(m==='OPTIONS')return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
  const fn=u.pathname.replace('/rest/v1/rpc/','');
  if(fn==='dme_public_form'){const q=JSON.parse(body);return r.fulfill({status:200,headers:H,body:sql(`select dme_public_form('${q.p_kind}','${q.p_id}')`)})}
  if(fn==='dme_public_lists')return r.fulfill({status:200,headers:H,body:sql('select dme_public_lists()')||'{}'});
  if(fn==='dme_fb_track')return r.fulfill({status:200,headers:H,body:sql("select to_jsonb(dme_fb_track((:'p'::jsonb)->>'p_id'))",body)});
  if(fn==='dme_submit_fb2')return r.fulfill({status:200,headers:H,body:sql("select dme_submit_fb2(x->>'p_id',x->'p_answers',x->>'p_mobile',coalesce((x->>'p_force')::boolean,false)) from (select :'p'::jsonb x) s",body)});
  return r.fulfill({status:200,headers:H,body:'{}'})};
 await ctx.route('https://test.supabase.co/**',r=>{hits.direct++;return block.direct?r.abort('internetdisconnected'):answer(r)});
 await ctx.route('https://dme-proxy.example.workers.dev/**',r=>{hits.proxy++;return block.proxy?r.abort('internetdisconnected'):answer(r)});
 const p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
 const ws=extra=>sql(`delete from dme_records where coll='workshops' and id='WNT';insert into dme_records(coll,id,ord,data) values('workshops','WNT',0,'${JSON.stringify({id:'WNT',title:'Net test workshop',month:'2099-01',date:'2099-01-20',venue:'RIC',seats:3,fee:0,payMode:'free',stage:5,fbOpen:true,fbq:[{k:'cm',t:'Comments',type:'para',req:true}],regs:[{id:'N1',at:'2026-01-01T00:00:00Z',status:'Confirmed',a:{name:'Test Person',mobile:'03211110003'}}],...extra})}'::jsonb)`);
 // 1. Supabase blocked: the feedback form loads and is sent through the second address
 ws({});await p.goto('file://'+site+'/index.html?fb=WNT');await p.waitForTimeout(3500);
 expect(await p.$('#fbform')!==null,'Supabase blocked: the feedback form opens through the second address');
 expect(hits.proxy>0,'requests went to the second address ('+hits.proxy+')');
 await p.fill('#fbform [name="fb-cm"]','Sent over a blocked network.');await p.fill('#fbform [name="fb-whomob"]','03211110003');await p.click('[data-act="pub-fb"]');await p.waitForTimeout(1500);
 expect(/Thank you/.test(await p.textContent('main')),'feedback sent through the second address');
 expect(JSON.parse(sql("select data from dme_records where coll='workshops' and id='WNT'")).regs[0].fbDone===true,'saved in the database');
 expect(await p.evaluate(()=>+localStorage.getItem('dme-net-proxy')>0),'the device remembers to use the second address');
 // 2. remembered: the next visit goes to the second address first (no wait for Supabase)
 hits.direct=0;hits.proxy=0;await p.goto('file://'+site+'/index.html?fb=WNT');await p.waitForTimeout(2000);
 expect(await p.$('#fbform')!==null&&hits.direct===0,'next visit: straight to the second address');
 // 3. back on a network where Supabase works and the forwarder is down: Supabase directly again
 block={direct:false,proxy:true};hits.direct=0;await p.goto('file://'+site+'/index.html?fb=WNT');await p.waitForTimeout(2500);
 expect(await p.$('#fbform')!==null&&hits.direct>0,'forwarder down, Supabase works: the form opens directly');
 expect(await p.evaluate(()=>!localStorage.getItem('dme-net-proxy')),'…and the device goes back to Supabase directly');
 // 4. PGT registration page and check page, Supabase blocked
 block={direct:true,proxy:false};hits.proxy=0;await p.goto('file://'+site+'/register.html');await p.waitForTimeout(3500);
 {const t=await p.evaluate(()=>document.body.innerText);expect(hits.proxy>0&&!/Could not connect/i.test(t),'PGT registration page: loads through the second address ('+hits.proxy+(hits.proxy?'':' '+t.slice(0,200).replace(/\s+/g,' '))+')')}
 await p.goto('file://'+site+'/check.html');await p.waitForTimeout(3500);const ck=await p.textContent('body');
 expect(/Second address \(net\.js\)/.test(ck)&&/works: the app will use it on this network/.test(ck),'check page: reports Supabase blocked and the second address working');
 await p.screenshot({path:OUT+'net-check.png',fullPage:true});
 block={direct:false,proxy:false};await p.goto('file://'+site+'/check.html');await p.waitForTimeout(3500);
 expect(/works too/.test(await p.textContent('body')),'check page on a normal network: tests the second address too');
 sql("delete from dme_records where coll='workshops' and id='WNT'");
 await b.close()})();
