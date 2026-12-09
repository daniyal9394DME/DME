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
  {const fn=u.pathname.split('/').pop(),A={dme_tf_round:"x->>'p_round'",dme_tf_list:"x->>'p_round'",dme_tf_who:"x->>'p_round',x->>'p_code',x->>'p_key'",dme_submit_tf:"x->>'p_round',x->>'p_code',x->>'p_key',x->'p_answers'",dme_sf_round:"x->>'p_round'",dme_sf_list:"x->>'p_round'",dme_sf_who:"x->>'p_round',x->>'p_fid',x->>'p_key'",dme_submit_sf:"x->>'p_round',x->>'p_fid',x->>'p_key',x->>'p_pid',x->'p_answers'",dme_brev_get:"x->>'p_id',x->>'p_key'",dme_wsc_get:"x->>'p_wid',x->>'p_rid',x->>'p_key'",dme_wsc_set:"x->>'p_wid',x->>'p_rid',x->>'p_key',x->>'p_v',x->>'p_note'",dme_ws_poster_get:"x->>'p_wid'",dme_brev_submit:"x->>'p_id',x->>'p_key',x->>'p_by',x->'p_ans'"}[fn];
   if(u.pathname.startsWith('/rest/v1/rpc/')&&A)return r.fulfill({status:200,headers:H,body:sql(`select ${fn}(${A}) from (select :'p'::jsonb x) s`,r.request().postData())})}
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
 wsrow({regs:conf(3),whenFull:'close'});await p.goto('file://'+site+'/index.html?reg=WTP');await p.waitForTimeout(2000);
 expect(/All 3 seats are filled/.test(await p.textContent('body'))&&!(await p.$('#rgform')),'workshop link: closed when full ("Close the form")');
 wsrow({regs:conf(3)});await p.goto('file://'+site+'/index.html?reg=WTP');await p.waitForTimeout(2000);
 expect(!!(await p.$('#rgform'))&&/12 waiting-list places left/.test(await p.textContent('.seatbox')),'workshop link: full, waiting list of 12 by default (24)');
 wsrow({regs:[...conf(3),{id:'W1',at:'2026-01-02T00:00:00Z',a:{name:'W1'},status:'Waiting list'}],waitMax:1});await p.goto('file://'+site+'/index.html?reg=WTP');await p.waitForTimeout(2000);
 expect(/All 3 seats and the 1 waiting-list places are filled/.test(await p.textContent('body'))&&!(await p.$('#rgform')),'workshop link: closed when the waiting list is full');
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
 /* anonymous feedback on training (17_training_feedback.sql): made-up PGT, supervisor and round */
 const tfClean=()=>sql("delete from dme_records where (coll='pgts' and id='PTF1') or (coll='faculty' and id='FTF1') or (coll='sups' and id='STF1') or (coll='tfb' and id='TFT')");tfClean();
 sql(`insert into dme_records(coll,id,ord,data) values('pgts','PTF1',0,'{"id":"PTF1","name":"Zeta Madeup","spec":"Cardiology","code":"PGT/98/7/65","mobile":"0300-9876501","reg":"Verified"}'),('faculty','FTF1',0,'{"id":"FTF1","title":"Dr.","name":"Omega Madeup"}'),('sups','STF1',0,'{"id":"STF1","pid":"PTF1","fid":"FTF1","from":"2025-01-01"}'),
  ('tfb','TFT',0,'${JSON.stringify({id:'TFT',title:'Test round',open:true,from:'2020-01-01',q:[{k:'sup_all',t:'Overall, your supervisor',type:'scale',min:1,max:5,req:true,section:'Your supervisor',opts:[]},{k:'wb_c',t:'Anything else',type:'para',section:'Wellbeing',opts:[]}],done:{},resp:[]})}')`);
 await p.goto('file://'+site+'/index.html?tfb=TFT');await p.waitForTimeout(2000);
 expect(/Your answers are anonymous/.test(await p.textContent('main')),'training feedback: form opens from the link');
 await p.fill('#tf-q','Zeta Mad');await p.waitForTimeout(200);await p.click('[data-tfpick="PGT/98/7/65"]');await p.waitForTimeout(200);
 await p.fill('#tfid [name="key"]','03001234000');await p.click('[data-act="tfp-who"]');await p.waitForTimeout(800);
 expect(/does not match our record/.test(await p.$eval('#tferr',e=>e.textContent)),'training feedback: the database refuses a wrong number');
 await p.fill('#tfid [name="key"]','+92 300 9876501');await p.click('[data-act="tfp-who"]');await p.waitForTimeout(800);
 expect((await p.textContent('#tfform')).includes('Dr. Omega Madeup'),'training feedback: right number; the supervisor is shown');
 await p.check('#tfform input[type=radio][value="2"]');await p.fill('#tfform textarea','A made-up remark.');await p.click('[data-act="tfp-go"]');await p.waitForTimeout(800);
 expect(await p.isVisible('#tf-thanks'),'training feedback: sent');
 const tr=JSON.parse(sql("select data from dme_records where coll='tfb' and id='TFT'"));const tj=JSON.stringify(tr.resp);
 expect(tr.done.PTF1===true&&tr.resp.length===1&&tr.resp[0].sup==='Dr. Omega Madeup'&&tr.resp[0].unit==='Cardiology'&&String(tr.resp[0].a.sup_all)==='2','training feedback: a tick for the PGT; the answer with supervisor and department');
 expect(!/Zeta|9876501|98\/7\/65|PTF1|"at"/.test(tj),'training feedback: no name, number, code, id or time in the answer: '+tj);
 await p.goto('file://'+site+'/index.html?tfb=TFT');await p.waitForTimeout(2000);await p.fill('#tf-q','Zeta');await p.waitForTimeout(200);await p.click('[data-tfpick="PGT/98/7/65"]');await p.fill('#tfid [name="key"]','03009876501');await p.click('[data-act="tfp-who"]');await p.waitForTimeout(800);
 expect(/already sent feedback/.test(await p.textContent('main')),'training feedback: one response per PGT per round');
 sql("update dme_records set data=jsonb_set(data,'{open}','false') where coll='tfb' and id='TFT'");await p.goto('file://'+site+'/index.html?tfb=TFT');await p.waitForTimeout(2000);
 expect(/round is closed/.test(await p.textContent('main')),'training feedback: closed round');
 tfClean();
 /* supervisors' feedback and the weekly attendance review (18_sup_feedback_bio_review.sql): made-up people */
 const sfClean=()=>sql("delete from dme_records where (coll='pgts' and id in ('PSF1','PSF2')) or (coll='faculty' and id='FSF1') or (coll='sups' and id in ('SSF1','SSF2')) or (coll='sfb' and id='SFT') or (coll='biorev' and id in ('BRT','BRT2'))");sfClean();
 sql(`insert into dme_records(coll,id,ord,data) values('pgts','PSF1',0,'{"id":"PSF1","name":"Eta Madeup","spec":"Cardiology","program":"FCPS","code":"PGT/98/7/66","reg":"Verified"}'),('pgts','PSF2',0,'{"id":"PSF2","name":"Theta Madeup","spec":"Cardiology","code":"PGT/98/7/67","reg":"Verified"}'),
  ('faculty','FSF1',0,'{"id":"FSF1","title":"Dr.","name":"Iota Madeup","mobile":"0333-7654301"}'),('sups','SSF1',0,'{"id":"SSF1","pid":"PSF1","fid":"FSF1"}'),('sups','SSF2',0,'{"id":"SSF2","pid":"PSF2","fid":"FSF1","to":"2025-01-01"}'),
  ('sfb','SFT',0,'${JSON.stringify({id:'SFT',title:'Test supervisors round',open:true,from:'2020-01-01',q:[{k:'all',t:'Overall performance',type:'scale',min:1,max:5,req:true,section:'Overall',opts:[]}],resp:[]})}'),
  ('biorev','BRT',0,'${JSON.stringify({id:'BRT',key:'k3y0123456789abcdef',spec:'Cardiology',from:'2026-11-30',to:'2026-12-06',rows:[{pid:'PSF1',n:'Eta Madeup',no:'901',days:[{d:'2026-12-01',s:'Absent',i:'',o:'',h:null,w:'',x:''},{d:'2026-12-02',s:'Present',i:'08:00',o:'14:00',h:6,w:'',x:''}]}],ans:{}})}')`);
 await p.goto('file://'+site+'/index.html?sfb=SFT');await p.waitForTimeout(2000);
 await p.fill('#sf-q','Iota');await p.waitForTimeout(200);await p.click('[data-sfpick="FSF1"]');await p.fill('#sfid [name="key"]','03001234000');await p.click('[data-act="sfp-who"]');await p.waitForTimeout(800);
 expect(/does not match our record/.test(await p.$eval('#sferr',e=>e.textContent)),'supervisor feedback: the database refuses a wrong number');
 await p.fill('#sfid [name="key"]','03337654301');await p.click('[data-act="sfp-who"]');await p.waitForTimeout(800);
 expect(await p.$$eval('[data-sfpgt]',x=>x.map(y=>y.dataset.sfpgt).join())==='PSF1','supervisor feedback: only their current PGT is listed');
 await p.click('[data-sfpgt="PSF1"]');await p.waitForTimeout(200);await p.check('#sfform input[type=radio][value="4"]');await p.click('[data-act="sfp-go"]');await p.waitForTimeout(800);
 expect(/Saved/.test(await p.textContent('#sflist')),'supervisor feedback: saved');
 const sr=JSON.parse(sql("select data from dme_records where coll='sfb' and id='SFT'"));
 expect(sr.resp.length===1&&sr.resp[0].pid==='PSF1'&&sr.resp[0].fid==='FSF1'&&String(sr.resp[0].a.all)==='4'&&sr.resp[0].pgt==='Eta Madeup','supervisor feedback: saved with the PGT and supervisor');
 await p.goto('file://'+site+'/index.html?brev=BRT.wrongkey');await p.waitForTimeout(2000);
 expect(/link is not valid/.test(await p.textContent('main')),'weekly review: a wrong key is refused');
 await p.goto('file://'+site+'/index.html?brev=BRT.k3y0123456789abcdef');await p.waitForTimeout(2000);
 expect(/Eta Madeup/.test(await p.textContent('#brevform')),'weekly review: the focal person sees the week');
 await p.selectOption('#brevform select[name="w|PSF1|2026-12-01"]','Night duty');await p.fill('#brevform [name="by"]','Dr. Kappa Madeup');await p.click('[data-act="brp-go"]');await p.waitForTimeout(800);
 expect(await p.isVisible('#brev-thanks'),'weekly review: sent');
 const br=JSON.parse(sql("select data from dme_records where coll='biorev' and id='BRT'"));
 expect(br.ans['PSF1|2026-12-01'].w==='Night duty'&&br.ansBy==='Dr. Kappa Madeup'&&br.key==='k3y0123456789abcdef','weekly review: answers saved; the key kept');
 sql("update dme_records set data=jsonb_set(data,'{closed}','true') where coll='biorev' and id='BRT'");await p.goto('file://'+site+'/index.html?brev=BRT.k3y0123456789abcdef');await p.waitForTimeout(2000);
 expect(/closed this review/.test(await p.textContent('main')),'weekly review: closed');

 // the review by duty (p86): a day per row, the duty chosen at the end; night ER takes the next morning's punch
 sql(`insert into dme_records(coll,id,ord,data) values ('biorev','BRT2',0,'${JSON.stringify({id:'BRT2',v:2,key:'k3y2abcdef0123456789',spec:'Cardiology',from:'2026-11-30',to:'2026-12-06',cfg:{day:'05:00',grace:15,early:15},duties:[{k:'m',n:'Morning station',f:'08:00',t:'14:00'},{k:'n',n:'Night ER (with morning station)',f:'08:00',t:'08:00',pc:true}],rows:[{pid:'PSF1',n:'Eta Madeup',no:'901',days:[{d:'2026-12-01',s:'Present',i:'08:00',o:'',h:null,w:'',x:'no out punch',T:['08:00'],N:['08:04'],k:''},{d:'2026-12-02',s:'Present',i:'08:04',o:'',h:null,w:'',x:'no out punch',T:['08:04'],N:[],k:''}]}],ans:{}})}')`);
 await p.goto('file://'+site+'/index.html?brev=BRT2.k3y2abcdef0123456789');await p.waitForTimeout(2000);
 expect(await p.isVisible('#brevform select[name="k|PSF1|2026-12-01"]'),'weekly review by duty: the focal person sees a row per day');
 await p.selectOption('#brevform select[name="k|PSF1|2026-12-01"]','n');await p.waitForTimeout(150);
 expect(/08:04 next day/.test(await p.textContent('#brevform tr[data-bdrow="PSF1|2026-12-01"]')),'weekly review by duty: night ER, out the next morning');
 await p.selectOption('#brevform select[name="k|PSF1|2026-12-02"]','pc');await p.fill('#brevform [name="by"]','Dr. Kappa Madeup');await p.click('[data-act="bd-go"]');await p.waitForTimeout(800);
 expect(await p.isVisible('#brev-thanks'),'weekly review by duty: sent');
 const br2=JSON.parse(sql("select data from dme_records where coll='biorev' and id='BRT2'"));
 expect(br2.ans['PSF1|2026-12-01'].k==='n'&&br2.ans['PSF1|2026-12-02'].k==='pc'&&br2.ansBy==='Dr. Kappa Madeup','weekly review by duty: duties saved');
 // ---- workshops (19_ws_confirm_poster.sql): a registrant confirms through their own link; the poster on the forms
 const fut=sql("select to_char((now() at time zone 'Asia/Karachi')::date + 12,'YYYY-MM-DD')");
 sql(`insert into dme_records(coll,id,ord,data) values('workshops','WSCT',0,:'p'::jsonb) on conflict (coll,id) do update set data=excluded.data, deleted=false`,JSON.stringify({id:'WSCT',title:'Made-up Skills Workshop',dept:'Cardiology',month:fut.slice(0,7),date:fut,venue:'Hall A',stage:4,regOpen:true,seats:20,fee:0,payMode:'free',reg:{registered:1,paid:0,attended:0},log:[],rgq:[],
  regs:[{id:'RGW1',ck:'k3ywsc0001',at:'2026-12-01T05:00:00Z',status:'Confirmed',paid:false,a:{name:'Zainab Madeup',mobile:'03009998887'}}]}));
 const tiny='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'..','hosting','icon-192.png')).toString('base64');
 sql(`insert into dme_ws_poster(wid,img) values('WSCT',:'p') on conflict (wid) do update set img=excluded.img`,tiny);
 expect(JSON.parse(sql("select dme_ws_poster_set('WSCT','data:image/png;base64,AAAA')")).error==='not_staff','posters: only staff can change one');
 await p.goto('file://'+site+'/index.html?wsc=WSCT.RGW1.wrongkey00');await p.waitForTimeout(2000);
 expect(/not valid/.test(await p.textContent('#main')),'confirm attendance: a wrong key is refused');
 await p.goto('file://'+site+'/index.html?wsc=WSCT.RGW1.k3ywsc0001');await p.waitForTimeout(2500);
 let wt=await p.textContent('#main');expect(/Will you attend\?/.test(wt)&&/Zainab Madeup/.test(wt)&&/Made-up Skills Workshop/.test(wt),'confirm attendance: the page with their name and the workshop');
 expect(!!(await p.$('#main img.wsp-pub')),'confirm attendance: the poster shows');
 await p.fill('#wsc-note','Coming from Lahore');await p.click('[data-wscv="maybe"]');await p.waitForTimeout(1500);
 const wr=JSON.parse(sql("select data from dme_records where coll='workshops' and id='WSCT'"));
 expect(await p.isVisible('#wsc-thanks')&&wr.regs[0].rsvp.v==='maybe'&&wr.regs[0].rsvp.n==='Coming from Lahore'&&wr.regs[0].status==='Confirmed'&&/not sure yet/.test(wr.log[wr.log.length-1].what),'confirm attendance: saved on the registration and in the history');
 // 24: the link ends 2 days after it was sent
 sql(`update dme_records set data=jsonb_set(data,'{regs,0,wscUntil}','"2000-01-01T00:00:00.000Z"') where coll='workshops' and id='WSCT'`);
 await p.goto('file://'+site+'/index.html?wsc=WSCT.RGW1.k3ywsc0001');await p.waitForTimeout(2500);
 expect(/This link ended on/.test(await p.textContent('#main'))&&!(await p.$('[data-wscv]')),'confirm attendance: an ended link has no answer buttons (24)');
 expect(JSON.parse(sql("select dme_wsc_set('WSCT','RGW1','k3ywsc0001','yes')")).error==='expired','confirm attendance: the database refuses an answer after the end');
 sql(`update dme_records set data=jsonb_set(data,'{regs,0,rsvp}','{"v":"yes"}') where coll='workshops' and id='WSCT'`);
 expect(JSON.parse(sql("select dme_wsc_set('WSCT','RGW1','k3ywsc0001','maybe')")).error==='expired'&&JSON.parse(sql("select dme_wsc_set('WSCT','RGW1','k3ywsc0001','no')")).ok===true,'confirm attendance: after the end, "will attend" can still change to "cannot attend" only');
 sql(`update dme_records set data=jsonb_set(data,'{regs,0,wscUntil}','"2099-01-01T00:00:00.000Z"') where coll='workshops' and id='WSCT'`);
 expect(JSON.parse(sql("select dme_wsc_get('WSCT','RGW1','k3ywsc0001')")).r.expired===false,'confirm attendance: before the end the link works');
 await p.goto('file://'+site+'/index.html?reg=WSCT');await p.waitForTimeout(3500);
 expect(!!(await p.$('#main .fbform img.wsp-pub')),'registration form: the poster at the top');
 sql("delete from dme_records where coll='workshops' and id='WSCT'");sql("delete from dme_ws_poster where wid='WSCT'");
 sfClean();
 await b.close()})();
