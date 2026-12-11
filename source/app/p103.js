/* =====================================================================
   P103 · FEEDBACK ON PROFILES, DELETE ROUNDS AND REVIEWS, PREVIEW
   1. Duty from punches is off for every department (also Cardiology)
      unless someone switches it on again in PGT attendance → Duty hours
      (the setting is read only when saved from this version: x.v2).
      The times stay as they were.
   2. Supervisors' feedback on a PGT: every round on the PGT's profile,
      each question with its answer, and how the PGT compares with the
      department and all PGTs in that round.
   3. PGTs' feedback on a supervisor (anonymous): on the supervisor's
      profile, each question's average against all supervisors, the
      spread, comments and each response's answers. Feedback the
      supervisor gave on PGTs is listed too. Supervisor names on the
      results link to the profile.
   4. Delete a feedback round (either kind) and a weekly attendance
      review; they go to Settings → Data and backup → Removed records.
      "Delete N reviews not answered" clears old reviews in one go.
   5. Preview a form without a PGT's or supervisor's details; "Try it
      with real details" keeps the old full preview.
   ===================================================================== */

/* ---------- 1. duty from punches: off unless switched on again ---------- */
{const _c=cdCfg;cdCfg=function(spec){const o=_c(spec),x=((DB.settings&&DB.settings.bio&&DB.settings.bio.auto)||{})[spec]||{};o.on=!!(x.on&&x.v2);return o}}
document.addEventListener("change",e=>{const t=e.target;if(!t||!t.dataset||t.dataset.cd==null||!DB||isViewer())return;const[s0,f]=t.dataset.cd.split("|");if(f!=="on")return;
 const s=decodeURIComponent(s0),A=cdAll();A[s]={...(A[s]||{}),v2:1}},true);
{const _s=cdSetHtml;cdSetHtml=function(){return _s().replace('<h3 style="margin:0">Duty from punches</h3>','<h3 style="margin:0">Duty from punches</h3><p class="subt" style="margin:0" id="cd-off">Off for every department unless you switch it on here. With it off, each day is checked against the department\'s usual duty, and post-call days off are given only when a night or 24-hour duty is recorded for the day before.</p>')}}

/* ---------- helpers ---------- */
const fbFacOf=name=>{const n=surNorm(name);if(!n)return null;return(DB.faculty||[]).find(f=>surNorm(facName(f))===n||surNorm(f.name)===n)||null};
const fbFacLink=name=>{const f=fbFacOf(name);return f?`<a href="#fac-${f.id}">${esc(name)}</a>`:esc(name)};
const fbVal=v=>Array.isArray(v)?v.map(stripOther).join("; "):stripOther(String(v));
const fbPct=(v,q)=>v==null||isNaN(v)?null:Math.max(0,Math.min(100,(v-(+q.min))/((+q.max)-(+q.min)||1)*100));
const fbMeter=(v,q)=>{const p=fbPct(v,q);return p==null?"":`<span class="fbm" aria-hidden="true"><i style="width:${p}%"></i></span>`};
const fbScaleTxt=(v,q)=>{const n=Number(v),lab=n===+q.min?q.minL:n===+q.max?q.maxL:"";return`<b class="${tfLow(n,q)?"d-red":""}">${esc(String(v))}</b> <span class="subt">/ ${q.max}${lab?" · "+esc(lab):""}</span>`};
const fbSecs=qs=>{const S=[];qs.forEach(q=>{const s=q.section||"Other questions";let g=S.find(x=>x.s===s);if(!g)S.push(g={s,qs:[]});g.qs.push(q)});return S};
const fbTo5=(v,q)=>v==null||isNaN(v)?null:1+((v-(+q.min))/((+q.max)-(+q.min)||1))*4; /* on a 1-5 scale */
function fbSecAvg(qs,a){const v=qs.filter(q=>q.type==="scale").map(q=>fbTo5(Number((a||{})[q.k]),q)).filter(x=>x!=null&&!qEmpty(x));return v.length?tfMean(v):null}
const fbDiff=(a,b)=>a==null||b==null?"":Math.abs(a-b)<0.25?`<span class="subt">about the same</span>`:a>b?`<span class="d-green">${f1(a-b)} higher</span>`:`<span class="d-red">${f1(b-a)} lower</span>`;

