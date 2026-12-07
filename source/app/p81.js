/* =====================================================================
   P81 · ANONYMOUS FEEDBACK ON TRAINING
   The DME&T office opens a round (DB.tfb, one record per round; no SQL
   for the records themselves). PGTs open the link (?tfb=<round>), pick
   their name and give the mobile number or CNIC on record, then rate
   their supervisor, their department, the teaching programme, and their
   wellbeing and the DME&T office.
   Saved: a tick against the PGT in r.done (no time), and the answers in
   r.resp with only the supervisor's name and the department; no PGT name,
   number, code or time, and the list is shuffled on every response.
   So the office sees who has responded, never who said what.
   Database: sql/17_training_feedback.sql (dme_tf_round, dme_tf_list,
   dme_tf_who, dme_submit_tf). All DME&T staff can see the results.
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("tfb"))ARR_COLLS.push("tfb");
const tfList=()=>{if(!DB.tfb)DB.tfb=[];return DB.tfb};
const tfGet=id=>tfList().find(r=>r.id===id);
const TF_AG={minL:"Strongly disagree",maxL:"Strongly agree"},TF_PE={minL:"Poor",maxL:"Excellent"};
const TF_SEC={sup:"Your supervisor",unit:"Your department",teach:"Teaching programme",wb:"Wellbeing and the DME&T office"};
function tfDefQ(){const S=TF_SEC;return[
 Q("sup_avail","Is available when you need guidance","scale",{...TF_AG,req:true,section:S.sup}),
 Q("sup_teach","Teaches and explains during clinical work","scale",{...TF_AG,req:true,section:S.sup}),
 Q("sup_fb","Gives you useful feedback on your work","scale",{...TF_AG,req:true,section:S.sup}),
 Q("sup_res","Supports your research (synopsis, dissertation or thesis)","scale",{...TF_AG,req:true,section:S.sup}),
 Q("sup_resp","Treats you with respect","scale",{...TF_AG,req:true,section:S.sup}),
 Q("sup_all","Overall, your supervisor","scale",{...TF_PE,req:true,section:S.sup}),
 Q("sup_c","Comments about your supervisor","para",{section:S.sup,d:"Optional. Please do not write your name."}),
 Q("dep_case","You see enough cases, and enough variety, to learn","scale",{...TF_AG,req:true,section:S.unit}),
 Q("dep_hands","You get to do procedures yourself, with supervision","scale",{...TF_AG,req:true,section:S.unit}),
 Q("dep_load","Workload and duty hours are reasonable","scale",{...TF_AG,req:true,section:S.unit}),
 Q("dep_team","Seniors and colleagues are supportive","scale",{...TF_AG,req:true,section:S.unit}),
 Q("dep_all","Overall, training in your department","scale",{...TF_PE,req:true,section:S.unit}),
 Q("dep_c","Comments about your department","para",{section:S.unit,d:"Optional."}),
 Q("tp_reg","Teaching sessions happen as planned","scale",{...TF_AG,req:true,section:S.teach}),
 Q("tp_use","Teaching sessions help you in your exams and practice","scale",{...TF_AG,req:true,section:S.teach}),
 Q("tp_ws","Workshops (ACLS, BLS, research and others) meet your needs","scale",{...TF_AG,req:true,section:S.teach}),
 Q("tp_more","What would you like more of?","cb",{opts:["Case presentations","Journal club","Exam preparation","Hands-on skills","Research methods","Communication skills"],other:true,section:S.teach,d:"Tick all that apply"}),
 Q("wb_cope","How are you coping with training at the moment?","scale",{minL:"Struggling",maxL:"Coping well",req:true,section:S.wb}),
 Q("wb_safe","You can raise a concern without fear","scale",{...TF_AG,req:true,section:S.wb}),
 Q("wb_bully","In the last 3 months, have you faced bullying or harassment at work?","mc",{opts:["No","Yes","Prefer not to say"],req:true,section:S.wb}),
 Q("dme_help","The DME&T office helps when you need it","scale",{...TF_AG,req:true,section:S.wb}),
 Q("wb_c","Anything else the DME&T office should know","para",{section:S.wb,d:"Optional. Please do not write your name."})]}
/* which questions are about the supervisor, and which about the department (by section) */
const tfAbout=q=>/supervisor/i.test(q.section||"")?"sup":/department|unit/i.test(q.section||"")?"unit":"";
const tfToday=()=>iso(TODAY);
function tfState(r){if(!r.open)return"Closed";if(r.from&&r.from>tfToday())return"Starts "+fd(r.from);if(r.to&&r.to<tfToday())return"Closed";return"Open"}
const tfIsOpen=r=>tfState(r)==="Open";
const tfPill=r=>{const s=tfState(r);return`<span class="pill ${s==="Open"?"p-ric":s==="Closed"?"p-done":"p-pend"}">${esc(s)}</span>`};
const tfLink=r=>LIVE?`${pubBase()}?tfb=${encodeURIComponent(r.id)}`:`https://dme.ric.example/training-feedback/${r.id.toLowerCase()}`;
const tfCan=()=>!(typeof isViewer==="function"&&isViewer());
/* PGTs who should respond: verified and in training now */
const tfExpected=()=>surPop();
function tfWho(r){const E=tfExpected(),D=r.done||{};return{all:E,done:E.filter(p=>D[p.id]),left:E.filter(p=>!D[p.id]),extra:Object.keys(D).filter(id=>!E.some(p=>p.id===id)).length}}
function tfLog(r,what){r.log=r.log||[];r.log.unshift({at:new Date().toISOString(),by:ME,what});log(`${r.title}: ${what}`,"tfr-"+r.id)}

