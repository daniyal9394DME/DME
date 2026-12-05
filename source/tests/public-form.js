const path=require('path'),fs=require('fs'),{execFileSync}=require('child_process');const N=path.join(__dirname,'node_modules')+'/';const FIX=path.join(__dirname,'fixtures')+'/';const OUT=path.join(__dirname,'out')+'/';fs.mkdirSync(OUT,{recursive:true});
/* The public observership form (?obs=1) on the live page, with Supabase replaced by a stand-in that runs the real
   database function in a local Postgres (PGURL, e.g. postgresql://postgres@/pilot?host=/tmp&port=5433, loaded with
   source/sql/02_pilot_setup.sql). Skipped when PGURL is not set. */
const PG=process.env.PGURL;if(!PG){console.log('skipped: set PGURL to a test database loaded with 02_pilot_setup.sql');process.exit(0)}
const sql=(q,p)=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-v','p='+(p||''),'-f','-'],{encoding:'utf8',input:q+';'}).trim();
const {chromium}=require('playwright');
(async()=>{const site=path.join(OUT,'site');fs.mkdirSync(site,{recursive:true});fs.copyFileSync(path.join(__dirname,'..','..','index.html'),path.join(site,'index.html'));
 fs.writeFileSync(path.join(site,'config.js'),'window.DME_SUPABASE={url:"https://test.supabase.co",anonKey:"test-anon"};');
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:420,height:900},acceptDownloads:true});
 const R={'supabase-js@2.117.3/dist/umd/supabase.js':'@supabase/supabase-js/dist/umd/supabase.js','qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
 for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
 await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
 const uploads=[];let sent=null;
 await ctx.route('https://test.supabase.co/**',async r=>{const u=new URL(r.request().url()),m=r.request().method();
  if(m==='OPTIONS')return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
  const H={'content-type':'application/json','access-control-allow-origin':'*'};
  if(u.pathname==='/rest/v1/rpc/dme_public_form'){const q=JSON.parse(r.request().postData());return r.fulfill({status:200,headers:H,body:sql(`select dme_public_form('${q.p_kind}','${q.p_id}')`)})}
  if(u.pathname==='/rest/v1/rpc/dme_fb_track')return r.fulfill({status:200,headers:H,body:sql("select to_jsonb(dme_fb_track((:'p'::jsonb)->>'p_id'))",r.request().postData())});
  if(u.pathname==='/rest/v1/rpc/dme_submit_fb2')return r.fulfill({status:200,headers:H,body:sql("select dme_submit_fb2(x->>'p_id',x->'p_answers',x->>'p_mobile',coalesce((x->>'p_force')::boolean,false)) from (select :'p'::jsonb x) s",r.request().postData())});
  if(u.pathname==='/rest/v1/rpc/dme_public_lists')return r.fulfill({status:200,headers:H,body:sql('select dme_public_lists()')||'{}'});
  if(u.pathname==='/rest/v1/rpc/dme_submit_obs'){sent=JSON.parse(r.request().postData()).p;return r.fulfill({status:200,headers:H,body:sql("select dme_submit_obs(:'p'::jsonb)",JSON.stringify(sent))})}
  if(u.pathname.startsWith('/storage/v1/object/dme-uploads/')){const k=decodeURIComponent(u.pathname.slice('/storage/v1/object/dme-uploads/'.length));uploads.push(k);return r.fulfill({status:200,headers:H,body:JSON.stringify({Key:'dme-uploads/'+k,Id:'x'})})}
  return r.fulfill({status:200,headers:H,body:'{}'})});
 const p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
 const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
 sql("delete from dme_records where coll='visitors' and data->>'cnic' in ('37405-1234599-9','37405-1234598-8')");
 await p.goto('file://'+site+'/index.html?obs=1');await p.waitForTimeout(2500);
 expect(await p.$('#obsform')!==null,'form opens');
 const fill=async(o)=>{await p.selectOption('#obsform [name=title]','Mr.');await p.fill('#obsform [name=name]',o.n);await p.fill('#obsform [name=father]','Tariq Mahmood');await p.selectOption('#obsform [name=gender]','Male');await p.fill('#obsform [name=cnic]',o.c);await p.fill('#obsform [name=mobile]','03001112233');await p.fill('#obsform [name=email]','u@example.com');
  await p.selectOption('#obsform [name=cat]',{index:3});await p.fill('#obsform [name=degree]','BS Cardiology Technology');await p.fill('#obsform [name=inst]','Pak Austria Institute');await p.fill('#obsform [name=yearStudy]','3rd year');await p.fill('#obsform [name=status2]','6th semester');await p.selectOption('#obsform [name=unit]',{index:2});await p.selectOption('#obsform [name=blocks]','2');await p.fill('#obsform [name=reason]','Hands-on observation of cath lab procedures.');
  await p.setInputFiles('#obsform [name=photoDoc]',FIX+'blank.jpg');await p.setInputFiles('#obsform [name=cnicDoc]',FIX+'blank.jpg');await p.check('#op-decl')};
 await fill({n:'Usman Khalid',c:'3740512345999'});
 await p.click('[data-act="op-submit"]');await p.waitForTimeout(200);expect(/studying or working/.test(await p.$eval('#operr',e=>e.textContent)),'asks whether attached to an institute');
 await p.selectOption('#obsform [name=attached]','1');expect(await p.isVisible('#obsform [name=letterDoc]')&&!(await p.isVisible('#obsform [name=degreeDoc]')),'attached: ID card and letter boxes');
 await p.setInputFiles('#obsform [name=idcardDoc]',FIX+'blank.jpg');await p.click('[data-act="op-submit"]');await p.waitForTimeout(200);expect(/letter from your institute/.test(await p.$eval('#operr',e=>e.textContent)),'letter required when attached');
 await p.setInputFiles('#obsform [name=letterDoc]',FIX+'blank.jpg');await p.emulateMedia({colorScheme:'dark'});await (await p.$('#op-decl')).scrollIntoViewIfNeeded();await p.screenshot({path:OUT+'public-form-docs.png'});await p.emulateMedia({colorScheme:'light'});
 const [dl]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.click('[data-act="op-submit"]')]);
 expect(/^Observership application - /.test(dl.suggestedFilename()),'applicant gets the application form only: '+dl.suggestedFilename());await p.waitForTimeout(600);
 const done=await p.evaluate(()=>document.querySelector('main').innerText);expect(/You will be given the fee challan|you will be given the fee challan/i.test(done)&&!/challan \(PDF\)/i.test(done)&&!(await p.$('[data-act="op-challan"]')),'done page: no challan download, explains the office hands it over');
 await p.screenshot({path:OUT+'public-done.png',fullPage:true});
 expect(uploads.some(k=>/\/photo\./.test(k))&&uploads.some(k=>/\/idcard\./.test(k))&&uploads.some(k=>/\/letter\./.test(k))&&uploads.some(k=>/\/cnic\./.test(k)),'uploads: '+uploads.map(k=>k.split('/').pop()).join(', '));
 const row=JSON.parse(sql("select data from dme_records where coll='visitors' and data->>'cnic'='37405-1234599-9'")||'null');
 expect(row&&row.attached===true&&row.docs.photo&&row.docs.letter&&row.docs.idcard&&!row.docs.degree&&row.fees[0].status==='unpaid'&&!row.fees[0].issued,'saved in the database: '+JSON.stringify(row&&{docs:Object.keys(row.docs),attached:row.attached,fee:row.fees[0]}));
 // not attached: degree instead
 await p.goto('file://'+site+'/index.html?obs=1');await p.waitForTimeout(2000);await fill({n:'Sara Malik',c:'3740512345988'});await p.selectOption('#obsform [name=attached]','0');
 await p.selectOption('#obsform [name=unit]','__other');expect(await p.isVisible('#obsform [name=unitOther]'),'department "Other": a box to write it appears');
 await p.click('[data-act="op-submit"]');await p.waitForTimeout(200);expect(/Write the name of the department/.test(await p.$eval('#operr',e=>e.textContent)),'"Other" needs the department written');
 await p.fill('#obsform [name=unitOther]','Vascular Surgery');
 await p.click('[data-act="op-submit"]');await p.waitForTimeout(200);expect(/Attach your degree/.test(await p.$eval('#operr',e=>e.textContent)),'degree required when not attached');
 await p.setInputFiles('#obsform [name=degreeDoc]',FIX+'blank.jpg');await Promise.all([p.waitForEvent('download',{timeout:30000}),p.click('[data-act="op-submit"]')]);await p.waitForTimeout(500);
 const row2=JSON.parse(sql("select data from dme_records where coll='visitors' and data->>'cnic'='37405-1234598-8'")||'null');expect(row2&&row2.attached===false&&row2.docs.degree&&!row2.docs.letter,'not attached: degree saved');
 expect(row2&&row2.unit==='Vascular Surgery','"Other" department saved as written: '+(row2&&row2.unit));
 /* workshop registration link: seats filled, closes when full, closing date (08_ws_reg_close.sql) */
 const wsrow=(extra)=>sql(`delete from dme_records where coll='workshops' and id='WTP';insert into dme_records(coll,id,ord,data) values('workshops','WTP',0,'${JSON.stringify({id:'WTP',title:'Test workshop',month:'2099-01',date:'2099-01-20',venue:'RIC',seats:3,fee:0,payMode:'free',regOpen:true,stage:4,rgq:[{id:'name',t:'Full name',type:'text',req:true}],regs:[],...extra})}'::jsonb)`);
 const conf=n=>Array.from({length:n},(_,i)=>({id:'R'+i,at:'2026-01-01T00:00:00Z',a:{name:'T'+i},status:'Confirmed'}));
 wsrow({regs:conf(1),regClose:'2099-01-10T17:00'});await p.goto('file://'+site+'/index.html?reg=WTP');await p.waitForTimeout(2000);
 const sb=await p.$eval('.seatbox',e=>e.textContent).catch(()=>'');expect(/1 of 3 seats filled/.test(sb)&&/2 seats left/.test(sb)&&/closes on/.test(sb),'workshop link: 1 of 3 seats filled, closing date shown');
 wsrow({regs:conf(3)});await p.goto('file://'+site+'/index.html?reg=WTP');await p.waitForTimeout(2000);
 expect(/All 3 seats are filled/.test(await p.textContent('body'))&&!(await p.$('#rgform')),'workshop link: closed when full');
 wsrow({regClose:'2000-01-01T09:00'});await p.goto('file://'+site+'/index.html?reg=WTP');await p.waitForTimeout(2000);
 expect(/Registration closed on/.test(await p.textContent('body')),'workshop link: closed after the closing date');
 /* workshop feedback: who has sent it (16_ws_fb_who.sql); answers stay anonymous */
 wsrow({stage:5,fbOpen:true,fbq:[{k:'cm',t:'Comments',type:'para',req:true}],regs:[{id:'G1',at:'2026-01-01T00:00:00Z',status:'Confirmed',a:{name:'Hamza Tariq',mobile:'0321-1110003'}},{id:'G2',at:'2026-01-01T00:00:00Z',status:'Confirmed',a:{name:'Ayesha Noor',mobile:'03121110006'}}]});
 await p.goto('file://'+site+'/index.html?fb=WTP');await p.waitForTimeout(2000);
 expect(await p.isVisible('#fbform [name="fb-whomob"]'),'feedback form: asks for the registered mobile number');
 await p.fill('#fbform [name="fb-cm"]','Very useful.');await p.fill('#fbform [name="fb-whomob"]','03009999999');await p.click('[data-act="pub-fb"]');await p.waitForTimeout(500);
 expect(/not on the registration list/.test(await p.$eval('#fberr',e=>e.textContent)),'feedback: a number not on the list is questioned by the database');
 await p.fill('#fbform [name="fb-whomob"]','03211110003');await p.click('[data-act="pub-fb"]');await p.waitForTimeout(800);
 expect(/Thank you/.test(await p.textContent('main')),'feedback: a registered number is accepted');
 const fw=JSON.parse(sql("select data from dme_records where coll='workshops' and id='WTP'"));
 expect(fw.regs[0].fbDone===true&&!fw.regs[1].fbDone&&fw.fbResp.length===1&&/^\d{4}-\d{2}-\d{2}$/.test(fw.fbResp[0].at)&&!JSON.stringify(fw.fbResp).includes('1110003'),'feedback: registration ticked; answers saved with the date only and no number: '+JSON.stringify(fw.fbResp));
 await p.goto('file://'+site+'/index.html?fb=WTP');await p.waitForTimeout(2000);await p.fill('#fbform [name="fb-cm"]','Again.');await p.fill('#fbform [name="fb-whomob"]','+923211110003');await p.click('[data-act="pub-fb"]');await p.waitForTimeout(800);
 expect(/already been received/.test(await p.$eval('#fberr',e=>e.textContent)),'feedback: one response per registered number');
 wsrow({stage:5,fbOpen:true,fbq:[{k:'cm',t:'Comments',type:'para',req:true}],regs:[]});await p.goto('file://'+site+'/index.html?fb=WTP');await p.waitForTimeout(2000);
 expect(!(await p.$('#fbform [name="fb-whomob"]')),'feedback: no registrations, no mobile box (as before)');
 sql("delete from dme_records where coll='workshops' and id='WTP'");
 await b.close()})();
