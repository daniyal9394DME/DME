/* =====================================================================
   P82 · SUPERVISORS' FEEDBACK ON THEIR PGTs
   Rounds in DB.sfb (its own collection; no SQL for the records). The
   office sends the link (?sfb=<round>) to supervisors on WhatsApp. A
   supervisor picks their name, gives the mobile number or CNIC on record,
   sees their current PGTs and fills the form for each one (sent again, it
   replaces the earlier one). Not anonymous: each answer names the
   supervisor and the PGT. Questions can be changed (like the PGTs' form).
   Shown on the Training feedback page ("From supervisors") and on the PGT's
   profile. Database: sql/18_sup_feedback_bio_review.sql (dme_sf_*).
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("sfb"))ARR_COLLS.push("sfb");
const sfList=()=>{if(!DB.sfb)DB.sfb=[];return DB.sfb};
const sfGet=id=>sfList().find(r=>r.id===id);
function sfDefQ(){const S1="Clinical work",S2="Professional conduct",S3="Training progress",S4="Overall",PE={minL:"Poor",maxL:"Excellent"};return[
 Q("knw","Medical knowledge","scale",{...PE,req:true,section:S1}),
 Q("skill","Clinical and procedural skills","scale",{...PE,req:true,section:S1}),
 Q("judg","Clinical judgement and decision making","scale",{...PE,req:true,section:S1}),
 Q("punct","Punctuality and attendance","scale",{...PE,req:true,section:S2}),
 Q("resp","Sense of responsibility and reliability on duty","scale",{...PE,req:true,section:S2}),
 Q("comm","Communication with patients and families","scale",{...PE,req:true,section:S2}),
 Q("team","Teamwork with colleagues, nurses and staff","scale",{...PE,req:true,section:S2}),
 Q("res","Progress in research (synopsis, dissertation or thesis)","scale",{...PE,req:true,section:S3}),
 Q("log","Logbook and assessments kept up to date","scale",{...PE,req:true,section:S3}),
 Q("all","Overall performance","scale",{...PE,req:true,section:S4}),
 Q("concern","Do you have a concern about this PGT that the DME&T office should know?","mc",{opts:["No","Yes"],req:true,section:S4}),
 Q("strength","Strengths","para",{section:S4,d:"Optional."}),
 Q("improve","Areas to improve","para",{section:S4,d:"Optional."})]}
const sfState=r=>tfState(r),sfIsOpen=r=>tfIsOpen(r);
const sfLink=r=>LIVE?`${pubBase()}?sfb=${encodeURIComponent(r.id)}`:`https://dme.ric.example/supervisor-feedback/${r.id.toLowerCase()}`;
const sfAtTxt=t=>t?fd(String(t).slice(0,10))+(String(t).length>15?" "+String(t).slice(11,16):""):"—";
/* supervisors with PGTs now, and those PGTs */
function sfSups(){const P=new Map(surPop().map(p=>[p.id,p])),M=new Map();
 DB.sups.filter(s=>!s.to&&P.has(s.pid)).forEach(s=>{const f=DB.faculty.find(x=>x.id===s.fid);if(!f)return;if(!M.has(f.id))M.set(f.id,{f,pgts:[]});const o=M.get(f.id);if(!o.pgts.some(p=>p.id===s.pid))o.pgts.push(P.get(s.pid))});
 return[...M.values()].sort((a,b)=>a.f.name.localeCompare(b.f.name))}
function sfWho(r){const R=r.resp||[],S=sfSups().map(o=>({...o,done:o.pgts.filter(p=>R.some(x=>x.fid===o.f.id&&x.pid===p.id))}));
 return{S,all:S.reduce((n,o)=>n+o.pgts.length,0),done:S.reduce((n,o)=>n+o.done.length,0),left:S.filter(o=>o.done.length<o.pgts.length)}}
function sfLog(r,what){r.log=r.log||[];r.log.unshift({at:new Date().toISOString(),by:ME,what});log(`${r.title}: ${what}`,"sfr-"+r.id)}