/* ---------- prototype stand-in for the database functions; the live app calls Supabase ---------- */
function tfSupOf(pid){const s=DB.sups.find(x=>x.pid===pid&&!x.to);const f=s&&DB.faculty.find(x=>x.id===s.fid);return f?facName(f):""}
async function tfApi(fn,args){
 if(LIVE){const r=await SYNC.sb.rpc(fn,args);if(r.error)throw r.error;return r.data}
 const r=tfGet(args.p_round);if(!r)return{error:"not_found"};
 if(fn==="dme_tf_round")return{ok:true,title:r.title,msg:r.msg||"",q:r.q||[],to:r.to||null,open:tfIsOpen(r)};
 if(!tfIsOpen(r))return{error:"closed"};
 if(fn==="dme_tf_list")return{list:surPop().filter(p=>p.code).map(p=>({n:p.name,s:p.spec,c:p.code}))};
 const dg=s=>String(s||"").replace(/\D/g,""),mob=t=>{const x=dg(t);return/^92\d{10}$/.test(x)?"0"+x.slice(2):/^3\d{9}$/.test(x)?"0"+x:x},k=dg(args.p_key);
 const p=DB.pgts.find(x=>x.reg==="Verified"&&dg(x.code).length>=4&&dg(x.code)===dg(args.p_code)&&k.length>=10&&([x.mobile,x.mobile2].some(m=>m&&mob(m)===mob(k))||(k.length===13&&k===dg(x.cnic))));
 if(!p)return{error:"not_found"};
 const done=!!(r.done||{})[p.id];
 if(fn==="dme_tf_who")return{ok:true,name:p.name,spec:p.spec,code:p.code,sup:tfSupOf(p.id),done};
 if(done)return{error:"already"};
 const keys=new Set((r.q||[]).map(q=>q.k)),a={};Object.entries(args.p_answers||{}).forEach(([k,v])=>{if(keys.has(k))a[k]=v});
 const R=[...(r.resp||[]),{id:"R"+Math.random().toString(36).slice(2,14),sup:tfSupOf(p.id),unit:p.spec||"",a}];
 for(let i=R.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[R[i],R[j]]=[R[j],R[i]]}
 r.resp=R;r.done={...(r.done||{}),[p.id]:true};persist();return{ok:true,name:p.name}}

/* ---------- the form PGTs fill (public page, and the preview in the app) ---------- */
let TFPUB={id:"",round:null,list:null,sel:null,q:"",byId:false,code:"",key:"",who:null,inApp:false,done:null,err:"",vals:{}};
function tfShell(h){if(TFPUB.inApp){const x=document.getElementById("tfhost");if(x)x.innerHTML=`<div class="flag info">Preview of the form PGTs open from the link. Use a PGT's mobile number or CNIC on record, as on the live form. Answers sent here are saved in the round.</div>`+h;return}pubShell(h)}
async function tfPublicPage(id){document.body.classList.add("public");TFPUB={...TFPUB,id:id||"",inApp:false};await tfLoad();tfRender()}
async function tfLoad(){let r=null;try{r=await tfApi("dme_tf_round",{p_round:TFPUB.id})}catch(e){}TFPUB.round=r;
 if(r&&r.ok&&r.open){try{const L=await tfApi("dme_tf_list",{p_round:TFPUB.id});TFPUB.list=L&&L.list||null}catch(e){TFPUB.list=null}}}
function vTfPre(){const r=tfGet(route.id);if(!r)return`<div class="panel empty">This round was not found. <a href="#tfb">Back to training feedback</a></div>`;
 if(TFPUB.id!==r.id||!TFPUB.inApp)TFPUB={id:r.id,round:null,list:null,sel:null,q:"",byId:false,code:"",key:"",who:null,inApp:true,done:null,err:"",vals:{}};
 setTimeout(async()=>{await tfLoad();tfRender()},0);
 return`<div class="head"><div><h2>Preview: ${esc(r.title)}</h2><p><a href="#tfr-${r.id}">Back to the round</a></p></div></div><div id="tfhost"></div>`}
