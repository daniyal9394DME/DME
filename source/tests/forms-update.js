const path=require('path'),fs=require('fs'),{execFileSync}=require('child_process');const N=path.join(__dirname,'node_modules')+'/';const FIX=path.join(__dirname,'fixtures')+'/';const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* Forms update (p72, 11_forms_update.sql).
   Part 1 (prototype): a rotating trainee without a movement order is flagged on the list, the profile, the dashboard
   and under the bell; staff upload it later, or mark the original received on paper, or ask on WhatsApp; trainees added
   by hand are followed up too.
   Part 2 (live page against the real database functions, needs PGURL as public-form.js): the rotation form sends without
   a movement order; on the workshop form a PGT at RIC must pick their name from the list (typed names refused, also by
   the database), and everyone else fills in the form as before. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
const R={'supabase-js@2.117.3/dist/umd/supabase.js':'@supabase/supabase-js/dist/umd/supabase.js','qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
const mk=async(o)=>{const ctx=await b.newContext({viewport:{width:1300,height:900},...o});for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));return ctx};
/* ---------- part 1: prototype, staff side ---------- */
{const ctx=await mk({});const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').slice(0,300)));
 await d.goto('file://'+path.join(__dirname,'..','dist','ric-dme-office.html'));await d.waitForTimeout(1200);
 const ids=await d.evaluate(()=>{const t=iso(TODAY),add=n=>{const x=new Date(TODAY);x.setDate(x.getDate()+n);return iso(x)};DB.visitors=DB.visitors||[];
  const base={kind:"rot",inst:"Test Teaching Hospital",program:"FCPS",spec:"General Surgery",year:"3",unit:"Cardiac Surgery",sup:"",cnic:"",pmdc:"",mobile:"0300-1234567",email:"",letter:"",notes:"",att:{},src:"form",checked:false};
  DB.visitors.push({...base,id:"VMO1",name:"Faraz Testname",start:add(-9),end:add(50),regAt:new Date(Date.now()-10*864e5).toISOString(),docs:{}},
   {...base,id:"VMO2",name:"Hina Testname",start:add(-3),end:add(60),regAt:new Date(Date.now()-4*864e5).toISOString(),docs:{movement:"rotating/x/movement.jpg"}},
   {...base,id:"VMO3",name:"Old Byhand",src:undefined,start:add(-5),end:add(30),docs:undefined});persist();render();return true});
 await d.evaluate(()=>{location.hash='#rotating'});await d.waitForTimeout(500);
 const rowTxt=async id=>d.$eval(`td a[href="#rot-${id}"]`,a=>a.closest('td').textContent);
 expect(/No movement order/.test(await rowTxt('VMO1')),'list: trainee without a movement order is labelled');
 expect(!/No movement order/.test(await rowTxt('VMO2')),'list: trainee with one uploaded is not');
 expect(!/No movement order/.test(await rowTxt('VMO3')),'list: older records added by hand are not followed up');
 expect(/1 rotating trainee without a movement order/.test(await d.textContent('main')),'list: note at the top');
 await d.evaluate(()=>{location.hash='#overview'});await d.waitForTimeout(400);
 expect(/rotating trainee without a movement order/i.test(await d.textContent('main')),'dashboard: needs attention');
 const nt=await d.evaluate(()=>ntList().filter(x=>x.kind==='rot_mo').map(x=>x.nid));
 expect(nt.length===1&&/^rot_mo:VMO1:/.test(nt[0]),'bell: a reminder for the missing movement order '+JSON.stringify(nt));
 await d.evaluate(()=>{location.hash='#rot-VMO1'});await d.waitForTimeout(400);
 expect(/Movement order not received yet/.test(await d.textContent('main')),'profile: says the movement order is not in yet');
 await d.evaluate(()=>{window.__wa=null;window.open=u=>{window.__wa=u}});await d.click('[data-act="romo-wa"]');await d.waitForTimeout(200);
 const wa=await d.evaluate(()=>window.__wa);expect(/^https:\/\/wa\.me\/923001234567\?text=/.test(wa||'')&&/movement%20order/.test(wa),'Ask on WhatsApp: message to the trainee');
 expect(/Asked on WhatsApp/.test(await d.textContent('main')),'the request is noted');
 await d.setInputFiles('input[data-romo="VMO1"]',FIX+'blank.jpg');await d.waitForTimeout(400);
 expect(await d.evaluate(()=>{const v=DB.visitors.find(x=>x.id==='VMO1');return !!(v.docs.movement&&v.moAt&&v.moAt.by)}),'staff upload the movement order later');
 expect(!/Movement order not received yet/.test(await d.textContent('main'))&&/Movement order uploaded by/.test(await d.textContent('main')),'profile: flag gone, upload noted');
 expect(await d.evaluate(()=>ntList().filter(x=>x.kind==='rot_mo').length===0&&rotMoList().length===0),'reminders stop once it is in');
 // received on paper, and undo
 await d.evaluate(()=>{const v=DB.visitors.find(x=>x.id==='VMO1');delete v.docs.movement;delete v.moAt;render()});await d.waitForTimeout(200);
 await d.click('[data-act="romo-paper"]');await d.waitForTimeout(200);expect(/received on paper/.test(await d.textContent('main')),'original received on paper');
 expect(await d.evaluate(()=>rotMoList().length===0),'no reminder after the original is received');
 await d.click('[data-act="romo-unpaper"]');await d.waitForTimeout(200);expect(await d.evaluate(()=>rotMoList().length===1),'undo brings the reminder back');
 // settings: in the app only
 expect(await d.evaluate(()=>/In the app only/.test(notifPanel())),'notification settings: movement order reminder is in the app only');
 // added by hand from now on: followed up
 await d.evaluate(()=>{location.hash='#rotating'});await d.waitForTimeout(300);await d.click('[data-act="rot-add"]');await d.waitForTimeout(300);
 const n0=await d.evaluate(()=>DB.visitors.length);
 await d.evaluate(()=>{const f=document.getElementById('sheetform'),s=(n,v)=>{const e=f.querySelector(`[name="${n}"]`);if(e){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}};
  s('name','Byhand Newtrainee');s('inst','Test Hospital');s('spec','General Surgery');s('mobile','0300-7654321');s('cnic','37405-1111111-1');const x=new Date(TODAY);x.setDate(x.getDate()+30);s('end',iso(x))});
 await d.click('.sheet footer [data-act="save"]');await d.waitForTimeout(300);
 const nv=await d.evaluate(n0=>{const v=DB.visitors[DB.visitors.length-1];return DB.visitors.length>n0?{n:v.name,ask:!!v.moAsk,missing:rotMoMissing(v)}:{err:document.getElementById('sheeterr')&&document.getElementById('sheeterr').textContent}},n0);
 expect(nv.ask&&nv.missing,'a trainee added by hand from now on is followed up: '+JSON.stringify(nv));
 await ctx.close()}