/* ---------- prototype stand-in for the database functions ---------- */
async function sfApi(fn,args){
 if(LIVE){const r=await SYNC.sb.rpc(fn,args);if(r.error)throw r.error;return r.data}
 const r=sfGet(args.p_round);if(!r)return{error:"not_found"};
 if(fn==="dme_sf_round")return{ok:true,title:r.title,msg:r.msg||"",q:r.q||[],to:r.to||null,open:sfIsOpen(r)};
 if(!sfIsOpen(r))return{error:"closed"};
 if(fn==="dme_sf_list")return{list:sfSups().map(o=>({id:o.f.id,n:facName(o.f),s:o.f.spec||""}))};
 const dg=s=>String(s||"").replace(/\D/g,""),mob=t=>{const x=dg(t);return/^92\d{10}$/.test(x)?"0"+x.slice(2):/^3\d{9}$/.test(x)?"0"+x:x},k=dg(args.p_key);
 const f=DB.faculty.find(x=>x.id===args.p_fid&&k.length>=10&&([x.mobile,x.mobile2].some(m=>m&&mob(m)===mob(k))||(k.length===13&&k===dg(x.cnic))));
 if(!f)return{error:"not_found"};const o=sfSups().find(x=>x.f.id===f.id),pgts=o?o.pgts:[];
 if(fn==="dme_sf_who")return{ok:true,name:facName(f),pgts:pgts.map(p=>({id:p.id,n:p.name,s:p.spec,g:p.program,c:p.code})),done:(r.resp||[]).filter(x=>x.fid===f.id).map(x=>x.pid)};
 const p=pgts.find(x=>x.id===args.p_pid);if(!p)return{error:"not_yours"};
 const keys=new Set((r.q||[]).map(q=>q.k)),a={};Object.entries(args.p_answers||{}).forEach(([k2,v])=>{if(keys.has(k2))a[k2]=v});
 const n=new Date(),pad=x=>String(x).padStart(2,"0");
 r.resp=[...(r.resp||[]).filter(x=>!(x.fid===f.id&&x.pid===p.id)),{id:f.id+"-"+p.id,fid:f.id,pid:p.id,sup:facName(f),pgt:p.name,spec:p.spec,at:`${iso(n)}T${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`,a}];persist();return{ok:true}}

/* ---------- the form supervisors fill (public page, and the preview) ---------- */
let SFPUB={id:"",round:null,list:null,sel:null,q:"",key:"",who:null,pid:"",inApp:false,err:"",vals:{},sent:""};
function sfShell(h){if(SFPUB.inApp){const x=document.getElementById("sfhost");if(x)x.innerHTML=`<div class="flag info">Preview of the form supervisors open from the link. Use a supervisor's mobile number or CNIC on record. Answers sent here are saved in the round.</div>`+h;return}pubShell(h)}
async function sfPublicPage(id){document.body.classList.add("public");SFPUB={...SFPUB,id:id||"",inApp:false};await sfLoad();sfRender()}
async function sfLoad(){let r=null;try{r=await sfApi("dme_sf_round",{p_round:SFPUB.id})}catch(e){}SFPUB.round=r;
 if(r&&r.ok&&r.open){try{const L=await sfApi("dme_sf_list",{p_round:SFPUB.id});SFPUB.list=L&&L.list||null}catch(e){SFPUB.list=null}}}
function vSfPre(){const r=sfGet(route.id);if(!r)return`<div class="panel empty">This round was not found. <a href="#tfb">Back to training feedback</a></div>`;
 if(SFPUB.id!==r.id||!SFPUB.inApp)SFPUB={id:r.id,round:null,list:null,sel:null,q:"",key:"",who:null,pid:"",inApp:true,err:"",vals:{},sent:""};
 setTimeout(async()=>{await sfLoad();sfRender()},0);
 return`<div class="head"><div><h2>Preview: ${esc(r.title)}</h2><p><a href="#sfr-${r.id}">Back to the round</a></p></div></div><div id="sfhost"></div>`}
const sfHead=()=>formHead(null,SFPUB.round&&SFPUB.round.title||"Supervisor's feedback on PGTs","Supervisors · Department of Medical Education and Training");
function sfHitsHtml(){const w=surNorm(SFPUB.q).split(" ").filter(Boolean);if(!w.length)return`<p class="qd" style="margin:4px 0 0">Type the first few letters of your name.</p>`;
 const H=(SFPUB.list||[]).filter(x=>{const W=surNorm(x.n+" "+(x.s||"")).split(" ");return w.every(t=>W.some(z=>z.startsWith(t)))}).slice(0,8);
 return H.length?H.map(x=>`<button type="button" class="surhit" data-sfpick="${esc(x.id)}"><b>${esc(x.n)}</b><span>${esc(x.s||"")}</span></button>`).join(""):`<p class="qd" style="margin:4px 0 0">No match. Try another spelling, or see the DME&T office.</p>`}