/* ---------- 2. supervisors' feedback on the PGT's profile ---------- */
function sfQaHtml(r,a){a=a||{};return fbSecs(r.q||[]).map(g=>{const rows=g.qs.filter(q=>condMet(q,a)).map(q=>{const v=a[q.k];
  return`<tr><th style="font-weight:500">${esc(q.t)}</th><td>${qEmpty(v)?'<span class="subt">not answered</span>':q.type==="scale"?fbScaleTxt(v,q)+fbMeter(Number(v),q):`<span style="white-space:pre-line">${esc(fbVal(v))}</span>`}</td></tr>`}).join("");
  return rows?`<tr class="fb-sec"><td colspan="2"><b>${esc(g.s)}</b></td></tr>${rows}`:""}).join("")}
function sfAnalysis(r,x){const R=r.resp||[],dep=R.filter(y=>y.spec===x.spec),S=fbSecs((r.q||[]).filter(q=>q.type==="scale"));if(!S.length)return"";
 const av=(L,qs)=>tfMean(L.map(y=>fbSecAvg(qs,y.a)).filter(v=>v!=null));
 const rows=S.map(g=>{const me=fbSecAvg(g.qs,x.a),d=av(dep,g.qs),all=av(R,g.qs);return`<tr><td>${esc(g.s)}</td><td class="num"><b class="${me!=null&&me<3.5?"d-red":""}">${f1(me)}</b></td><td class="num">${f1(d)}</td><td class="num">${f1(all)}</td><td>${fbDiff(me,d)}</td></tr>`}).join("");
 const qs=(r.q||[]).filter(q=>q.type==="scale"&&!qEmpty((x.a||{})[q.k])),hi=qs.filter(q=>Number(x.a[q.k])>=+q.max),lo=qs.filter(q=>tfLow(Number(x.a[q.k]),q));
 return`<div class="tblwrap"><table class="sfp-an"><thead><tr><th>Area</th><th class="num">This PGT</th><th class="num">${esc(x.spec||"Department")} (${dep.length})</th><th class="num">All PGTs (${R.length})</th><th>Compared</th></tr></thead><tbody>${rows}</tbody></table></div>
 <p class="subt" style="margin:0">Averages out of 5.${lo.length?` <b class="d-red">Needs work:</b> ${lo.map(q=>esc(tfShort(q.t))).join("; ")}.`:""}${hi.length?` <b>Top marks:</b> ${hi.slice(0,5).map(q=>esc(tfShort(q.t))).join("; ")}${hi.length>5?` and ${hi.length-5} more`:""}.`:""}</p>`}
function sfProfileHtml(p){const L=[];sfList().forEach(r=>(r.resp||[]).filter(x=>x.pid===p.id).forEach(x=>L.push({r,x})));if(!L.length)return"";
 L.sort((a,b)=>String(b.x.at||"").localeCompare(String(a.x.at||"")));const qall=o=>(o.r.q||[]).find(q=>q.k==="all")||{min:1,max:5};
 const tr=L.length>1?(()=>{const a=sfOverall(L[1].r,L[1].x),b=sfOverall(L[0].r,L[0].x);return a!=null&&b!=null?`<p class="subt" style="margin:0" id="sfp-trend">Overall: ${f1(a)} in ${esc(L[1].r.title)}, ${f1(b)} now${Math.abs(b-a)<0.25?" (about the same)":b>a?' (<span class="d-green">better</span>)':' (<span class="d-red">lower</span>)'}.</p>`:""})():"";
 return`<div class="panel" id="pgt-sfb" style="display:grid;gap:8px"><h3 style="margin:0">Supervisor's feedback · ${L.length}</h3>${tr}
 ${L.map((o,i)=>{const v=sfOverall(o.r,o.x);return`<details class="sfp" data-sfp="${esc(o.x.id)}" ${i?"":"open"}><summary><b>${esc(o.r.title)}</b> · ${fbFacLink(o.x.sup||"")} · overall <span class="${tfLow(v,qall(o))?"d-red":""}">${f1(v)}</span>${sfConcern(o.x)?' <span class="pill p-bad">Concern</span>':""} <span class="subt">${sfAtTxt(o.x.at)}</span></summary>
  <div style="display:grid;gap:8px;margin-top:8px">${sfAnalysis(o.r,o.x)}<div class="tblwrap"><table class="kv sfp-qa"><tbody>${sfQaHtml(o.r,o.x.a)}</tbody></table></div><p style="margin:0"><a href="#sfr-${o.r.id}">Open the round</a></p></div></details>`}).join("")}</div>`}

