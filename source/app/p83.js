/* =====================================================================
   P83 · WEEKLY ATTENDANCE REVIEW BY EACH DEPARTMENT
   Duty rosters differ (morning, evening, night; swaps that are not on
   paper), so the machine alone cannot say who was really absent. Each
   week the office sends each department's focal person a link
   (?brev=<id>.<key>) to that department's week: every PGT's days, with
   absent, late and short days marked. The focal person says, for each
   marked day, what happened (night duty, duty swapped, absent...), and
   each PGT's shift that week. The office then accepts the answers: the
   accepted days become excuses (DB.bioex), absences stay absences.
   Records: DB.biorev, one per department and week (its own collection):
   {id,key,spec,from,to,rows:[{pid,n,no,days:[{d,s,i,o,h,w,x}]}],
    focal,sentAt,ans,ansBy,ansAt,closed,applied,log}
   The week (Monday to Sunday) is copied into the record when it is made,
   so the link works without the app's attendance rules.
   Focal persons: DB.settings.bioFocal {spec:{name,mobile}}.
   Database: sql/18_sup_feedback_bio_review.sql (dme_brev_get, dme_brev_submit).
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("biorev"))ARR_COLLS.push("biorev");
const brevList=()=>{if(!DB.biorev)DB.biorev=[];return DB.biorev};
const brevGet=id=>brevList().find(r=>r.id===id);
const brevFocal=()=>{if(!DB.settings.bioFocal)DB.settings.bioFocal={};return DB.settings.bioFocal};
const BREV_WHY=["Was on duty (punch missed)","Evening duty","Night duty","Off after night duty","Duty swapped or changed","On leave","Official duty elsewhere","Absent","Other"];
const BREV_SHIFT=["Morning","Evening","Night","Mixed"];
const BREV_FLAG=new Set(["Absent","Late"]);
/* Monday of the week holding a date */
const brevMon=d=>{const x=P(d),g=(x.getDay()+6)%7;x.setDate(x.getDate()-g);return iso(x)};
UI.brW=UI.brW||bioAdd(brevMon(iso(TODAY)),-7);
const brevWeekTxt=(a,b)=>`${P(a).toLocaleDateString("en-GB",{day:"numeric",month:"short"})} to ${fd(b)}`;
const brevDayTxt=d=>P(d).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
const brevKey=()=>{const a=new Uint8Array(12);(window.crypto||{}).getRandomValues?crypto.getRandomValues(a):a.forEach((_,i)=>a[i]=Math.random()*256|0);return[...a].map(x=>x.toString(16).padStart(2,"0")).join("")};
const brevLink=r=>LIVE?`${pubBase()}?brev=${encodeURIComponent(r.id)}.${r.key}`:`https://dme.ric.example/attendance-review/${r.id.toLowerCase()}`;
/* a day needs a word from the department: absent, late, short day, no out punch */
const brevNeeds=x=>BREV_FLAG.has(x.s)||!!x.x;
/* the week's rows for one department, from the machine and the app's rules */
function brevRows(spec,from){const to=bioAdd(from,6),last=to<iso(TODAY)?to:bioAdd(iso(TODAY),-1),M=new Map();
 for(let D=from;D<=last;D=bioAdd(D,1))bioDay(D).rows.filter(r=>r.p.spec===spec).forEach(r=>{if(!M.has(r.p.id))M.set(r.p.id,{pid:r.p.id,n:r.p.name,no:r.no||"",days:[]});
  M.get(r.p.id).days.push({d:D,s:r.st,i:bioHM(r.first),o:bioHM(r.last),h:r.hrs,w:r.why||(r.ex?r.ex.why:""),x:r.why||r.ex?"":r.notes.filter(n=>!/^\d+ min after/.test(n)).join("; ")})});
 return[...M.values()].filter(o=>o.days.some(x=>!x.w||x.s==="Came (not on duty)")).sort((a,b)=>a.n.localeCompare(b.n))}
const brevSpecs=()=>specNames(1).filter(s=>surPop().some(p=>p.spec===s));
const brevFind=(spec,from)=>brevList().find(r=>r.spec===spec&&r.from===from);
function brevState(r){if(!r)return["Not sent","p-done"];if(r.applied)return["Done","p-ric"];if(r.ansAt)return["Answered","p-pend"];return["Waiting","p-pause"]}
const brevCount=r=>{let n=0;(r.rows||[]).forEach(o=>o.days.forEach(x=>{if(brevNeeds(x))n++}));return n};
function brevLog(r,what){r.log=r.log||[];r.log.unshift({at:new Date().toISOString(),by:ME,what});log(`Attendance review, ${r.spec}, week of ${fd(r.from)}: ${what}`,"brev-"+r.id)}