const SF_F=`style="display:grid;gap:4px;font-size:14px;font-weight:600;min-width:0"`;
function sfRender(){const R=SFPUB.round,head=sfHead(),err=`<div class="err" id="sferr" role="alert">${esc(SFPUB.err||"")}</div>`;
 if(!R||R.error==="not_found")return sfShell(`<div class="panel fbform">${head}<p>${R?"This link is not valid. Ask the DME&T office for the current link.":"Could not connect. Check the internet and reload the page."}</p></div>`);
 if(!R.open)return sfShell(`<div class="panel fbform">${head}<p>This feedback round is closed. Thank you.</p></div>`);
 const W=SFPUB.who;
 if(!W)return sfShell(`<form class="panel fbform" id="sfid" novalidate>${head}${R.msg?`<div class="flag info" style="white-space:pre-line">${esc(R.msg)}</div>`:""}
  ${SFPUB.sel?`<div class="f" ${SF_F}><span class="req">Your name</span><div class="flag" style="display:flex;gap:10px;justify-content:space-between;align-items:center"><span><b>${esc(SFPUB.sel.n)}</b><br><span class="subt">${esc(SFPUB.sel.s||"")}</span></span><button type="button" class="btn small" data-act="sfp-unpick">Change</button></div></div>`
   :`<div class="f" ${SF_F}><span class="req">Your name</span><input id="sf-q" type="search" autocomplete="off" placeholder="Search your name…" value="${esc(SFPUB.q)}" style="font-size:18px;width:100%"><div id="sf-hits" class="surhits" role="listbox">${sfHitsHtml()}</div></div>`}
  <label class="f"><span class="req">Your mobile number or CNIC</span><input name="key" inputmode="numeric" placeholder="03xx-xxxxxxx or 37405-xxxxxxx-x" value="${esc(SFPUB.key)}" style="font-size:18px"></label>
  <p class="qd" style="margin:0">The mobile number or CNIC the DME&T office has on record.</p>
  ${err}<button class="btn primary" type="button" data-act="sfp-who" style="justify-self:start;font-size:17px;padding:11px 22px">Continue</button>${R.to?`<p class="subt" style="margin:0">Open until ${fd(R.to)}.</p>`:""}</form>`);
 const who=`<div class="flag" style="display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap"><span><b>${esc(W.name)}</b><br><span class="subt">${W.pgts.length} PGT${W.pgts.length===1?"":"s"} under your supervision</span></span><button type="button" class="btn small" data-act="sfp-notme">Not you?</button></div>`;
 const p=W.pgts.find(x=>x.id===SFPUB.pid);
 if(!p){const left=W.pgts.filter(x=>!W.done.includes(x.id)).length;
  return sfShell(`<div class="panel fbform" id="sflist">${head}${who}${SFPUB.sent?`<div class="flag ok">Saved: Dr. ${esc(SFPUB.sent)}. ${left?`${left} to go.`:"All done. Thank you."}</div>`:""}
   ${W.pgts.length?`<p style="margin:0">Tap a PGT to give feedback.${left?"":" You can open one again to change it."}</p><div class="surhits" style="display:grid;gap:8px">${W.pgts.map(x=>`<button type="button" class="surhit" data-sfpgt="${esc(x.id)}"><b>Dr. ${esc(x.n)} ${W.done.includes(x.id)?'<span class="pill p-ric">Done</span>':'<span class="pill p-pend">Not yet</span>'}</b><span>${esc(x.s||"")} · ${esc(x.g||"")}${x.c?" · "+esc(x.c):""}</span></button>`).join("")}</div>`
    :`<p>No PGTs are listed under your supervision. If this is wrong, tell the DME&T office.</p>`}</div>`)}
 sfShell(`<form class="panel fbform" id="sfform" novalidate>${head}${who}
  <div class="flag info" style="display:grid;gap:2px"><b>Dr. ${esc(p.n)}</b><span>${esc(p.s||"")} · ${esc(p.g||"")}${p.c?" · "+esc(p.c):""}</span></div>
  ${W.done.includes(p.id)?`<p class="subt" style="margin:0">You have sent feedback on this PGT in this round. Sending it again replaces it.</p>`:""}
  ${formHtml(R.q||[],SFPUB.vals,"sf-")}
  ${err}<div class="actions"><button class="btn primary" type="button" data-act="sfp-go" style="font-size:17px;padding:11px 22px">Save feedback</button><button class="btn" type="button" data-act="sfp-back">Back to the list</button></div></form>`)}