/* ---------- 3. PGTs' feedback on the supervisor's profile ---------- */
function tfFacRounds(f){const N=new Set([facName(f),f.name].filter(Boolean).map(surNorm));
 return[...tfList()].sort((a,b)=>(b.from||b.at||"").localeCompare(a.from||a.at||"")).map(r=>({r,R:(r.resp||[]).filter(x=>x.sup&&N.has(surNorm(x.sup)))})).filter(o=>o.R.length)}
function tfFacRound(o,open){const{r,R}=o,all=(r.resp||[]).filter(x=>x.sup),qs=(r.q||[]).filter(q=>tfAbout(q)==="sup");
 const sc=qs.filter(q=>q.type==="scale"),ch=qs.filter(q=>CHOICE.has(q.type)),tx=qs.filter(q=>["para","short"].includes(q.type));
 const ov=sc.find(q=>q.k==="sup_all")||sc[sc.length-1],me=ov?tfQStat(ov,R).avg:null,them=ov?tfQStat(ov,all).avg:null;
 const rows=fbSecs(sc).map(g=>`<tr class="fb-sec"><td colspan="4"><b>${esc(g.s)}</b></td></tr>`+g.qs.map(q=>{const a=tfQStat(q,R),b=tfQStat(q,all);
  return`<tr><td>${esc(q.t)}</td><td class="num"><b class="${tfLow(a.avg,q)?"d-red":""}">${f1(a.avg)}</b></td><td>${a.n?bars(a.dist):""}</td><td class="num">${f1(b.avg)}${a.avg!=null&&b.avg!=null&&Math.abs(a.avg-b.avg)>=0.25?` <span class="${a.avg>b.avg?"d-green":"d-red"}">${a.avg>b.avg?"▲":"▼"}</span>`:""}</td></tr>`}).join("")).join("");
 const chs=ch.map(q=>{const s=tfQStat(q,R);return s.n?`<div><b style="font-size:13.5px">${esc(q.t)}</b> <span class="subt">${s.n} answered</span>${cbars(s)}</div>`:""}).join("");
 const cms=tx.map(q=>{const T=R.map(x=>String((x.a||{})[q.k]||"").trim()).filter(Boolean);return T.length?`<div><b style="font-size:13.5px">${esc(q.t)}</b><ul class="cm">${T.map(t=>`<li>${esc(t)}</li>`).join("")}</ul></div>`:""}).join("");
 const each=R.map((x,i)=>`<details><summary>Response ${i+1}${x.unit?` <span class="subt">${esc(x.unit)}</span>`:""}</summary><div class="tblwrap"><table class="kv sfp-qa"><tbody>${sfQaHtml({q:qs},x.a)}</tbody></table></div></details>`).join("");
 return`<details class="tff" data-tff="${esc(r.id)}" ${open?"open":""}><summary><b>${esc(r.title)}</b> · ${R.length} response${R.length===1?"":"s"}${me!=null?` · overall <span class="${ov&&tfLow(me,ov)?"d-red":""}">${f1(me)}</span> <span class="subt">(all supervisors ${f1(them)})</span>`:""}</summary>
  <div style="display:grid;gap:10px;margin-top:8px">${R.length<3?`<div class="flag warn" style="margin:0">Only ${R.length} response${R.length===1?"":"s"}: keep this to the office, as the supervisor could tell who wrote it.</div>`:""}
  ${sc.length?`<div class="tblwrap"><table class="tff-tbl"><thead><tr><th>Question</th><th class="num">This supervisor</th><th>Spread</th><th class="num">All supervisors</th></tr></thead><tbody>${rows}</tbody></table></div><p class="subt" style="margin:0">Averages; red: in the lower part of the scale; ▲▼ against all supervisors in this round.</p>`:""}
  ${chs}${cms?`<div class="panel" style="display:grid;gap:6px;margin:0;box-shadow:none"><h4 style="margin:0">Comments</h4>${cms}</div>`:""}
  <details><summary>Each response (${R.length})</summary><p class="subt" style="margin:4px 0">Anonymous; in no particular order.</p>${each}</details>
  <p style="margin:0"><a href="#tfr-${r.id}">Open the round</a></p></div></details>`}