/* ---------- part 2: live page, real database functions ---------- */
const PG=process.env.PGURL;if(!PG){console.log('database part skipped: set PGURL (see public-form.js)');await b.close();return}
const sql=(q,p)=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-v','p='+(p||''),'-f','-'],{encoding:'utf8',input:q+';'}).trim();
const site=path.join(OUT,'site');fs.mkdirSync(site,{recursive:true});fs.copyFileSync(path.join(__dirname,'..','..','index.html'),path.join(site,'index.html'));
fs.writeFileSync(path.join(site,'config.js'),'window.DME_SUPABASE={url:"https://test.supabase.co",anonKey:"test-anon"};');
const ctx=await mk({viewport:{width:420,height:900}});const uploads=[];
await ctx.route('https://test.supabase.co/**',async r=>{const u=new URL(r.request().url()),m=r.request().method();
 if(m==='OPTIONS')return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
 const H={'content-type':'application/json','access-control-allow-origin':'*'},body=()=>JSON.parse(r.request().postData()||'{}');
 if(u.pathname==='/rest/v1/rpc/dme_public_form'){const q=body();return r.fulfill({status:200,headers:H,body:sql(`select dme_public_form('${q.p_kind}','${q.p_id}')`)})}
 if(u.pathname==='/rest/v1/rpc/dme_public_lists')return r.fulfill({status:200,headers:H,body:sql('select dme_public_lists()')||'{}'});
 if(u.pathname==='/rest/v1/rpc/dme_ws_pgts')return r.fulfill({status:200,headers:H,body:sql(`select dme_ws_pgts('${body().p_id}')`)});
 if(u.pathname==='/rest/v1/rpc/dme_submit_rot')return r.fulfill({status:200,headers:H,body:sql("select dme_submit_rot(:'p'::jsonb)",JSON.stringify(body().p))});
 if(u.pathname==='/rest/v1/rpc/dme_submit_reg'){const q=body();return r.fulfill({status:200,headers:H,body:sql(`select dme_submit_reg('${q.p_id}',:'p'::jsonb,null,null)`,JSON.stringify(q.p_answers))})}
 if(u.pathname.startsWith('/storage/v1/object/dme-uploads/')){const k=decodeURIComponent(u.pathname.slice('/storage/v1/object/dme-uploads/'.length));uploads.push(k);return r.fulfill({status:200,headers:H,body:JSON.stringify({Key:'dme-uploads/'+k,Id:'x'})})}
 return r.fulfill({status:200,headers:H,body:'{}'})});