document.addEventListener("input",e=>{if(e.target.id!=="sf-q")return;SFPUB.q=e.target.value;const h=document.getElementById("sf-hits");if(h)h.innerHTML=sfHitsHtml()});
document.addEventListener("click",async e=>{const pk=e.target.closest("[data-sfpick]"),pg=e.target.closest("[data-sfpgt]"),b=e.target.closest('[data-act^="sfp-"]');if(!pk&&!pg&&!b)return;e.preventDefault();
 const keep=document.querySelector('#sfid [name="key"]');if(keep)SFPUB.key=keep.value;SFPUB.err="";
 if(pk){SFPUB.sel=(SFPUB.list||[]).find(x=>x.id===pk.dataset.sfpick)||null;sfRender();setTimeout(()=>document.querySelector('#sfid [name="key"]')?.focus(),50);return}
 if(pg){SFPUB.pid=pg.dataset.sfpgt;SFPUB.vals={};SFPUB.sent="";sfRender();window.scrollTo(0,0);return}
 const a=b.dataset.act;
 if(a==="sfp-unpick"){SFPUB.sel=null;SFPUB.q="";sfRender();return setTimeout(()=>document.getElementById("sf-q")?.focus(),50)}
 if(a==="sfp-notme"){SFPUB.who=null;SFPUB.key="";SFPUB.sel=null;SFPUB.q="";SFPUB.pid="";SFPUB.sent="";return sfRender()}
 if(a==="sfp-back"){SFPUB.pid="";return sfRender()}
 const er=t=>{SFPUB.err=t;const x=document.getElementById("sferr");if(x)x.textContent=t};
 if(a==="sfp-who"){if(!SFPUB.sel)return er("Search for your name and tap it.");if(SFPUB.key.replace(/\D/g,"").length<10)return er("Enter your 11-digit mobile number or 13-digit CNIC.");
  b.disabled=true;b.textContent="Checking…";let r=null;try{r=await sfApi("dme_sf_who",{p_round:SFPUB.id,p_fid:SFPUB.sel.id,p_key:SFPUB.key.trim()})}catch(x){}
  if(r&&r.ok){SFPUB.who=r;return sfRender()}
  if(r&&r.error==="closed"){SFPUB.round={...SFPUB.round,open:false};return sfRender()}
  SFPUB.err=!r?"Could not connect. Check the internet and try again.":`This mobile number or CNIC does not match our record for ${SFPUB.sel.n}. Use the number you gave the DME&T office, or try your CNIC.`;return sfRender()}
 if(a==="sfp-go"){const fm=document.getElementById("sfform");if(!fm)return;const{vals,missing}=formRead(fm,SFPUB.round.q||[],"sf-");SFPUB.vals=vals;
  if(missing.length)return er("Please answer: "+missing.map(q=>q.t).join("; "));
  b.disabled=true;b.textContent="Saving…";let r=null;try{r=await sfApi("dme_submit_sf",{p_round:SFPUB.id,p_fid:SFPUB.sel.id,p_key:SFPUB.key.trim(),p_pid:SFPUB.pid,p_answers:vals})}catch(x){}
  if(r&&r.ok){const p=SFPUB.who.pgts.find(x=>x.id===SFPUB.pid);if(!SFPUB.who.done.includes(SFPUB.pid))SFPUB.who.done=[...SFPUB.who.done,SFPUB.pid];SFPUB.sent=p?p.n:"";SFPUB.pid="";SFPUB.vals={};sfRender();return window.scrollTo(0,0)}
  b.disabled=false;b.textContent="Save feedback";
  if(r&&r.error==="closed"){SFPUB.round={...SFPUB.round,open:false};return sfRender()}
  return er(!r?"Could not save. Check the internet and press Save again; your answers are still here.":r.error==="not_yours"?"This PGT is no longer listed under your supervision.":"Could not save ("+(r.error||"error")+"). Please see the DME&T office.")}});

/* ---------- results ---------- */
const sfOverall=(r,x)=>{const qs=(r.q||[]).filter(q=>q.type==="scale"),v=qs.map(q=>Number((x.a||{})[q.k])).filter(n=>!isNaN(n)&&n>0);const all=qs.find(q=>q.k==="all");
 if(all&&!isNaN(Number((x.a||{}).all)))return Number(x.a.all);return v.length?v.reduce((s,n)=>s+n,0)/v.length:null};