const tfHead=()=>formHead(null,TFPUB.round&&TFPUB.round.title||"Feedback on training","Postgraduate trainees · Department of Medical Education and Training");
const TF_PROMISE=`<div class="flag ok" id="tf-anon" style="display:grid;gap:4px"><b>Your answers are anonymous.</b><span>They are saved without your name, number or the time you sent them. The DME&T office sees only that you have responded, so it can remind those who have not.</span></div>`;
function tfHits(){const w=surNorm(TFPUB.q).split(" ").filter(Boolean);if(!w.length||!TFPUB.list)return[];
 return TFPUB.list.filter(x=>{const W=surNorm(x.n+" "+x.s+" "+x.c).split(" ");return w.every(t=>W.some(z=>z.startsWith(t)))}).slice(0,8)}
function tfHitsHtml(){if(!surNorm(TFPUB.q))return`<p class="qd" style="margin:4px 0 0">Type the first few letters of your name.</p>`;const H=tfHits();
 return H.length?H.map(x=>`<button type="button" class="surhit" data-tfpick="${esc(x.c)}"><b>Dr. ${esc(x.n)}</b><span>${esc(x.s)} · ${esc(x.c)}</span></button>`).join(""):`<p class="qd" style="margin:4px 0 0">No match. Try another spelling, or <button type="button" class="btn link" data-act="tfp-byid" style="padding:0">use your PGT ID</button>.</p>`}
function tfPickHtml(){const S=TFPUB.sel;
 if(S)return`<div class="f" style="display:grid;gap:4px;font-size:14px;font-weight:600;min-width:0"><span class="req">Your name</span><div class="flag" style="display:flex;gap:10px;justify-content:space-between;align-items:center"><span><b>Dr. ${esc(S.n)}</b><br><span class="subt">${esc(S.s)} · ${esc(S.c)}</span></span><button type="button" class="btn small" data-act="tfp-unpick">Change</button></div></div>`;
 if(TFPUB.byId||!TFPUB.list)return`<label class="f"><span class="req">PGT ID or exam roll number</span><input name="code" inputmode="numeric" placeholder="e.g. PGT/24/1/06 or 24106" value="${esc(TFPUB.code)}" style="font-size:18px"></label>${TFPUB.list?`<button type="button" class="btn link" data-act="tfp-byname" style="justify-self:start;padding:0">Search by name instead</button>`:""}`;
 return`<div class="f" style="display:grid;gap:4px;font-size:14px;font-weight:600;min-width:0"><span class="req">Your name</span><input id="tf-q" type="search" autocomplete="off" placeholder="Search your name…" value="${esc(TFPUB.q)}" style="font-size:18px;width:100%" aria-controls="tf-hits"><div id="tf-hits" class="surhits" role="listbox">${tfHitsHtml()}</div></div>`}
function tfRender(){const R=TFPUB.round,head=tfHead();
 if(!R||R.error==="not_found")return tfShell(`<div class="panel fbform">${head}<p>${R?"This link is not valid. Ask the DME&T office for the current link.":"Could not connect. Check the internet and reload the page."}</p></div>`);
 if(TFPUB.done)return tfShell(`<div class="panel fbform" id="tf-thanks">${head}<div class="flag ok" style="display:grid;gap:6px;text-align:center;padding:22px"><b style="font-size:21px">Thank you, Dr. ${esc(TFPUB.done)}</b><span>Your feedback is saved, without your name. It helps us improve training at RIC.</span></div></div>`);
 if(!R.open)return tfShell(`<div class="panel fbform">${head}<p>This feedback round is closed. Thank you for your interest.</p></div>`);
 const W=TFPUB.who,err=`<div class="err" id="tferr" role="alert">${esc(TFPUB.err||"")}</div>`;
 if(!W)return tfShell(`<form class="panel fbform" id="tfid" novalidate>${head}${R.msg?`<div class="flag info" style="white-space:pre-line">${esc(R.msg)}</div>`:""}${TF_PROMISE}
  ${tfPickHtml()}
  <label class="f"><span class="req">Your mobile number or CNIC</span><input name="key" inputmode="numeric" placeholder="03xx-xxxxxxx or 37405-xxxxxxx-x" value="${esc(TFPUB.key)}" style="font-size:18px"></label>
  <p class="qd" style="margin:0">The mobile number or CNIC the DME&T office has on record. It is used only to check that you are a PGT and have not sent feedback already.</p>
  ${err}<button class="btn primary" type="button" data-act="tfp-who" style="justify-self:start;font-size:17px;padding:11px 22px">Continue</button>${R.to?`<p class="subt" style="margin:0">Open until ${fd(R.to)}.</p>`:""}</form>`);
 if(W.done)return tfShell(`<div class="panel fbform">${head}<div class="flag ok" style="display:grid;gap:6px;text-align:center;padding:22px"><b style="font-size:19px">You have already sent feedback in this round</b><span>Thank you, Dr. ${esc(W.name)}. Each PGT can send it once per round.</span></div><button type="button" class="btn small" data-act="tfp-notme" style="justify-self:start">Not you?</button></div>`);
 tfShell(`<form class="panel fbform" id="tfform" novalidate>${head}
  <div class="flag" style="display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap"><span><b>Dr. ${esc(W.name)}</b><br><span class="subt">${esc(W.spec||"")}${W.sup?` · Supervisor: ${esc(W.sup)}`:""}</span></span><button type="button" class="btn small" data-act="tfp-notme">Not you?</button></div>
  ${TF_PROMISE}
  ${W.sup?"":`<p class="qd" style="margin:0">No supervisor is on record for you. Answer the supervisor questions about whoever supervises you now, or tell the DME&T office.</p>`}
  ${formHtml(R.q||[],TFPUB.vals,"tf-")}
  ${err}<button class="btn primary" type="button" data-act="tfp-go" style="justify-self:start;font-size:17px;padding:11px 22px">Send feedback</button></form>`)}