function facFbHtml(f){const T=tfFacRounds(f),G=[];sfList().forEach(r=>(r.resp||[]).filter(x=>x.fid===f.id).forEach(x=>G.push({r,x})));if(!T.length&&!G.length)return"";
 G.sort((a,b)=>String(b.x.at||"").localeCompare(String(a.x.at||"")));
 return`${T.length?`<div class="panel" id="fac-tfb" style="display:grid;gap:8px"><h3 style="margin:0">Feedback from PGTs · ${T.reduce((n,o)=>n+o.R.length,0)}</h3><p class="subt" style="margin:0">Anonymous answers about this supervisor from the training feedback rounds.</p>${T.map((o,i)=>tfFacRound(o,!i)).join("")}</div>`:""}
 ${G.length?`<div class="panel flush" id="fac-sfb"><h3>Feedback given on PGTs · ${G.length}</h3><div class="tblwrap"><table><thead><tr><th>PGT</th><th>Round</th><th class="num">Overall</th><th>Concern</th><th>Sent</th></tr></thead><tbody>
  ${G.map(o=>{const v=sfOverall(o.r,o.x),qa=(o.r.q||[]).find(q=>q.k==="all")||{min:1,max:5};return`<tr class="click" data-href="pgt-${o.x.pid}"><td>Dr. ${esc(o.x.pgt||"")}<div class="subt">${esc(o.x.spec||"")}</div></td><td>${esc(o.r.title)}</td><td class="num ${tfLow(v,qa)?"d-red":""}">${f1(v)}</td><td>${sfConcern(o.x)?'<span class="pill p-bad">Yes</span>':"No"}</td><td>${sfAtTxt(o.x.at)}</td></tr>`}).join("")}</tbody></table></div></div>`:""}`}
{const _v=vFac;vFac=function(){const h=_v(),f=facById(route.id);if(!f||h.includes('id="fac-tfb"'))return h;return h+facFbHtml(f)}}