const sfConcern=x=>(x.a||{}).concern==="Yes";
function sfDetail(r,x){return`<div class="tblwrap"><table class="kv"><tbody>${(r.q||[]).map(q=>{const v=(x.a||{})[q.k];if(qEmpty(v))return"";const t=Array.isArray(v)?v.map(stripOther).join("; "):stripOther(String(v));
 return`<tr><th style="font-weight:500">${esc(q.t)}</th><td class="${q.type==="scale"&&tfLow(Number(v),q)?"d-red":""}">${esc(t)}${q.type==="scale"?` <span class="subt">/ ${q.max}</span>`:""}</td></tr>`}).join("")}</tbody></table></div>`}
function sfResults(r){const R=[...(r.resp||[])].sort((a,b)=>specIdx(a.spec)-specIdx(b.spec)||String(a.pgt).localeCompare(String(b.pgt)));if(!R.length)return`<div class="panel empty">No feedback yet.</div>`;
 const qall=(r.q||[]).find(q=>q.k==="all")||{min:1,max:5};
 return`<div class="panel flush" id="sf-res"><div class="head" style="padding:14px 16px 0"><h3 style="margin:0">Feedback received · ${R.length}</h3><span class="subt">tap a row for the full answers</span></div><div class="tblwrap"><table><thead><tr><th>PGT</th><th>Supervisor</th><th>Overall</th><th>Concern</th><th>Sent</th></tr></thead><tbody>
 ${R.map(x=>{const o=sfOverall(r,x);return`<tr class="sf-row" data-sfrow="${esc(x.id)}" style="cursor:pointer"><td>Dr. ${esc(x.pgt||"")}<div class="subt">${esc(x.spec||"")}</div></td><td>${esc(x.sup||"")}</td><td class="${tfLow(o,qall)?"d-red":""}">${f1(o)}</td><td>${sfConcern(x)?'<span class="pill p-bad">Yes</span>':"No"}</td><td>${sfAtTxt(x.at)}</td></tr><tr data-sfdet="${esc(x.id)}" hidden><td colspan="5">${sfDetail(r,x)}${x.pid?`<p style="margin:6px 0 0"><a href="#pgt-${x.pid}">Open the PGT's profile</a></p>`:""}</td></tr>`}).join("")}</tbody></table></div></div>`}
document.addEventListener("click",e=>{const t=e.target.closest("[data-sfrow]");if(!t||e.target.closest("a"))return;const d=document.querySelector(`[data-sfdet="${CSS.escape(t.dataset.sfrow)}"]`);if(d)d.hidden=!d.hidden});
function sfWhoHtml(r){const W=sfWho(r),can=tfCan();
 return`<div class="panel" id="sf-who" style="display:grid;gap:8px;min-width:0"><div class="toolbar" style="justify-content:space-between"><h3 style="margin:0">Who has sent feedback</h3><span class="pill ${W.done<W.all?"p-bad":"p-ric"}" id="sf-who-n">${W.done} of ${W.all} PGTs</span></div>
  <p class="subt" style="margin:0">Each supervisor gives feedback on each PGT now under their supervision.</p>
  ${W.left.length&&can&&sfIsOpen(r)?`<div class="actions"><button class="btn small primary" data-act="sf-wa" data-id="${r.id}">WhatsApp the ${W.left.length} supervisor${W.left.length===1?"":"s"} not done</button></div>`:""}
  ${W.left.length?`<details ${W.left.length<=15?"open":""}><summary>Not done yet (${W.left.length})</summary><div class="tblwrap"><table id="sf-left"><tbody>${W.left.map(o=>`<tr><td><a href="#fac-${o.f.id}">${esc(facName(o.f))}</a><div class="subt">${esc(o.f.spec||"")}${o.f.mobile?"":" · no mobile number on record"}</div></td><td>${o.done.length} of ${o.pgts.length}</td><td class="subt">${o.pgts.filter(p=>!o.done.includes(p)).map(p=>"Dr. "+esc(p.name)).join(", ")}</td></tr>`).join("")}</tbody></table></div></details>`:`<div class="flag ok">Every supervisor has sent feedback on every PGT.</div>`}</div>`}
const sfAskText=r=>`Dear {name},\nThe DME&T office would like your feedback on the PGTs under your supervision. It takes about 3 minutes for each PGT:\n${sfLink(r)}\nEnter the mobile number you gave the DME&T office.${r.to?` Open until ${fd(r.to)}.`:""}\nDME&T office, RIC`;