document.addEventListener("input",e=>{if(e.target.id!=="tf-q")return;TFPUB.q=e.target.value;const h=document.getElementById("tf-hits");if(h)h.innerHTML=tfHitsHtml()});
document.addEventListener("click",async e=>{const p=e.target.closest("[data-tfpick]"),b=e.target.closest('[data-act^="tfp-"]');if(!p&&!b)return;e.preventDefault();
 const keep=document.querySelector('#tfid [name="key"]');if(keep)TFPUB.key=keep.value;const codeEl=document.querySelector('#tfid [name="code"]');if(codeEl)TFPUB.code=codeEl.value;TFPUB.err="";
 if(p){TFPUB.sel=(TFPUB.list||[]).find(x=>x.c===p.dataset.tfpick)||null;tfRender();setTimeout(()=>document.querySelector('#tfid [name="key"]')?.focus(),50);return}
 const a=b.dataset.act;
 if(a==="tfp-unpick"){TFPUB.sel=null;TFPUB.q="";tfRender();return setTimeout(()=>document.getElementById("tf-q")?.focus(),50)}
 if(a==="tfp-byid"){TFPUB.byId=true;TFPUB.sel=null;return tfRender()}
 if(a==="tfp-byname"){TFPUB.byId=false;tfRender();return setTimeout(()=>document.getElementById("tf-q")?.focus(),50)}
 if(a==="tfp-notme"){TFPUB.who=null;TFPUB.key="";TFPUB.sel=null;TFPUB.q="";TFPUB.vals={};return tfRender()}
 const er=t=>{TFPUB.err=t;const x=document.getElementById("tferr");if(x)x.textContent=t};
 if(a==="tfp-who"){const code=TFPUB.sel?TFPUB.sel.c:TFPUB.code.trim(),key=TFPUB.key.trim();
  if(code.replace(/\D/g,"").length<4)return er(TFPUB.byId||!TFPUB.list?"Enter your PGT ID (e.g. PGT/24/1/06) or exam roll number.":"Search for your name and tap it.");
  if(key.replace(/\D/g,"").length<10)return er("Enter your 11-digit mobile number or 13-digit CNIC.");
  b.disabled=true;b.textContent="Checking…";let r=null;try{r=await tfApi("dme_tf_who",{p_round:TFPUB.id,p_code:code,p_key:key})}catch(x){}
  TFPUB.code=code;if(r&&r.ok){TFPUB.who=r;return tfRender()}
  if(r&&r.error==="closed"){TFPUB.round={...TFPUB.round,open:false};return tfRender()}
  TFPUB.err=!r?"Could not connect. Check the internet and try again.":(TFPUB.sel?"This mobile number or CNIC does not match our record for Dr. "+TFPUB.sel.n+". Use the mobile number":"We could not match these details. Check your PGT ID and use the mobile number")+" you gave the DME&T office, or try your CNIC. If it still does not work, see the DME&T desk.";return tfRender()}
 if(a==="tfp-go"){const fm=document.getElementById("tfform");if(!fm)return;const{vals,missing}=formRead(fm,TFPUB.round.q||[],"tf-");TFPUB.vals=vals;
  if(missing.length)return er("Please answer: "+missing.map(q=>q.t).join("; "));
  b.disabled=true;b.textContent="Sending…";let r=null;try{r=await tfApi("dme_submit_tf",{p_round:TFPUB.id,p_code:TFPUB.code,p_key:TFPUB.key,p_answers:vals})}catch(x){}
  if(r&&r.ok){TFPUB.done=r.name||TFPUB.who.name;TFPUB.vals={};return tfRender()}
  b.disabled=false;b.textContent="Send feedback";
  if(r&&r.error==="already"){TFPUB.who={...TFPUB.who,done:true};return tfRender()}
  if(r&&r.error==="closed"){TFPUB.round={...TFPUB.round,open:false};return tfRender()}
  return er(!r?"Could not send. Check the internet and press Send again; your answers are still here.":"Could not send ("+(r.error||"error")+"). Please see the DME&T desk.")}});