/* ---------- the week view on the attendance page ---------- */
function brevHtml(){const from=UI.brW,to=bioAdd(from,6),can=!isViewer();
 const bar=`<div class="panel" style="display:grid;gap:10px"><div class="toolbar" style="flex-wrap:wrap;gap:8px"><div class="chips">${[["day","Day"],["month","Month"],["week","Weekly review"]].map(([k,l])=>`<button class="chip" data-bioview="${k}" aria-pressed="${UI.bioView===k}">${l}</button>`).join("")}</div>
  <button class="btn small" data-brw="-7" aria-label="Previous week">‹</button><b id="brev-week">${brevWeekTxt(from,to)}</b><button class="btn small" data-brw="7" aria-label="Next week">›</button>${can?`<button class="btn small" data-act="brev-focal">Focal persons</button>`:""}</div>
  <p class="subt" style="margin:0">Each department's focal person reviews the week: for every day that does not fit the usual duty they choose the duty the PGT actually did (evening ER, night ER, 24-hour, post-call off, absent…). The result is worked out from the punches; you then accept it.</p></div>`;
 if(from>iso(TODAY))return bar+`<div class="panel empty">This week has not started yet.</div>`;
 if(!bioHave(from,to))return bar+`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const F=brevFocal();
 return bar+`<div class="panel flush"><div class="tblwrap"><table id="brev-list"><thead><tr><th>Department</th><th>Focal person</th><th>Days to review</th><th>Status</th><th></th></tr></thead><tbody>
 ${brevSpecs().map(s=>{const r=brevFind(s,from),f=F[s]||{},n=r?brevCount(r):brevRows(s,from).reduce((k,o)=>k+o.days.filter(brevNeeds).length,0),[st,pc]=brevState(r);
  return`<tr><td>${esc(s)}</td><td>${f.name?esc(f.name)+(f.mobile?`<div class="subt">${esc(f.mobile)}</div>`:""):`<span class="subt">not set</span>`}</td><td>${n}</td><td><span class="pill ${pc}">${st}</span>${r&&r.ansAt?`<div class="subt">by ${esc(r.ansBy||"")}, ${sfAtTxt(r.ansAt)}</div>`:""}</td>
  <td class="actions">${r?`<a class="btn small" href="#brev-${r.id}">Open</a>`:can?`<button class="btn small primary" data-act="brev-make" data-spec="${esc(s)}">Make the link</button>`:""}${r&&can&&!r.applied?`<button class="btn small" data-act="brev-send" data-id="${r.id}">WhatsApp</button>`:""}</td></tr>`}).join("")||`<tr><td colspan="5" class="subt">No departments with PGTs in training.</td></tr>`}</tbody></table></div></div>`}
function brevMake(spec,from){const r={id:uid("BR"),key:brevKey(),spec,from,to:bioAdd(from,6),rows:brevRows(spec,from),focal:{...(brevFocal()[spec]||{})},ans:{},at:new Date().toISOString(),by:ME,log:[]};
 brevList().push(r);brevLog(r,"Review link made");persist();return r}
const brevAsk=r=>`Dear {name},\nPlease review the attendance of ${r.spec} PGTs for the week ${brevWeekTxt(r.from,r.to)}. For each day that does not fit the usual duty, choose the duty the PGT actually did (evening ER, night ER, 24-hour, post-call off…):\n${brevLink(r)}\nPlease send it by Tuesday.\nDME&T office, RIC`;
function brevSend(r){const f=r.focal&&r.focal.name?r.focal:(brevFocal()[r.spec]||{});if(!f.mobile){toast("Add the focal person's mobile number first");return sheetBrevFocal()}
 const rec={key:"bf:"+r.spec,kind:"Focal person",name:f.name||"Focal person",mobile:f.mobile,href:"brev-"+r.id,sub:r.spec,vars:{name:f.name||"",first:f.name||"",pgtid:"",roll:"",specialty:r.spec,programme:"",supervisor:"",year:""}};
 r.sentAt=new Date().toISOString();brevLog(r,`Link sent to ${f.name||"the focal person"}`);persist();UI.msg.text=brevAsk(r);msgSet([rec],"brev")}
function sheetBrevFocal(){const F=brevFocal();
 openSheet("Focal persons for the weekly review",`<p class="subt" style="margin:0">One person in each department who knows the duty roster. The review link goes to them on WhatsApp.</p>
  ${brevSpecs().map((s,i)=>`<fieldset class="pfsec" style="min-width:0"><legend>${esc(s)}</legend><div class="grid2"><label class="f">Name<input name="fn${i}" value="${esc((F[s]||{}).name||"")}" placeholder="e.g. Dr. … (senior registrar)"></label><label class="f">WhatsApp number<input name="fm${i}" inputmode="tel" value="${esc((F[s]||{}).mobile||"")}" placeholder="03xx-xxxxxxx"></label></div></fieldset>`).join("")}`,()=>{
  const out={...F};brevSpecs().forEach((s,i)=>{const n=fv("fn"+i),m=fv("fm"+i);if(n||m)out[s]={name:n,mobile:m};else delete out[s]});DB.settings.bioFocal=out;log("Attendance review: focal persons changed","bio");toast("Saved")})}
document.addEventListener("click",e=>{const t=e.target.closest("[data-brw],[data-act^='brev-']");if(!t||!DB||document.body.classList.contains("public"))return;
 if(t.dataset.brw){UI.brW=bioAdd(UI.brW,+t.dataset.brw);render();return}
 e.preventDefault();e.stopImmediatePropagation();const a=t.dataset.act;if(isViewer())return;
 if(a==="brev-focal")return sheetBrevFocal();
 if(a==="brev-make"){const r=brevFind(t.dataset.spec,UI.brW)||brevMake(t.dataset.spec,UI.brW);return go("brev-"+r.id)}
 const r=brevGet(t.dataset.id);if(!r)return;
 if(a==="brev-send")return brevSend(r);
 if(a==="brev-copy")return copyText(brevLink(r),t);
 if(a==="brev-refresh"){if(!bioHave(r.from,r.to))return toast("Loading punches… press again in a moment");r.rows=brevRows(r.spec,r.from);brevLog(r,"Refreshed from the machine");persist();toast("Refreshed");return render()}
 if(a==="brev-apply"){const n=brevApply(r);toast(n?`${n} day${n===1?"":"s"} updated`:"Saved; no days changed");return render()}
 if(a==="brev-reopen"){r.closed=false;delete r.applied;brevLog(r,"Opened again for the department");persist();return render()}
 if(a==="brev-close"){r.closed=true;brevLog(r,"Closed without answers");persist();return render()}},true);

/* ---------- one department's week: answers, accept ---------- */
const brevAns=(r,pid,d)=>(r.ans||{})[pid+"|"+d]||null;
const brevOk=a=>!!(a&&a.w&&a.w!=="Absent");
function vBrev(){const r=brevGet(route.id);if(!r)return`<div class="panel empty">This review was not found. <a href="#bio">Back to attendance</a></div>`;UI.bioView="week";
 const can=!isViewer(),[st,pc]=brevState(r),ex=new Set(bioEx().map(x=>x.pid+"|"+x.date));
 return`<p style="margin:0 0 6px"><a href="#bio">← PGT attendance</a></p>
 <div class="head"><div><h2>${esc(r.spec)}: week of ${brevWeekTxt(r.from,r.to)} <span class="pill ${pc}">${st}</span></h2><p>${r.focal&&r.focal.name?`Focal person: ${esc(r.focal.name)}. `:""}${r.ansAt?`Answered by ${esc(r.ansBy||"")} on ${sfAtTxt(r.ansAt)}.`:r.sentAt?`Link sent ${fdt(r.sentAt)}; no answer yet.`:"Link not sent yet."}</p></div>
 <div class="actions">${can&&!r.applied?`<button class="btn" data-act="brev-send" data-id="${r.id}">Send on WhatsApp</button><button class="btn" data-act="brev-copy" data-id="${r.id}">Copy link</button>${!r.ansAt?`<button class="btn" data-act="brev-refresh" data-id="${r.id}">Refresh from the machine</button>`:""}`:""}<a class="btn" href="#brevpre-${r.id}">What the department sees</a>${can&&r.ansAt&&!r.applied?`<button class="btn primary" data-act="brev-apply" data-id="${r.id}">Accept the ticked answers</button>`:""}${can&&(r.applied||r.closed)?`<button class="btn" data-act="brev-reopen" data-id="${r.id}">Open again for the department</button>`:""}</div></div>
 ${r.applied?`<div class="flag ok">Accepted on ${fdt(r.applied.at)} by ${esc(r.applied.by)}: ${r.applied.n} day${r.applied.n===1?"":"s"} excused, ${r.applied.abs||0} absence${r.applied.abs===1?"":"s"} confirmed.</div>`:""}
 ${(r.ans||{}).note?`<div class="flag info"><b>Note from the department:</b> ${esc(r.ans.note)}</div>`:""}
 <div class="panel flush"><div class="tblwrap"><table id="brev-tbl"><thead><tr><th>PGT</th><th>Shift</th><th>Day</th><th>Machine</th><th>Department says</th>${can&&r.ansAt&&!r.applied?"<th>Accept</th>":""}</tr></thead><tbody>
 ${(r.rows||[]).map(o=>{const D=o.days.filter(brevNeeds),sh=brevAns(r,o.pid,"shift");if(!D.length)return`<tr><td><a href="#pgt-${o.pid}">Dr. ${esc(o.n)}</a></td><td>${sh?esc(sh.w):"—"}</td><td colspan="${can&&r.ansAt&&!r.applied?4:3}" class="subt">Nothing to review this week</td></tr>`;
  return D.map((x,i)=>{const a=brevAns(r,o.pid,x.d),done=ex.has(o.pid+"|"+x.d);return`<tr>${i?"":`<td rowspan="${D.length}"><a href="#pgt-${o.pid}">Dr. ${esc(o.n)}</a>${o.no?`<div class="subt">No. ${esc(o.no)}</div>`:""}</td><td rowspan="${D.length}">${sh?esc(sh.w):"—"}</td>`}
   <td>${brevDayTxt(x.d)}</td><td><span class="pill ${BIO_PILL[x.s]||"p-done"}">${esc(x.s)}</span>${x.i?`<div class="subt">${x.i}${x.o?"–"+x.o:""}${x.x?" · "+esc(x.x):""}</div>`:x.x?`<div class="subt">${esc(x.x)}</div>`:""}</td>
   <td>${a&&a.w?`<b class="${a.w==="Absent"?"d-red":""}">${esc(a.w)}</b>${a.n?`<div class="subt">${esc(a.n)}</div>`:""}`:`<span class="subt">${r.ansAt?"no answer":"—"}</span>`}${done?`<div class="subt">excused</div>`:""}</td>
   ${can&&r.ansAt&&!r.applied?`<td>${brevOk(a)&&!done?`<input type="checkbox" class="brev-ok" data-k="${esc(o.pid+"|"+x.d)}" checked aria-label="Accept">`:""}</td>`:""}</tr>`}).join("")}).join("")||`<tr><td colspan="6" class="subt">No PGTs in this department this week.</td></tr>`}</tbody></table></div></div>`}
function brevApply(r){const keep=new Set([...document.querySelectorAll(".brev-ok")].filter(c=>c.checked).map(c=>c.dataset.k));let n=0,abs=0;
 (r.rows||[]).forEach(o=>o.days.filter(brevNeeds).forEach(x=>{const k=o.pid+"|"+x.d,a=brevAns(r,o.pid,x.d);
  if(a&&a.w==="Absent"){abs++;return}if(!keep.has(k)||!brevOk(a))return;if(bioEx().some(e=>e.pid===o.pid&&e.date===x.d))return;
  bioEx().push({id:uid("BX"),pid:o.pid,date:x.d,why:"Department review: "+a.w,note:[a.n,`answered by ${r.ansBy||"the department"}`].filter(Boolean).join("; "),by:ME,at:new Date().toISOString(),rev:r.id});n++}));
 r.applied={at:new Date().toISOString(),by:ME,n,abs};r.closed=true;brevLog(r,`Answers accepted: ${n} days excused, ${abs} absences confirmed`);persist();return n}

/* ---------- the page the focal person opens (no sign-in; the link carries a key) ---------- */
let BRPUB={id:"",key:"",r:null,err:"",done:false,inApp:false};
async function brevApi(fn,args){if(LIVE){const x=await SYNC.sb.rpc(fn,args);if(x.error)throw x.error;return x.data}
 const r=brevGet(args.p_id);if(!r||r.key!==args.p_key)return{error:"not_found"};
 if(fn==="dme_brev_get"){const c={...r};delete c.key;delete c.log;return{ok:true,r:JSON.parse(JSON.stringify(c))}}
 if(r.closed)return{error:"closed"};if(String(args.p_by||"").trim().length<3)return{error:"name"};
 const n=new Date(),pad=x=>String(x).padStart(2,"0");r.ans=args.p_ans;r.ansBy=String(args.p_by).trim();r.ansAt=`${iso(n)}T${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`;persist();return{ok:true}}
async function brevPublicPage(v,inApp){if(!inApp)document.body.classList.add("public");const s=String(v||""),i=s.indexOf(".");BRPUB={id:i>0?s.slice(0,i):s,key:i>0?s.slice(i+1):"",r:null,err:"",done:false,inApp:!!inApp,msg:""};
 let x=null;try{x=await brevApi("dme_brev_get",{p_id:BRPUB.id,p_key:BRPUB.key})}catch(e){}BRPUB.r=x&&x.ok?x.r:null;BRPUB.err=x?(x.ok?"":"bad"):"net";brevPubRender()}
function vBrevPre(){const r=brevGet(route.id);if(!r)return`<div class="panel empty">Not found.</div>`;if(!(BRPUB.inApp&&BRPUB.id===r.id))setTimeout(()=>brevPublicPage(r.id+"."+r.key,true),0);else setTimeout(brevPubRender,0);
 return`<div class="head"><div><h2>Preview: what the focal person sees</h2><p><a href="#brev-${r.id}">Back to the review</a></p></div></div><div class="flag info">Answers sent here are saved in the review.</div><div id="brhost"></div>`}
function brevShell(h){if(BRPUB.inApp){const x=document.getElementById("brhost");if(x)x.innerHTML=h;return}pubShell(h)}
function brevPubRender(){const R=BRPUB.r,head=formHead(null,"Weekly attendance review",R?`${esc(R.spec)} · ${brevWeekTxt(R.from,R.to)}`:"Department of Medical Education and Training");
 if(!R)return brevShell(`<div class="panel fbform">${head}<p>${BRPUB.err==="net"?"Could not connect. Check the internet and reload the page.":"This link is not valid. Ask the DME&T office for the current link."}</p></div>`);
 if(BRPUB.done)return brevShell(`<div class="panel fbform" id="brev-thanks">${head}<div class="flag ok" style="display:grid;gap:6px;text-align:center;padding:22px"><b style="font-size:21px">Thank you</b><span>Your review is with the DME&T office. You can open the link again to change it until the office closes it.</span></div></div>`);
 if(R.closed)return brevShell(`<div class="panel fbform">${head}<p>The DME&T office has closed this review. Thank you.</p></div>`);
 const A=R.ans||{},sel=(name,opts,v,ph)=>`<select name="${name}" style="width:100%"><option value="">${ph}</option>${opts.map(o=>`<option ${v===o?"selected":""}>${esc(o)}</option>`).join("")}</select>`;
 const cards=(R.rows||[]).map(o=>{const D=o.days.filter(brevNeeds),sh=(A[o.pid+"|shift"]||{}).w||"";
  const line=o.days.map(x=>`<span class="code" style="white-space:nowrap">${brevDayTxt(x.d).split(" ")[0]} ${x.w&&x.s!=="Came (not on duty)"?esc(x.w):x.i?x.i+(x.o?"–"+x.o:""):esc(x.s)}</span>`).join(" · ");
  return`<fieldset class="pfsec brev-pgt" style="min-width:0;display:grid;gap:8px"><legend>Dr. ${esc(o.n)}</legend><p class="subt" style="margin:0;line-height:1.6">${line}</p>
   <label class="f">Shift this week${sel(`sh|${o.pid}`,BREV_SHIFT,sh,"Choose…")}</label>
   ${D.length>1?`<label class="f">Same answer for all ${D.length} days <span class="h">fills the days not answered yet</span><select data-brall="${esc(o.pid)}" style="width:100%"><option value="">Choose…</option>${BREV_WHY.map(w=>`<option>${esc(w)}</option>`).join("")}</select></label>`:""}
   ${D.map(x=>{const a=A[o.pid+"|"+x.d]||{};return`<div style="display:grid;gap:6px;border-top:1px solid var(--line);padding-top:8px"><b>${brevDayTxt(x.d)}: <span class="${x.s==="Absent"?"d-red":""}">${esc(x.s)}</span>${x.i?` <span class="subt">${x.i}${x.o?"–"+x.o:""}</span>`:""}${x.x?` <span class="subt">· ${esc(x.x)}</span>`:""}</b>
    <label class="f"><span class="req">What happened?</span>${sel(`w|${o.pid}|${x.d}`,BREV_WHY,a.w||"","Choose…")}</label><input name="n|${o.pid}|${x.d}" value="${esc(a.n||"")}" placeholder="Note (optional), e.g. swapped with Dr. …" aria-label="Note"></div>`}).join("")||`<p class="subt" style="margin:0">Nothing to explain this week.</p>`}</fieldset>`}).join("");
 const need=(R.rows||[]).reduce((k,o)=>k+o.days.filter(brevNeeds).length,0);
 brevShell(`<form class="panel fbform" id="brevform" novalidate>${head}
  <div class="flag info" style="display:grid;gap:4px"><span>Below is what the fingerprint machine shows for each PGT. For each day marked <b>Absent</b> or <b>Late</b> (or with a missing punch), tell us what happened. Choose <b>Absent</b> only if the PGT really was not on duty.</span><span>${need} day${need===1?"":"s"} to review.</span></div>
  ${R.ansAt?`<p class="subt" style="margin:0">Sent by ${esc(R.ansBy||"")} on ${sfAtTxt(R.ansAt)}. You can change it and send it again.</p>`:""}
  ${cards||`<p>No PGTs listed for this week.</p>`}
  <label class="f">Anything else <span class="h">optional</span><textarea name="note" rows="2">${esc(A.note||"")}</textarea></label>
  <label class="f"><span class="req">Your name</span><input name="by" value="${esc(R.ansBy||"")}" placeholder="Dr. …"></label>
  <div class="err" id="breverr" role="alert">${esc(BRPUB.msg||"")}</div><button class="btn primary" type="button" data-act="brp-go" style="justify-self:start;font-size:17px;padding:11px 22px">Send to the DME&T office</button></form>`)}
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act="brp-go"]');if(!b)return;e.preventDefault();const fm=document.getElementById("brevform");if(!fm)return;
 const er=t=>{BRPUB.msg=t;document.getElementById("breverr").textContent=t},R=BRPUB.r,ans={},miss=[];
 fm.querySelectorAll("select[name],input[name],textarea[name]").forEach(el=>{const[k,pid,d]=el.name.split("|"),v=el.value.trim();
  if(k==="sh"&&v)ans[pid+"|shift"]={w:v};if(k==="w"){if(v)ans[pid+"|"+d]={...(ans[pid+"|"+d]||{}),w:v};else miss.push(pid)}if(k==="n"&&v)ans[pid+"|"+d]={...(ans[pid+"|"+d]||{}),n:v};if(k==="note"&&v)ans.note=v});
 Object.keys(ans).forEach(k=>{if(k!=="note"&&!ans[k].w)delete ans[k]});
 const by=(fm.by.value||"").trim();if(miss.length){const o=(R.rows||[]).find(x=>x.pid===miss[0]);return er(`Choose what happened on every marked day${o?` (first: Dr. ${o.n})`:""}.`)}
 if(by.length<3)return er("Write your name.");
 b.disabled=true;b.textContent="Sending…";let x=null;try{x=await brevApi("dme_brev_submit",{p_id:BRPUB.id,p_key:BRPUB.key,p_by:by,p_ans:ans})}catch(z){}
 b.disabled=false;b.textContent="Send to the DME&T office";
 if(x&&x.ok){BRPUB.done=true;BRPUB.msg="";window.scrollTo(0,0);return brevPubRender()}
 if(x&&x.error==="closed"){BRPUB.r={...R,closed:true};return brevPubRender()}
 er(!x?"Could not send. Check the internet and press Send again; your answers are still here.":"Could not send ("+x.error+"). Please call the DME&T office.")});
document.addEventListener("change",e=>{const t=e.target.closest("[data-brall]");if(!t||!t.value)return;const fs=t.closest(".brev-pgt");fs.querySelectorAll(`select[name^="w|${CSS.escape(t.dataset.brall)}|"]`).forEach(s=>{if(!s.value)s.value=t.value});t.value=""});