/* supervisor names on the results link to their profile */
{const _g=tfGroupTable;tfGroupTable=function(r,about,title){const h=_g(r,about,title);if(about!=="sup")return h;
 return h.replace(/<tr><td>([^<]*)<\/td><td>/g,(m,n)=>{const f=fbFacOf(n.replace(/&amp;/g,"&").replace(/&#39;/g,"'").replace(/&quot;/g,'"'));return f?`<tr><td><a href="#fac-${f.id}">${n}</a></td><td>`:m})}}
{const _r=sfResults;sfResults=function(r){return _r(r).replace(/(<\/div><\/td><td>)([^<]+)(<\/td><td class=)/g,(m,a,n,b)=>{const f=fbFacOf(n);return f?`${a}<a href="#fac-${f.id}">${n}</a>${b}`:m})}}

/* ---------- 4. delete a round or a weekly review ---------- */
const FB_BIN={tfb:["tfb","Training feedback round"],sfb:["sfb","Supervisors' feedback round"],brev:["biorev","Weekly attendance review"]};
function fbBinPut(kind,rec,why,label){const B=binList();B.unshift({id:uid("B"),kind,at:new Date().toISOString(),by:ME,why,label,rec:JSON.parse(JSON.stringify(rec))})}
function sheetRoundDel(kind,r){const L=kind==="tfb"?tfList():sfList(),n=(r.resp||[]).length,back=kind==="tfb"?"tfb":"tfb";
 openSheet(`Delete round · ${r.title}`,`<p style="margin:0">This deletes <b>${esc(r.title)}</b>${n?` with its <b>${n} response${n===1?"":"s"}</b>`:""}. The link stops working at once.</p>
  <p class="subt" style="margin:0">It goes to Settings → Data and backup → Removed records, where an Admin can restore it.</p>
  <label class="f">Why<select name="why">${opt(["Only a trial","Made by mistake","Not going ahead","Duplicate","Other"])}</select></label>`,()=>{
  const i=L.indexOf(r);if(i<0)return true;L.splice(i,1);fbBinPut(kind,r,fv("why"),`${FB_BIN[kind][1]} · ${r.title}`);
  log(`${FB_BIN[kind][1]} deleted: ${r.title} (${fv("why")})`);if(kind==="sfb")UI.tfTab="sf";toast("Round deleted");setTimeout(()=>go(back),0);return true},"Delete round")}
{const _v=vTfr;vTfr=function(){const h=_v(),r=tfGet(route.id);if(!r||!tfCan())return h;
 return h.replace(`<a class="btn" href="#tfpre-${r.id}">Preview form</a>`,`$&<button class="btn danger" data-act="fbr-del" data-k="tfb" data-id="${r.id}">Delete round</button>`)}}
{const _v=vSfr;vSfr=function(){const h=_v(),r=sfGet(route.id);if(!r||!tfCan())return h;
 return h.replace(`<a class="btn" href="#sfpre-${r.id}">Preview form</a>`,`$&<button class="btn danger" data-act="fbr-del" data-k="sfb" data-id="${r.id}">Delete round</button>`)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="fbr-del"]');if(!b||!DB||!tfCan())return;e.preventDefault();
 const k=b.dataset.k,r=(k==="tfb"?tfGet:sfGet)(b.dataset.id);if(r)sheetRoundDel(k,r)});

/* weekly attendance review */
const brevUnans=()=>brevList().filter(r=>!r.ansAt&&!r.applied);
function brevDel(r,why){const L=brevList(),i=L.indexOf(r);if(i<0)return;L.splice(i,1);fbBinPut("brev",r,why,`Weekly attendance review · ${r.spec}, week of ${fd(r.from)}`)}
function sheetBrevDel(r){openSheet(`Delete review · ${r.spec}`,`<p style="margin:0">This deletes the review of <b>${esc(r.spec)}</b> for the week of ${brevWeekTxt(r.from,r.to)}${r.ansAt?", with the department's answers":""}. Its link stops working.</p>
 ${r.applied?`<p class="subt" style="margin:0">Days already accepted from it stay as they are.</p>`:""}<p class="subt" style="margin:0">An Admin can restore it from Settings → Data and backup → Removed records. You can make the link again for that week afterwards.</p>
 <label class="f">Why<select name="why">${opt(["Not needed","Made by mistake","Old review, not sent","Other"])}</select></label>`,()=>{brevDel(r,fv("why"));log(`Attendance review deleted: ${r.spec}, week of ${fd(r.from)} (${fv("why")})`);toast("Review deleted");setTimeout(()=>go("bio"),0);return true},"Delete review")}
function sheetBrevDelAll(){const L=brevUnans().sort((a,b)=>b.from.localeCompare(a.from)||a.spec.localeCompare(b.spec));if(!L.length)return toast("No reviews waiting for an answer");
 openSheet(`Delete reviews not answered · ${L.length}`,`<p style="margin:0">Tick the reviews to delete. None of these has an answer from the department yet.</p>
 <div class="tblwrap"><table id="brvx-list"><thead><tr><th><input type="checkbox" id="brvx-all" checked aria-label="All"></th><th>Week</th><th>Department</th><th>Link sent</th></tr></thead><tbody>
 ${L.map(r=>`<tr><td><input type="checkbox" class="brvx" value="${esc(r.id)}" checked aria-label="Delete"></td><td>${brevWeekTxt(r.from,r.to)}</td><td>${esc(r.spec)}</td><td>${r.sentAt?fdt(r.sentAt):"no"}</td></tr>`).join("")}</tbody></table></div>
 <p class="subt" style="margin:0">They go to Removed records, where an Admin can restore them.</p>`,()=>{const ids=new Set([...document.querySelectorAll("#sheetform .brvx")].filter(c=>c.checked).map(c=>c.value));if(!ids.size)return fail("Tick at least one review.");
  L.filter(r=>ids.has(r.id)).forEach(r=>brevDel(r,"Not answered, deleted from the list"));log(`Attendance reviews deleted: ${ids.size} not answered`);toast(`${ids.size} review${ids.size===1?"":"s"} deleted`);return true},"Delete ticked")}
document.addEventListener("change",e=>{if(e.target.id!=="brvx-all")return;document.querySelectorAll("#sheetform .brvx").forEach(c=>c.checked=e.target.checked)});
{const _h=brevHtml;brevHtml=function(){let h=_h();if(isViewer())return h;
 h=h.replace(/<a class="btn small" href="#brev-([^"]+)">Open<\/a>/g,(m,id)=>`${m}<button class="btn small" data-act="brvx-del" data-id="${id}">Delete</button>`);
 const n=brevUnans().length;return n?h.replace('data-act="brev-focal">Focal persons</button>',`$&<button class="btn small" data-act="brvx-all" id="brvx-btn">Delete ${n} review${n===1?"":"s"} not answered</button>`):h}}
{const _v=vBrev;vBrev=function(){const h=_v(),r=brevGet(route.id);if(!r||isViewer())return h;
 return h.replace(`href="#brevpre-${r.id}">What the department sees</a>`,`$&<button class="btn danger" data-act="brvx-del" data-id="${r.id}">Delete review</button>`)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="brvx-del"],[data-act="brvx-all"]');if(!b||!DB||isViewer())return;e.preventDefault();
 if(b.dataset.act==="brvx-all")return sheetBrevDelAll();const r=brevGet(b.dataset.id);if(r)sheetBrevDel(r)});

/* restore from Removed records; name each kind */
{const _b=binRestore;binRestore=function(id){const b=binList().find(x=>x.id===id);if(!b||!FB_BIN[b.kind])return _b(id);
 const coll=FB_BIN[b.kind][0];if(!DB[coll])DB[coll]=[];if(DB[coll].some(x=>x.id===b.rec.id)){toast("It is already there");return}
 if(b.kind==="brev"&&DB[coll].some(x=>x.spec===b.rec.spec&&x.from===b.rec.from)){toast("A review for that department and week exists now. Delete it first to restore this one.");return}
 DB[coll].push(b.rec);DB.bin=binList().filter(x=>x!==b);log(`Restored ${b.label}`);persist();toast("Restored");render()}}
const BIN_KIND={pgt:"Trainee",fac:"Faculty",file:"File",exam:"Exam",reg:"Workshop registration",note:"Task update",accr:"Accreditation",biop:"Fingerprint machine: staff",tfb:"Training feedback",sfb:"Supervisors' feedback",brev:"Attendance review"};
{const _p=binPanel;binPanel=function(){const h=_p(),B=binList();let i=0;return h.replace(/<div class="subt">(Trainee|Faculty)<\/div>/g,m=>{const b=B[i++];return b&&BIN_KIND[b.kind]?`<div class="subt">${BIN_KIND[b.kind]}</div>`:m})}}

/* ---------- 5. preview without a PGT's or supervisor's details ---------- */
function fbPvHtml(kind,r){const tf=kind==="tf",back=tf?`#tfr-${r.id}`:`#sfr-${r.id}`;
 const head=formHead(null,r.title||"",tf?"Postgraduate trainees · Department of Medical Education and Training":"Supervisors · Department of Medical Education and Training");
 const id=tf?`<label class="f"><span class="req">Your name</span><input disabled placeholder="Search your name…"></label><label class="f"><span class="req">Your mobile number or CNIC</span><input disabled placeholder="03xx-xxxxxxx or 37405-xxxxxxx-x"></label>`
  :`<label class="f"><span class="req">Your name</span><input disabled placeholder="Search your name…"></label><label class="f"><span class="req">Your mobile number or CNIC</span><input disabled placeholder="03xx-xxxxxxx or 37405-xxxxxxx-x"></label><p class="subt" style="margin:0">Then the supervisor sees their current PGTs and fills this form for each.</p>`;
 const who=tf?`<div class="flag"><b>Dr. (the PGT's name)</b><br><span class="subt">Specialty · Supervisor: (their supervisor)</span></div>${TF_PROMISE}`
  :`<div class="flag info" style="display:grid;gap:2px"><b>Dr. (the PGT's name)</b><span>Specialty · Programme · PGT ID</span></div>`;
 return`<div class="head"><div><h2>Preview: ${esc(r.title||"")}</h2><p><a href="${back}">Back to the round</a></p></div><div class="actions"><button class="btn" data-act="pv-full" data-k="${kind}" data-id="${r.id}">Try it with real details</button></div></div>
 <div class="flag info" id="pv-note">This is the form as ${tf?"a PGT":"a supervisor"} sees it. On the link they first give their name and mobile number or CNIC; here you can skip that. Nothing you fill in here is saved.</div>
 <form class="panel fbform" id="pvform" novalidate data-k="${kind}" data-id="${r.id}">${head}${r.msg?`<div class="flag info" style="white-space:pre-line">${esc(r.msg)}</div>`:""}
  <details id="pv-step1"><summary>Step 1: ${tf?"the PGT":"the supervisor"} says who they are</summary><div style="display:grid;gap:10px;margin-top:8px">${id}</div></details>
  ${who}${formHtml(r.q||[],{},"pv-")}
  <div class="err" id="pverr" role="alert"></div><button class="btn primary" type="button" data-act="pv-check" style="justify-self:start;font-size:17px;padding:11px 22px">${tf?"Send feedback":"Save feedback"}</button></form>`}
{const _v=vTfPre;vTfPre=function(){const r=tfGet(route.id);if(!r||UI.pvFull==="tf"+r.id)return _v();return fbPvHtml("tf",r)}}
{const _v=vSfPre;vSfPre=function(){const r=sfGet(route.id);if(!r||UI.pvFull==="sf"+r.id)return _v();return fbPvHtml("sf",r)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="pv-full"],[data-act="pv-check"]');if(!b||!DB)return;e.preventDefault();
 if(b.dataset.act==="pv-full"){UI.pvFull=b.dataset.k+b.dataset.id;return render()}
 const fm=document.getElementById("pvform");if(!fm)return;const r=(fm.dataset.k==="tf"?tfGet:sfGet)(fm.dataset.id);if(!r)return;
 const{missing}=formRead(fm,r.q||[],"pv-"),er=document.getElementById("pverr");
 if(missing.length){er.textContent="Please answer: "+missing.map(q=>q.t).join("; ");return}
 er.textContent="";fm.querySelector("#pv-done")?.remove();b.insertAdjacentHTML("afterend",`<div class="flag ok" id="pv-done">Every required question is answered. On the real form this would be sent. Nothing was saved.</div>`)});
/* the full preview: a way back to the simple one */
{const _t=tfShell;tfShell=function(h){if(TFPUB.inApp&&UI.pvFull)h=`<p style="margin:0 0 8px"><button class="btn small" data-act="pv-simple">Preview without details</button></p>`+h;return _t(h)}}
{const _s=sfShell;sfShell=function(h){if(SFPUB.inApp&&UI.pvFull)h=`<p style="margin:0 0 8px"><button class="btn small" data-act="pv-simple">Preview without details</button></p>`+h;return _s(h)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="pv-simple"]');if(!b)return;e.preventDefault();UI.pvFull="";render()});

if(!document.getElementById("p103-css"))document.head.insertAdjacentHTML("beforeend",`<style id="p103-css">
.fbm{display:inline-block;vertical-align:middle;width:70px;height:6px;border-radius:3px;background:var(--line2);margin-left:8px;overflow:hidden}
.fbm i{display:block;height:100%;background:var(--c1,#257de0);border-radius:3px}
tr.fb-sec td{background:var(--sunk);padding-top:8px}
.sfp-qa th,.sfp-qa td,.tff-tbl td:first-child,.sfp-an td:first-child,.sfp-an td:last-child,.sfp-an th,#sf-res table.kv th{white-space:normal}
.sfp-qa th{width:55%;min-width:160px}.tff-tbl td:first-child{min-width:200px}
details.sfp,details.tff{border:1px solid var(--line);border-radius:10px;padding:8px 12px}
details.sfp>summary,details.tff>summary{cursor:pointer}
.d-green{color:var(--ok)}
</style>`);