/* ---------- results ---------- */
const tfMean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const tfLow=(v,q)=>v!=null&&(v-(+q.min))/((+q.max)-(+q.min)||1)<0.625;
function tfQStat(q,R){const vals=R.map(r=>(r.a||{})[q.k]).filter(v=>!qEmpty(v)),o={q,n:vals.length};
 if(q.type==="scale"){const nums=vals.map(Number).filter(x=>!isNaN(x));o.avg=tfMean(nums);o.dist=[];for(let i=+q.min;i<=+q.max;i++)o.dist.push(nums.filter(x=>x===i).length)}
 else if(CHOICE.has(q.type)){const c={},oth=[];vals.flatMap(v=>Array.isArray(v)?v:[v]).forEach(v=>{const k=isOther(v)?"Other":v;c[k]=(c[k]||0)+1;if(isOther(v)&&v.length>7)oth.push(stripOther(v))});o.counts=Object.entries(c).sort((a,b)=>b[1]-a[1]);o.others=oth}
 else o.texts=vals.map(v=>String(v).trim()).filter(Boolean);
 return o}
/* averages per supervisor or per department */
function tfGroups(r,about){const qs=(r.q||[]).filter(q=>q.type==="scale"&&tfAbout(q)===about),key=about==="sup"?"sup":"unit",G=new Map();
 (r.resp||[]).forEach(x=>{const k=x[key]||(about==="sup"?"No supervisor on record":"Not given");if(!G.has(k))G.set(k,[]);G.get(k).push(x)});
 const rows=[...G.entries()].map(([name,R])=>{const S=qs.map(q=>tfQStat(q,R));return{name,n:R.length,S,mean:tfMean(S.filter(s=>s.avg!=null).map(s=>s.avg/(+s.q.max)*5))}}).sort((a,b)=>a.name.localeCompare(b.name));
 return{qs,rows}}