/* ---------- pages ---------- */
function vSfb(){const L=[...sfList()].sort((a,b)=>(b.from||b.at||"").localeCompare(a.from||a.at||"")),can=tfCan();
 return`<div class="panel" style="display:grid;gap:8px"><div class="toolbar" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><p style="margin:0">Supervisors give feedback on each PGT under their supervision. Not anonymous: each answer names the supervisor and the PGT.</p>${can?`<button class="btn primary" data-act="sf-new">New round</button>`:""}</div></div>
 ${L.length?`<div class="panel flush"><div class="tblwrap"><table id="sf-rounds"><thead><tr><th>Round</th><th>Dates</th><th>Status</th><th>Done</th><th>Concerns</th></tr></thead><tbody>
 ${L.map(r=>{const W=sfWho(r),c=(r.resp||[]).filter(sfConcern).length;return`<tr class="click" data-href="sfr-${r.id}"><td>${esc(r.title)}</td><td>${r.from?fd(r.from):"—"}${r.to?` to ${fd(r.to)}`:""}</td><td>${tfPill(r)}</td><td>${W.done} of ${W.all} PGTs</td><td>${c?`<span class="pill p-bad">${c}</span>`:"0"}</td></tr>`}).join("")}</tbody></table></div></div>`
 :`<div class="panel empty">No rounds yet.${can?" Press “New round” to start one; you can change the questions before sending the link.":""}</div>`}`}
{const _v=vTfb;vTfb=function(){const t=UI.tfTab==="sf"?"sf":"tf",tabs=`<div class="chips" role="tablist" id="tf-tabs" style="margin:0 0 12px"><button class="chip" data-tftab="tf" aria-pressed="${t==="tf"}">From PGTs (anonymous)</button><button class="chip" data-tftab="sf" aria-pressed="${t==="sf"}">From supervisors</button></div>`;
 if(t==="tf"){const h=_v(),i=h.indexOf("</div></div>")+12;return h.slice(0,i)+tabs+h.slice(i)}
 return`<div class="head"><div><h2>Training feedback</h2><p>Feedback from PGTs on their training, and from supervisors on their PGTs.</p></div></div>${tabs}${vSfb()}`}}
document.addEventListener("click",e=>{const t=e.target.closest("[data-tftab]");if(!t)return;UI.tfTab=t.dataset.tftab;render()});
function vSfr(){const r=sfGet(route.id);if(!r)return`<div class="panel empty">This round was not found. <a href="#tfb">Back to training feedback</a></div>`;
 const can=tfCan(),open=sfIsOpen(r);UI.tfTab="sf";
 return`<p style="margin:0 0 6px"><a href="#tfb">← Training feedback</a></p>
 <div class="head"><div><h2>${esc(r.title)} ${tfPill(r)}</h2><p>Supervisors' feedback on their PGTs · ${r.from?`from ${fd(r.from)}`:""}${r.to?` to ${fd(r.to)}`:" · no closing date"} · ${(r.q||[]).length} questions</p></div>
 <div class="actions">${can?`<button class="btn ${open?"":"primary"}" data-act="sf-toggle" data-id="${r.id}">${r.open?"Close the round":"Open the round"}</button><button class="btn" data-act="sf-edit" data-id="${r.id}">Dates and message</button><a class="btn" href="#sfedit-${r.id}">Questions</a>`:""}<a class="btn" href="#sfpre-${r.id}">Preview form</a>${xbtn("sfb:"+r.id,"Download results")}</div></div>
 <div class="panel" style="display:grid;gap:8px"><div class="toolbar" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><b>Link for supervisors</b><span class="actions"><button class="btn small" data-act="sf-copy" data-id="${r.id}">Copy link</button><button class="btn small" data-act="sf-qr" data-id="${r.id}">QR code</button></span></div>
  <div class="code" style="word-break:break-all" id="sf-link">${esc(sfLink(r))}</div></div>
 ${sfWhoHtml(r)}${sfResults(r)}`}
EXPORTS.sfb=id=>{const r=sfGet(id)||{q:[],resp:[]},qs=r.q||[],val=v=>Array.isArray(v)?v.map(stripOther).join("; "):v==null?"":stripOther(v);
 return{file:`${r.title||"Supervisor feedback"}`,sheets:[sheetFrom("Feedback",(r.resp||[]).map(x=>{const o={"PGT":"Dr. "+(x.pgt||""),"Specialty":x.spec||"","Supervisor":x.sup||"","Sent":sfAtTxt(x.at)};qs.forEach(q=>o[q.t]=val((x.a||{})[q.k]));return o}))]}};