const p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
// rotation form without a movement order
sql("delete from dme_records where coll='visitors' and data->>'cnic'='37405-7777777-7'");
await p.goto('file://'+site+'/index.html?rot=1');await p.waitForTimeout(2500);
expect(!(await p.$eval('#rotform [name=movement]',e=>e.closest('label').querySelector('.req'))),'rotation form: movement order not marked required');
const F=(n,v)=>p.fill(`#rotform [name=${n}]`,v);
await F('name','Bilal Testcase');await F('cnic','3740577777777');await F('mobile','03001112223');await F('inst','Test Teaching Hospital');await p.selectOption('#rotform [name=program]',{index:1});await F('spec','General Surgery');
await p.selectOption('#rotform [name=unit]',{index:1});await F('start','2099-02-01');await F('end','2099-03-31');await p.check('#rp-decl');
await p.click('[data-act="rp-submit"]');await p.waitForTimeout(1500);
const done=await p.textContent('main');expect(/Registration received/.test(done)&&/send a photo of it to the DME&T office/.test(done),'rotation form: sent without a movement order; told to send it when it comes');
const vr=JSON.parse(sql("select data from dme_records where coll='visitors' and data->>'cnic'='37405-7777777-7'")||'null');
expect(vr&&vr.src==='form'&&!(vr.docs&&vr.docs.movement),'database: rotation saved, no movement order yet '+JSON.stringify(vr&&vr.docs));
expect(JSON.parse(sql(`select dme_submit_rot('{"name":"Bad Path","inst":"X","unit":"Y","start":"2099-02-01","end":"2099-02-20","docs":{"movement":"elsewhere/a.jpg"}}'::jsonb)`)).error==='invalid','database: a movement order outside the rotation folder is still refused');
sql("delete from dme_records where coll='visitors' and data->>'cnic'='37405-7777777-7'");
// workshop form: a made-up PGT on the register, the app's own questions
const proto=await ctx.newPage();await proto.goto('file://'+path.join(__dirname,'..','dist','ric-dme-office.html'));await proto.waitForTimeout(1000);const rgq=await proto.evaluate(()=>JSON.stringify(defRgQ()));await proto.close();
sql("delete from dme_records where coll='pgts' and id='PTX1'");
sql(`insert into dme_records(coll,id,ord,data) values('pgts','PTX1',0,'${JSON.stringify({id:'PTX1',name:'Zara Madeup',spec:'Paediatric Cardiology',program:'FCPS',code:'PGT/24/1/99',reg:'Verified',mobile:'0300-9998887',email:'zara.madeup@example.com',start:'2024-01-01',dur:3})}'::jsonb)`);
const wsrow=()=>sql(`delete from dme_records where coll='workshops' and id='WTQ';insert into dme_records(coll,id,ord,data) values('workshops','WTQ',0,:'p'::jsonb)`,JSON.stringify({id:'WTQ',title:'Test workshop',month:'2099-01',date:'2099-01-20',venue:'RIC',seats:10,fee:0,payMode:'free',regOpen:true,stage:4,rgq:JSON.parse(rgq),regs:[]}));
wsrow();
expect(JSON.parse(sql(`select dme_submit_reg('WTQ','{"name":"Dr. Typed Name","ispgt":"Yes","mobile":"0300-1231231"}'::jsonb)`)).error==='pick_pgt','database: "PGT: Yes" without a name from the list is refused');
await p.goto('file://'+site+'/index.html?reg=WTQ');await p.waitForTimeout(2500);
await p.click('#rgform label:has([name="rg-atric"][value="At RIC"])');await p.waitForTimeout(200);
expect(await p.isVisible('#rgform .wspick')&&/Are you a postgraduate trainee \(PGT\) at RIC\?/.test(await p.textContent('#rgform .wspick')),'workshop form: At RIC asks "Are you a PGT at RIC?"');
expect(!(await p.isVisible('#rg-pgtpick')),'the name list shows only after Yes');
await p.click('[data-act="pub-reg"]');await p.waitForTimeout(200);expect(/Are you a postgraduate trainee/.test(await p.textContent('#rgerr')),'must answer the PGT question');
await p.check('#rgform [name="rg-ispgt"][value="Yes"]');await p.waitForTimeout(200);
expect(await p.isVisible('#rg-pgtpick')&&await p.$eval('#rgform [name="rg-name"]',e=>e.readOnly),'Yes: pick from the list; the name box cannot be typed in');
await p.click('[data-act="pub-reg"]');await p.waitForTimeout(200);expect(/Pick your name from the list/.test(await p.textContent('#rgerr')),'Yes without a name picked: not sent');
const label=await p.$eval('#rg-pgtlist option',o=>o.value);expect(/Zara Madeup/.test(label),'the list has the PGTs on the register: '+label);
await p.fill('#rg-pgtpick',label);await p.waitForTimeout(400);
expect(await p.$eval('#rgform [name="rg-name"]',e=>e.value)==='Dr. Zara Madeup'&&await p.$eval('#rgform [name="rg-name"]',e=>e.readOnly),'picked: name filled from the register and kept as it is');
expect(!(await p.textContent('#rgerr')),'the earlier "pick your name" message clears');
await p.screenshot({path:OUT+'ws-pgt-pick.png',fullPage:true});
// answer whatever else the form still asks
await p.evaluate(()=>{const fm=document.getElementById('rgform');fm.querySelectorAll('input[type=checkbox][name^="rg-decl"]').forEach(c=>{c.checked=true});
 fm.querySelectorAll('select').forEach(s=>{if(s.offsetParent&&!s.value&&s.options.length>1){s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}))}})});