const tfShort=t=>String(t).replace(/^Overall, /,"Overall: ").replace(/^(Is|You|Gives you|Teaches and|Supports your|Treats you|Seniors and colleagues are) /,"").replace(/^./,c=>c.toUpperCase());
function tfGroupTable(r,about,title){const{qs,rows}=tfGroups(r,about);if(!rows.length||!qs.length)return"";
 return`<div class="panel flush" id="tf-${about}"><div class="head" style="padding:14px 16px 0"><h3 style="margin:0">${title}</h3><span class="subt">average of each answer; red: in the lower part of the scale</span></div><div class="tblwrap"><table><thead><tr><th>${about==="sup"?"Supervisor":"Department"}</th><th>Responses</th>${qs.map(q=>`<th title="${esc(q.t)}">${esc(tfShort(q.t))}</th>`).join("")}</tr></thead><tbody>
 ${rows.map(g=>`<tr><td>${esc(g.name)}</td><td>${g.n}${g.n<3?` <span class="subt" title="With so few responses the PGT may be recognisable">few</span>`:""}</td>${g.S.map(s=>`<td class="${tfLow(s.avg,s.q)?"d-red":""}">${f1(s.avg)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`}
function tfComments(r){const qs=(r.q||[]).filter(q=>["para","short"].includes(q.type));if(!qs.length)return"";const R=r.resp||[];
 const blocks=qs.map(q=>{const ab=tfAbout(q),key=ab==="sup"?"sup":ab==="unit"?"unit":"";const L=R.map(x=>({g:key?x[key]||"":"",t:String((x.a||{})[q.k]||"").trim()})).filter(x=>x.t);if(!L.length)return"";
  const by=new Map();L.forEach(x=>{if(!by.has(x.g))by.set(x.g,[]);by.get(x.g).push(x.t)});
  return`<details class="tf-cm"><summary><b>${esc(q.t)}</b> <span class="subt">${L.length}</span></summary>${[...by.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([g,T])=>`${g?`<p style="margin:8px 0 2px"><b>${esc(g)}</b></p>`:""}<ul class="cm">${T.map(t=>`<li>${esc(t)}</li>`).join("")}</ul>`).join("")}</details>`}).filter(Boolean);
 return blocks.length?`<div class="panel" style="display:grid;gap:8px"><h3 style="margin:0">Comments</h3>${blocks.join("")}</div>`:""}
function tfOverall(r){const R=r.resp||[],qs=(r.q||[]).filter(q=>!tfAbout(q)&&!["para","short"].includes(q.type));if(!qs.length)return"";const S=qs.map(q=>tfQStat(q,R)),sec=[...new Set(qs.map(q=>q.section||""))];
 return sec.map(s=>{const L=S.filter(x=>(x.q.section||"")===s);return`<div class="panel" style="display:grid;gap:10px"><h3 style="margin:0">${esc(s||"Other questions")}</h3>
  ${L.filter(x=>x.q.type==="scale").length?`<div class="fbrows">${L.filter(x=>x.q.type==="scale").map(x=>`<div class="fbrow"><span>${esc(x.q.t)}</span>${bars(x.dist)}<b class="${tfLow(x.avg,x.q)?"d-red":""}">${f1(x.avg)}</b></div>`).join("")}</div>`:""}
  ${L.filter(x=>x.counts).map(x=>`<div><b style="font-size:13.5px">${esc(x.q.t)}</b> <span class="subt">${x.n} answered</span>${x.counts.length?cbars(x):""}</div>`).join("")}</div>`}).join("")}
function tfWhoHtml(r){const W=tfWho(r),can=tfCan(),bySpec=L=>{const m=new Map();L.forEach(p=>{if(!m.has(p.spec))m.set(p.spec,[]);m.get(p.spec).push(p)});return[...m.entries()]};
 return`<div class="panel" id="tf-who" style="display:grid;gap:8px;min-width:0"><div class="toolbar" style="justify-content:space-between"><h3 style="margin:0">Who has responded</h3><span class="pill ${W.left.length?"p-bad":"p-ric"}" id="tf-who-n">${W.done.length} of ${W.all.length}</span></div>
  <p class="subt" style="margin:0">Only a tick is saved against each PGT; their answers are not linked to them.${W.extra?` ${W.extra} response${W.extra>1?"s":""} came from PGTs no longer in training.`:""}</p>
  ${W.left.length&&can&&tfIsOpen(r)?`<div class="actions"><button class="btn small primary" data-act="tf-wa" data-id="${r.id}">WhatsApp the ${W.left.length} who have not</button></div>`:""}
  ${W.left.length?`<details ${W.left.length<=20?"open":""}><summary>Not yet (${W.left.length})</summary><div class="tblwrap"><table id="tf-left"><tbody>${bySpec(W.left).map(([s,L])=>L.map((p,i)=>`<tr>${i?"":`<td rowspan="${L.length}" class="subt">${esc(s)}</td>`}<td><a href="#pgt-${p.id}">Dr. ${esc(p.name)}</a></td></tr>`).join("")).join("")}</tbody></table></div></details>`:`<div class="flag ok">Every PGT has responded.</div>`}
  ${W.done.length?`<details><summary>Responded (${W.done.length})</summary><div class="tblwrap"><table id="tf-done"><tbody>${bySpec(W.done).map(([s,L])=>L.map((p,i)=>`<tr>${i?"":`<td rowspan="${L.length}" class="subt">${esc(s)}</td>`}<td>Dr. ${esc(p.name)}</td></tr>`).join("")).join("")}</tbody></table></div></details>`:""}</div>`}
const tfAskText=r=>`Dear {name},\nThe DME&T office would like your feedback on your training: your supervisor, your department, teaching and your wellbeing. It is anonymous; your name is not saved with your answers.\n${tfLink(r)}\nIt takes about 5 minutes.${r.to?` Open until ${fd(r.to)}.`:""}\nDME&T office, RIC`;

/* ---------- pages ---------- */
function vTfb(){const L=[...tfList()].sort((a,b)=>(b.from||b.at||"").localeCompare(a.from||a.at||"")),can=tfCan();
 return`<div class="head"><div><h2>Training feedback</h2><p>Anonymous feedback from PGTs on their supervisor, their department, the teaching programme and their wellbeing. Open a round, send the link, and see the results here. Answers carry no name, number or time; the office sees only who has responded.</p></div>
 <div class="actions">${can?`<button class="btn primary" data-act="tf-new">New round</button>`:""}</div></div>
 ${L.length?`<div class="panel flush"><div class="tblwrap"><table id="tf-rounds"><thead><tr><th>Round</th><th>Dates</th><th>Status</th><th>Responded</th><th>Overall: supervisor</th><th>Overall: department</th></tr></thead><tbody>
 ${L.map(r=>{const W=tfWho(r),R=r.resp||[],ov=k=>{const q=(r.q||[]).find(x=>x.k===k);return q?f1(tfQStat(q,R).avg):"—"};
  return`<tr class="click" data-href="tfr-${r.id}"><td>${esc(r.title)}</td><td>${r.from?fd(r.from):"—"}${r.to?` to ${fd(r.to)}`:""}</td><td>${tfPill(r)}</td><td>${W.done.length} of ${W.all.length}</td><td>${ov("sup_all")}</td><td>${ov("dep_all")}</td></tr>`}).join("")}</tbody></table></div></div>`
 :`<div class="panel empty">No rounds yet.${can?" Press “New round” to start one; you can change the questions before sending the link.":""}</div>`}`}
function vTfr(){const r=tfGet(route.id);if(!r)return`<div class="panel empty">This round was not found. <a href="#tfb">Back to training feedback</a></div>`;
 const can=tfCan(),R=r.resp||[],W=tfWho(r),open=tfIsOpen(r),rate=W.all.length?Math.round(W.done.length/W.all.length*100):0;
 const ov=k=>{const q=(r.q||[]).find(x=>x.k===k);return q?tfQStat(q,R).avg:null};
 return`<p style="margin:0 0 6px"><a href="#tfb">← Training feedback</a></p>
 <div class="head"><div><h2>${esc(r.title)} ${tfPill(r)}</h2><p>${r.from?`From ${fd(r.from)}`:""}${r.to?` to ${fd(r.to)}`:" · no closing date"} · ${(r.q||[]).length} questions</p></div>
 <div class="actions">${can?`<button class="btn ${open?"":"primary"}" data-act="tf-toggle" data-id="${r.id}">${r.open?"Close the round":"Open the round"}</button><button class="btn" data-act="tf-edit" data-id="${r.id}">Dates and message</button><a class="btn" href="#tfedit-${r.id}">Questions</a>`:""}<a class="btn" href="#tfpre-${r.id}">Preview form</a>${xbtn("tfb:"+r.id,"Download results")}</div></div>
 <div class="panel" style="display:grid;gap:8px"><div class="toolbar" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><b>Link for PGTs</b><span class="actions"><button class="btn small" data-act="tf-copy" data-id="${r.id}">Copy link</button><button class="btn small" data-act="tf-qr" data-id="${r.id}">QR code</button></span></div>
  <div class="code" style="word-break:break-all" id="tf-link">${esc(tfLink(r))}</div>${LIVE?"":`<p class="subt" style="margin:0">This is the stand-alone prototype; on the live app the link opens the form.</p>`}</div>
 <div class="kpis small"><div class="kpi"><span class="n" id="tf-nresp">${R.length}</span><span class="l">Responses</span></div><div class="kpi"><span class="n">${rate}%</span><span class="l">PGTs responded</span></div><div class="kpi"><span class="n">${f1(ov("sup_all"))}</span><span class="l">Overall: supervisors / 5</span></div><div class="kpi"><span class="n">${f1(ov("dep_all"))}</span><span class="l">Overall: departments / 5</span></div></div>
 ${tfWhoHtml(r)}
 ${R.length?`${tfGroupTable(r,"sup","By supervisor")}${tfGroupTable(r,"unit","By department")}${tfOverall(r)}${tfComments(r)}`:`<div class="panel empty">No responses yet.</div>`}`}
EXPORTS.tfb=id=>{const r=tfGet(id)||{q:[],resp:[]},R=r.resp||[],qs=r.q||[],val=v=>Array.isArray(v)?v.map(stripOther).join("; "):v==null?"":stripOther(v);
 const grp=about=>{const{qs:Q2,rows}=tfGroups(r,about);return rows.map(g=>{const o={[about==="sup"?"Supervisor":"Department"]:g.name,"Responses":g.n};Q2.forEach((q,i)=>o[q.t]=g.S[i].avg==null?"":+g.S[i].avg.toFixed(2));return o})};
 return{file:`${r.title||"Training feedback"}`,sheets:[sheetFrom("Responses",R.map(x=>{const o={"Supervisor":x.sup||"","Department":x.unit||""};qs.forEach(q=>o[q.t]=val((x.a||{})[q.k]));return o})),sheetFrom("By supervisor",grp("sup")),sheetFrom("By department",grp("unit"))]}};

/* ---------- open a round, dates and message, open and close, link, WhatsApp ---------- */
function tfSheet(r){const isNew=!r;r=r||{title:`Training feedback, ${mLabel(tfToday().slice(0,7))}`,from:tfToday(),to:addD(tfToday(),14),msg:""};
 openSheet(isNew?"New feedback round":"Dates and message",`<label class="f"><span class="req">Title</span><input name="title" value="${esc(r.title)}"></label>
  <div class="grid2"><label class="f">Opens on<input type="date" name="from" value="${esc(r.from||"")}"></label><label class="f">Closes after <span class="h">optional</span><input type="date" name="to" value="${esc(r.to||"")}"></label></div>
  <label class="f">Message at the top of the form <span class="h">optional</span><textarea name="msg" rows="3">${esc(r.msg||"")}</textarea></label>
  ${isNew?`<p class="subt" style="margin:0">${tfList().length?"The questions are copied from the last round.":"The standard questions are used."} You can change them before sending the link. The round opens when you save.</p>`:""}`,()=>{
  const fm=document.getElementById("sheetform"),g=n=>fm[n].value.trim(),er=t=>{document.getElementById("sheeterr").textContent=t;return false};
  if(!g("title"))return er("Write a title.");if(g("to")&&g("from")&&g("to")<g("from"))return er("The closing date is before the opening date.");
  if(isNew){const last=[...tfList()].sort((a,b)=>(b.at||"").localeCompare(a.at||""))[0];
   const n={id:uid("TF"),title:g("title"),from:g("from"),to:g("to"),msg:g("msg"),open:true,q:last&&(last.q||[]).length?JSON.parse(JSON.stringify(last.q)):tfDefQ(),done:{},resp:[],at:new Date().toISOString(),by:ME,log:[]};
   tfList().push(n);tfLog(n,"Round opened");setTimeout(()=>go("tfr-"+n.id),0);return}
  Object.assign(r,{title:g("title"),from:g("from"),to:g("to"),msg:g("msg")});tfLog(r,"Dates and message changed")},isNew?"Open the round":"Save")}
function tfQr(r){const url=tfLink(r);document.getElementById("overlay").innerHTML=`<div class="scrim" data-act="close"></div><div class="qrfull" role="dialog" aria-modal="true" aria-label="QR code"><div class="code">Scan to open the feedback form</div><h2>${esc(r.title)}</h2><div class="qrbig">${qrSvg(url,10)}</div><div class="code" style="font-size:13px;word-break:break-all">${esc(url)}</div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="btn" data-act="close">Close</button></div></div>`}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="tf-new"],[data-act="tf-edit"],[data-act="tf-toggle"],[data-act="tf-copy"],[data-act="tf-qr"],[data-act="tf-wa"]');if(!b||!DB)return;e.preventDefault();e.stopImmediatePropagation();
 const a=b.dataset.act,r=tfGet(b.dataset.id);
 if(a==="tf-new")return tfSheet(null);if(!r)return;
 if(a==="tf-edit")return tfSheet(r);
 if(a==="tf-copy")return copyText(tfLink(r),b);
 if(a==="tf-qr")return tfQr(r);
 if(a==="tf-toggle"){r.open=!r.open;if(r.open&&r.to&&r.to<tfToday())r.to="";tfLog(r,r.open?"Round opened":"Round closed");persist();toast(r.open?"Round open":"Round closed");return render()}
 if(a==="tf-wa"){const L=tfWho(r).left.map(recPgt);UI.msg.text=tfAskText(r);msgSet(L,"tfb");toast(`${L.length} added to WhatsApp message`)}},true);