/* ---------- rounds: new, dates and message, open and close, link, WhatsApp ---------- */
function sfSheet(r){const isNew=!r;r=r||{title:`Supervisors' feedback on PGTs, ${mLabel(tfToday().slice(0,7))}`,from:tfToday(),to:addD(tfToday(),14),msg:""};
 openSheet(isNew?"New round: supervisors' feedback":"Dates and message",`<label class="f"><span class="req">Title</span><input name="title" value="${esc(r.title)}"></label>
  <div class="grid2"><label class="f">Opens on<input type="date" name="from" value="${esc(r.from||"")}"></label><label class="f">Closes after <span class="h">optional</span><input type="date" name="to" value="${esc(r.to||"")}"></label></div>
  <label class="f">Message at the top of the form <span class="h">optional</span><textarea name="msg" rows="3">${esc(r.msg||"")}</textarea></label>
  ${isNew?`<p class="subt" style="margin:0">${sfList().length?"The questions are copied from the last round.":"The standard questions are used."} You can change them before sending the link.</p>`:""}`,()=>{
  const fm=document.getElementById("sheetform"),g=n=>fm[n].value.trim(),er=t=>{document.getElementById("sheeterr").textContent=t;return false};
  if(!g("title"))return er("Write a title.");if(g("to")&&g("from")&&g("to")<g("from"))return er("The closing date is before the opening date.");
  if(isNew){const last=[...sfList()].sort((a,b)=>(b.at||"").localeCompare(a.at||""))[0];
   const n={id:uid("SF"),title:g("title"),from:g("from"),to:g("to"),msg:g("msg"),open:true,q:last&&(last.q||[]).length?JSON.parse(JSON.stringify(last.q)):sfDefQ(),resp:[],at:new Date().toISOString(),by:ME,log:[]};
   sfList().push(n);sfLog(n,"Round opened");setTimeout(()=>go("sfr-"+n.id),0);return}
  Object.assign(r,{title:g("title"),from:g("from"),to:g("to"),msg:g("msg")});sfLog(r,"Dates and message changed")},isNew?"Open the round":"Save")}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="sf-new"],[data-act="sf-edit"],[data-act="sf-toggle"],[data-act="sf-copy"],[data-act="sf-qr"],[data-act="sf-wa"]');if(!b||!DB)return;e.preventDefault();e.stopImmediatePropagation();
 const a=b.dataset.act,r=sfGet(b.dataset.id);
 if(a==="sf-new")return tfCan()?sfSheet(null):null;if(!r)return;
 if(a==="sf-copy")return copyText(sfLink(r),b);
 if(a==="sf-qr"){const url=sfLink(r);document.getElementById("overlay").innerHTML=`<div class="scrim" data-act="close"></div><div class="qrfull" role="dialog" aria-modal="true" aria-label="QR code"><div class="code">Scan to open the feedback form</div><h2>${esc(r.title)}</h2><div class="qrbig">${qrSvg(url,10)}</div><div class="code" style="font-size:13px;word-break:break-all">${esc(url)}</div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="btn" data-act="close">Close</button></div></div>`;return}
 if(!tfCan())return;
 if(a==="sf-edit")return sfSheet(r);
 if(a==="sf-toggle"){r.open=!r.open;if(r.open&&r.to&&r.to<tfToday())r.to="";sfLog(r,r.open?"Round opened":"Round closed");persist();toast(r.open?"Round open":"Round closed");return render()}
 if(a==="sf-wa"){const L=sfWho(r).left.map(o=>recFac(o.f));UI.msg.text=sfAskText(r);msgSet(L,"sfb");toast(`${L.length} added to WhatsApp message`)}},true);