await p.click('[data-act="pub-reg"]');await p.waitForTimeout(1500);
const err=await p.textContent('#rgerr').catch(()=>'');
const wq=JSON.parse(sql("select data from dme_records where coll='workshops' and id='WTQ'"));const rg=(wq.regs||[])[0];
expect(rg&&rg.pid==='PTX1'&&rg.a.name==='Dr. Zara Madeup'&&rg.a.mobile==='0300-9998887'&&!('ispgt' in rg.a),'registered and linked to the PGT on the register '+JSON.stringify(rg?{pid:rg.pid,a:rg.a}:err));
// someone else at RIC, not a PGT: types their details as before
wsrow();await p.goto('file://'+site+'/index.html?reg=WTQ');await p.waitForTimeout(2500);
await p.click('#rgform label:has([name="rg-atric"][value="At RIC"])');await p.check('#rgform [name="rg-ispgt"][value="No"]');await p.waitForTimeout(200);
expect(!(await p.isVisible('#rg-pgtpick'))&&!(await p.$eval('#rgform [name="rg-name"]',e=>e.readOnly)),'No: the form as before, name typed');
await p.fill('#rgform [name="rg-name"]','Nurse Testperson');await p.fill('#rgform [name="rg-mobile"]','0300-4445556');await p.fill('#rgform [name="rg-email"]','nurse@example.com');
await p.evaluate(()=>{const fm=document.getElementById('rgform');fm.querySelectorAll('input[type=checkbox][name^="rg-decl"]').forEach(c=>{c.checked=true});
 const cat=[...fm.querySelectorAll('[name="rg-cat"]')].find(r=>/Nurse/.test(r.value));if(cat){cat.checked=true;cat.dispatchEvent(new Event('change',{bubbles:true}))}
 fm.querySelectorAll('select').forEach(s=>{if(s.offsetParent&&!s.value&&s.options.length>1){s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}))}})});
await p.click('[data-act="pub-reg"]');await p.waitForTimeout(1500);
const wq2=JSON.parse(sql("select data from dme_records where coll='workshops' and id='WTQ'"));const rg2=(wq2.regs||[])[0];
expect(rg2&&!rg2.pid&&rg2.a.name==='Nurse Testperson','not a PGT: registered with typed details '+JSON.stringify(rg2?rg2.a:await p.textContent('#rgerr').catch(()=>'')));
// another institution: no PGT question
wsrow();await p.goto('file://'+site+'/index.html?reg=WTQ');await p.waitForTimeout(2500);await p.click('#rgform label:has([name="rg-atric"][value="Another institution"])');await p.waitForTimeout(200);
expect(!(await p.isVisible('#rgform .wspick')),'another institution: no PGT question');
sql("delete from dme_records where coll='workshops' and id='WTQ'");sql("delete from dme_records where coll='pgts' and id='PTX1'");
await b.close()})();