/* ---------- questions editor (reuses the workshop form editor) ---------- */
function vTfEdit(){const r=tfGet(route.id);if(!r)return`<div class="panel empty">This round was not found. <a href="#tfb">Back to training feedback</a></div>`;
 if(!tfCan())return`<div class="panel empty">Only DME&T staff who can save can change the questions. <a href="#tfr-${r.id}">Back</a></div>`;
 if(!UI.fd||UI.fd.kind!=="tf"||UI.fd.id!==r.id)UI.fd={id:r.id,kind:"tf",qs:JSON.parse(JSON.stringify(r.q||tfDefQ()))};
 const qs=UI.fd.qs,secs=[...new Set([...Object.values(TF_SEC),...qs.map(q=>q.section).filter(Boolean)])];
 return`<p style="margin:0 0 6px"><a href="#tfr-${r.id}">← ${esc(r.title)}</a></p>
 <div class="head"><div><h2>Questions</h2><p>Questions in a section whose name has “supervisor” in it are shown by supervisor; “department” by department. Rating questions (scale) give the averages.</p></div><div class="actions"><button class="btn" data-act="fe-reset">Reset to standard</button><button class="btn primary" data-act="fe-save">Save questions</button></div></div>
 ${(r.resp||[]).length?`<div class="flag warn">${(r.resp||[]).length} PGTs have already responded. Changing a question's wording changes it for their answers too; adding questions is safe.</div>`:""}
 <datalist id="fe-secs">${secs.map(s=>`<option value="${esc(s)}">`).join("")}</datalist>
 <div id="tf-qs" style="display:grid;gap:12px">${qs.map((q,i)=>qCard(q,i,qs.length)).join("")}</div>
 <div class="actions"><button class="btn primary" data-act="fe-add">Add question</button><button class="btn" data-act="fe-save">Save questions</button></div>`}
document.addEventListener("click",e=>{if(typeof route==="undefined"||route.v!=="tfedit")return;const b=e.target.closest('[data-act^="fe-"]');if(!b||!UI.fd||UI.fd.kind!=="tf")return;e.preventDefault();e.stopImmediatePropagation();
 const a=b.dataset.act,r=tfGet(UI.fd.id);if(!r)return;
 if(a==="fe-reset"){if(!confirm("Replace these questions with the standard ones?"))return;UI.fd.qs=tfDefQ();return render()}
 if(a==="fe-save"){readFormDraft();const qs=UI.fd.qs;const bad=qs.findIndex(q=>!q.t.trim());if(bad>=0)return toast(`Question ${bad+1} has no text`);
  const few=qs.findIndex(q=>["mc","dd"].includes(q.type)&&qOpts(q).length<2&&!q.other);if(few>=0)return toast(`Question ${few+1} needs at least two options`);
  const badC=qs.findIndex((q,j)=>(q.show||[]).some(c=>!c.v.length||qs.findIndex(x=>x.k===c.k)>=j));if(badC>=0)return toast(`Question ${badC+1}: tick at least one answer in “Show only when”, and keep the question it depends on above it`);
  qs.forEach(q=>{if(!CHOICE.has(q.type)&&!["short","list"].includes(q.type))q.opts=[];if(q.type==="scale"&&+q.max<=+q.min)q.max=+q.min+1;if(q.show&&!q.show.length)delete q.show});
  r.q=qs;tfLog(r,`Questions changed: ${qs.length} questions`);UI.fd=null;persist();toast("Questions saved");return go("tfr-"+r.id)}
 formEditAction(a,b)},true);

/* ---------- menu, page names, health check ---------- */
{const i=NAVG.findIndex(n=>n[1]==="status");if(i>=0&&!NAVG.some(n=>n[1]==="tfb"))NAVG.splice(i+1,0,[NAVG[i][0],"tfb","Training feedback"])}
if(typeof NAV_ICON==="object"&&NAV_ICON)NAV_ICON.tfb=NAV_ICON.status||NAV_ICON.workshops||"";
if(typeof HC_LIST==="object"&&HC_LIST)HC_LIST.tfb="vTfb";