/* ---------- questions editor ---------- */
function vSfEdit(){const r=sfGet(route.id);if(!r)return`<div class="panel empty">This round was not found. <a href="#tfb">Back to training feedback</a></div>`;
 if(!tfCan())return`<div class="panel empty">Only DME&T staff who can save can change the questions. <a href="#sfr-${r.id}">Back</a></div>`;
 if(!UI.fd||UI.fd.kind!=="sf"||UI.fd.id!==r.id)UI.fd={id:r.id,kind:"sf",qs:JSON.parse(JSON.stringify(r.q||sfDefQ()))};
 const qs=UI.fd.qs,secs=[...new Set(qs.map(q=>q.section).filter(Boolean))];
 return`<p style="margin:0 0 6px"><a href="#sfr-${r.id}">← ${esc(r.title)}</a></p>
 <div class="head"><div><h2>Questions for supervisors</h2><p>A rating question with the key “all” is shown as the overall score; “Do you have a concern…” answered Yes is flagged.</p></div><div class="actions"><button class="btn" data-act="fe-reset">Reset to standard</button><button class="btn primary" data-act="fe-save">Save questions</button></div></div>
 ${(r.resp||[]).length?`<div class="flag warn">${(r.resp||[]).length} answers have already been sent. Changing a question's wording changes it for them too; adding questions is safe.</div>`:""}
 <datalist id="fe-secs">${secs.map(s=>`<option value="${esc(s)}">`).join("")}</datalist>
 <div id="sf-qs" style="display:grid;gap:12px">${qs.map((q,i)=>qCard(q,i,qs.length)).join("")}</div>
 <div class="actions"><button class="btn primary" data-act="fe-add">Add question</button><button class="btn" data-act="fe-save">Save questions</button></div>`}
document.addEventListener("click",e=>{if(typeof route==="undefined"||route.v!=="sfedit")return;const b=e.target.closest('[data-act^="fe-"]');if(!b||!UI.fd||UI.fd.kind!=="sf")return;e.preventDefault();e.stopImmediatePropagation();
 const a=b.dataset.act,r=sfGet(UI.fd.id);if(!r)return;
 if(a==="fe-reset"){if(!confirm("Replace these questions with the standard ones?"))return;UI.fd.qs=sfDefQ();return render()}
 if(a==="fe-save"){readFormDraft();const qs=UI.fd.qs;const bad=qs.findIndex(q=>!q.t.trim());if(bad>=0)return toast(`Question ${bad+1} has no text`);
  const few=qs.findIndex(q=>["mc","dd"].includes(q.type)&&qOpts(q).length<2&&!q.other);if(few>=0)return toast(`Question ${few+1} needs at least two options`);
  const badC=qs.findIndex((q,j)=>(q.show||[]).some(c=>!c.v.length||qs.findIndex(x=>x.k===c.k)>=j));if(badC>=0)return toast(`Question ${badC+1}: tick at least one answer in “Show only when”, and keep the question it depends on above it`);
  qs.forEach(q=>{if(!CHOICE.has(q.type)&&!["short","list"].includes(q.type))q.opts=[];if(q.type==="scale"&&+q.max<=+q.min)q.max=+q.min+1;if(q.show&&!q.show.length)delete q.show});
  r.q=qs;sfLog(r,`Questions changed: ${qs.length} questions`);UI.fd=null;persist();toast("Questions saved");return go("sfr-"+r.id)}
 formEditAction(a,b)},true);

/* ---------- on the PGT's profile ---------- */
function sfProfileHtml(p){const L=[];sfList().forEach(r=>(r.resp||[]).filter(x=>x.pid===p.id).forEach(x=>L.push({r,x})));if(!L.length)return"";
 L.sort((a,b)=>String(b.x.at||"").localeCompare(String(a.x.at||"")));const qall=o=>(o.r.q||[]).find(q=>q.k==="all")||{min:1,max:5};
 return`<div class="panel" id="pgt-sfb" style="display:grid;gap:8px"><h3 style="margin:0">Supervisor's feedback</h3>${L.slice(0,4).map(o=>{const v=sfOverall(o.r,o.x);return`<details><summary><b>${esc(o.r.title)}</b> · ${esc(o.x.sup||"")} · overall <span class="${tfLow(v,qall(o))?"d-red":""}">${f1(v)}</span>${sfConcern(o.x)?' <span class="pill p-bad">Concern</span>':""} <span class="subt">${sfAtTxt(o.x.at)}</span></summary>${sfDetail(o.r,o.x)}</details>`}).join("")}</div>`}
{const _v=vPgt;vPgt=function(){const h=_v(),p=DB.pgts.find(x=>x.id===route.id);if(!p||h.includes('id="pgt-sfb"'))return h;const s=sfProfileHtml(p);if(!s)return h;const a='<div class="panel"><h3>Personal</h3>';return h.includes(a)?h.replace(a,s+a):h+s}}
{const _v=vTfr;vTfr=function(){UI.tfTab="tf";return _v()}}
