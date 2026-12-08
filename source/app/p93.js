/* ---------- Training extension policy (p93; no SQL) ----------
   RIC notification of 21 July 2026, "Policy on six-monthly internal assessment examinations for PGTs": from the
   June 2026 internal assessment, failing consecutive exams makes a PGT liable to: 2 → three months' extension,
   3 → six months' extension, 4 → termination of training. A pass in any later exam resets the count.
   - Counted: internal exams (not practice) from the month in the settings (default 2026-06), except exams the office
     leaves out. Each PGT's result is their specialty paper only (exPass on x.marks; x.res overrides).
   - Absent: the office decides for each PGT and exam: "Count as failed" or "Do not count" (neither adds a failure
     nor resets the count). Until decided the absence is listed under "Absences to decide" and not counted.
   - Not a candidate (excluded, on leave, on rotation…) or results awaited: not counted.
   - Page #expol (menu after Examinations; permission as Examinations): PGTs by level (termination, six months,
     three months, one failure: at risk), filters, each PGT's results in order, what the next failure would mean,
     earlier extensions, the office's decision recorded (DB.settings.expol.act), WhatsApp reminder, Excel.
   Settings in DB.settings.expol {from, skip:[exam ids], abs:{"exam|pgt":"fail"|"skip"}, act:{pid:[{lvl,on,note,by,at}]}}. */
const EXP_LV=[[4,"Termination of training","p-bad"],[3,"Six months' extension","p-bad"],[2,"Three months' extension","p-pause"],[1,"At risk","p-pend"]];
const expLv=n=>EXP_LV.find(l=>n>=l[0])||null;
const expNext=n=>n>=4?"":n===3?"Termination of training":n===2?"Six months' extension":n===1?"Three months' extension":"";
const expCfg=()=>({from:"2026-06",skip:[],abs:{},act:{},...((DB.settings||{}).expol||{})});
function expPut(patch){DB.settings.expol={...expCfg(),...patch}}
const expExams=()=>{const C=expCfg();return DB.exams.filter(x=>!x.practice&&(x.month||"")>=C.from&&!C.skip.includes(x.id)).sort((a,b)=>((a.month||"")+(a.date||""))<((b.month||"")+(b.date||""))?-1:1)};
const expShort=x=>x.session||mLabel(x.month);
function expAll(){const X=expExams(),C=expCfg(),S=new Map(X.map(x=>[x.id,new Set(exCands(x).map(p=>p.id))])),out=[];
 verified().forEach(p=>{const rows=[],pend=[],peaks=[];let s=0,last=null;
  X.forEach(x=>{if(!S.get(x.id).has(p.id))return;const ab=!!(x.absent||{})[p.id],m=(x.marks||{})[p.id];let r=null;
   if(ab){const d=C.abs[x.id+"|"+p.id];r=d==="fail"?"failabs":d==="skip"?"skip":"decide";if(r==="decide")pend.push(x)}
   else if(m!=null&&m!==""){r=exPass(x,p,+m)?"pass":"fail"}
   if(!r)return;rows.push({x,r,m:ab?null:+m});
   if(r==="fail"||r==="failabs"){s++;last=x}else if(r==="pass"){if(s>=2)peaks.push({n:s,x:last});s=0}});
  if(!rows.length)return;out.push({p,rows,s,pend,peaks,last,c:CUR.get(p.id)||cur(p)})});
 return out}
UI.expF=UI.expF||"flag";UI.expSp=UI.expSp||"";
function expTag(o){const l=expLv(o.s);return l?`<span class="pill ${l[2]}">${l[1]}</span>`:o.pend.length?`<span class="pill p-pause">Absence to decide</span>`:o.peaks.length?`<span class="pill p-done">Extension earlier</span>`:`<span class="pill p-ric">Clear</span>`}
const expSeq=o=>o.rows.map(r=>{const t={pass:["Pass","p-ric"],fail:["Fail","p-bad"],failabs:["Absent: counted as failed","p-bad"],skip:["Absent: not counted","p-done"],decide:["Absent: decide","p-pause"]}[r.r];
 return`<span class="pill ${t[1]}" title="${esc(r.x.title)}${r.m!=null?" · "+r.m+"%":""}">${esc(expShort(r.x))}: ${t[0]}${r.m!=null?` ${Math.round(r.m)}%`:""}</span>`}).join(" ");
function expRec(pid){return(expCfg().act[pid]||[])}
function vExpol(){const C=expCfg(),A=expAll(),can=!isViewer(),X=expExams();
 const active=A.filter(o=>o.c.active!==false&&!o.c.departed);
 const cnt=k=>active.filter(o=>k==="dec"?o.pend.length:k==="past"?o.peaks.length:(expLv(o.s)||[0])[0]===k).length;
 const F=UI.expF,sp=UI.expSp;
 const show=active.filter(o=>(!sp||o.p.spec===sp)&&(F==="all"?true:F==="flag"?o.s>0||o.pend.length:F==="dec"?o.pend.length:F==="past"?o.peaks.length:(expLv(o.s)||[0])[0]===+F))
  .sort((a,b)=>b.s-a.s||b.pend.length-a.pend.length||specIdx(a.p.spec)-specIdx(b.p.spec)||a.p.name.localeCompare(b.p.name));
 const chips=[["flag","Needs attention"],["4","Termination"],["3","Six months"],["2","Three months"],["1","At risk"],["dec","Absences to decide"],["past","Extension earlier"],["all","All PGTs"]];
 const dec=active.flatMap(o=>o.pend.map(x=>({o,x})));
 return`<div class="head"><div><h2>Training extension policy</h2><p>RIC policy on six-monthly internal assessment examinations (notification of 21 July 2026), from the ${esc(mLabel(C.from))} exam. Failing consecutive exams: 2 → three months' extension, 3 → six months' extension, 4 → termination of training. A pass resets the count. Specialty paper only.</p></div>
  <div class="actions">${xbtn("expol")}${can&&active.some(o=>o.s>0)?`<button class="btn" data-act="exp-wa">WhatsApp the PGTs at risk</button>`:""}</div></div>
 ${X.length?"":`<div class="flag info">No internal exam from ${esc(mLabel(C.from))} on record yet.</div>`}
 <div class="kpis small4"><div class="kpi"><span class="n ${cnt(4)?"d-red":""}">${cnt(4)}</span><span class="l">Termination</span><span class="sub">4 or more in a row</span></div><div class="kpi"><span class="n">${cnt(3)}</span><span class="l">Six months' extension</span><span class="sub">3 in a row</span></div><div class="kpi"><span class="n">${cnt(2)}</span><span class="l">Three months' extension</span><span class="sub">2 in a row</span></div><div class="kpi"><span class="n">${cnt(1)}</span><span class="l">At risk</span><span class="sub">failed the last one</span></div></div>
 ${dec.length?`<div class="panel" id="exp-dec" style="display:grid;gap:8px"><h3 style="margin:0">Absences to decide · ${dec.length}</h3><p class="subt" style="margin:0">Decide for each absence whether it counts as a failure under the policy. "Do not count" neither adds a failure nor resets the count.</p>
  <div class="tblwrap"><table><thead><tr><th>PGT</th><th>Exam</th><th>Failures in a row before it</th>${can?"<th></th>":""}</tr></thead><tbody>${dec.map(({o,x})=>{const before=(()=>{let s=0;for(const r of o.rows){if(r.x===x)break;if(r.r==="fail"||r.r==="failabs")s++;else if(r.r==="pass")s=0}return s})();
   return`<tr><td><a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a><div class="subt">${esc(o.p.spec)}</div></td><td>${esc(x.title)} · ${esc(expShort(x))}</td><td>${before}${before?` <span class="subt">(counting it: ${esc(expLv(before+1)[1].toLowerCase())})</span>`:""}</td>
   ${can?`<td class="actions"><button class="btn small danger" data-act="exp-abs" data-k="${esc(x.id+"|"+o.p.id)}" data-v="fail">Count as failed</button><button class="btn small" data-act="exp-abs" data-k="${esc(x.id+"|"+o.p.id)}" data-v="skip">Do not count</button></td>`:""}</tr>`}).join("")}</tbody></table></div></div>`:""}
 <div class="panel" style="display:grid;gap:10px"><div class="toolbar" style="flex-wrap:wrap;gap:8px"><div class="chips">${chips.map(([k,l])=>`<button class="chip" data-expf="${k}" aria-pressed="${F===k}">${l}${k==="all"||k==="flag"?"":`<span class="c">${cnt(isNaN(+k)?k:+k)}</span>`}</button>`).join("")}</div>
  <select id="exp-sp" aria-label="Specialty"><option value="">All specialties</option>${specNames(1).map(s=>`<option ${sp===s?"selected":""}>${esc(s)}</option>`).join("")}</select></div>
 <div class="tblwrap"><table id="exp-tbl"><thead><tr><th>PGT</th><th>Internal exams from ${esc(mLabel(C.from))}</th><th class="num">Failed in a row</th><th>Now</th><th>If the next one is failed</th><th>Decision recorded</th></tr></thead><tbody>
 ${show.map(o=>{const R=expRec(o.p.id),l=expLv(o.s);return`<tr data-exp="${o.p.id}"><td><a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a><div class="subt">${esc(o.p.spec)}${o.p.program?" · "+esc(o.p.program):""}</div></td>
  <td class="wrapcell" style="line-height:1.9">${expSeq(o)}</td><td class="num"><b class="${o.s>=2?"d-red":o.s?"d-amber":""}">${o.s}</b></td><td>${expTag(o)}${o.peaks.length?`<div class="subt">Earlier: ${o.peaks.map(k=>esc(expLv(k.n)[1].toLowerCase())+" after "+esc(expShort(k.x))).join("; ")}</div>`:""}</td>
  <td>${o.s?esc(expNext(o.s)||"—"):"—"}</td>
  <td>${R.map(r=>`<div class="subt"><b>${esc(r.lvl)}</b> · ${fd(r.on)}${r.note?` · ${esc(r.note)}`:""}</div>`).join("")}${can&&(l&&l[0]>=2||o.peaks.length)?`<button class="btn small" data-act="exp-rec" data-id="${o.p.id}">Record decision</button>`:R.length?"":"—"}</td></tr>`}).join("")||`<tr><td colspan="6" class="empty">Nobody here.</td></tr>`}</tbody></table></div>
 <p class="subt" style="margin:0">"Fail" is below the pass mark in the PGT's own specialty paper. Results awaited, and exams a PGT was not a candidate for (on leave, on rotation, excluded), are not counted. Recording a decision does not change the training dates: change them in the PGT's record.</p></div>
 ${can?`<details class="panel" id="exp-set" ${UI.expSet?"open":""} style="display:grid;gap:10px"><summary style="cursor:pointer;font-weight:700">Policy settings</summary>
  <label class="f" style="max-width:260px">Count exams from<input type="month" id="exp-from" value="${esc(C.from)}"></label>
  <div><div class="subt" style="margin-bottom:6px">Internal exams counted (untick an exam to leave it out, e.g. a special or supplementary exam)</div>${DB.exams.filter(x=>!x.practice&&(x.month||"")>=C.from).sort((a,b)=>a.month<b.month?-1:1).map(x=>`<label class="check2"><input type="checkbox" data-expx="${x.id}" ${C.skip.includes(x.id)?"":"checked"}> ${esc(x.title)} · ${esc(expShort(x))}</label>`).join("")||`<span class="subt">None yet.</span>`}</div></details>`:""}`}
function sheetExpRec(p){const o=expAll().find(z=>z.p.id===p.id);if(!o)return;const l=expLv(o.s);
 openSheet(`Decision · Dr. ${p.name}`,`<p style="margin:0">${o.s} failed in a row${l?`: liable to <b>${esc(l[1].toLowerCase())}</b>`:""}.</p>
  <label class="f">Decision<select name="lvl">${["Three months' extension","Six months' extension","Termination of training","Warning given","No action (decided by the competent authority)"].map(v=>`<option ${l&&l[1]===v?"selected":""}>${esc(v)}</option>`).join("")}</select></label>
  <label class="f">Date<input type="date" name="on" value="${iso(TODAY)}"></label><label class="f">Note <span class="h">e.g. office order number</span><input name="note" maxlength="200"></label>`,()=>{
  const C=expCfg(),act={...C.act};act[p.id]=[...(act[p.id]||[]),{lvl:fv("lvl"),on:fv("on")||iso(TODAY),note:fv("note"),by:ME,at:new Date().toISOString()}];expPut({act});log(`Extension policy: ${fv("lvl")} recorded for Dr. ${p.name}`,"pgt-"+p.id);toast("Recorded")})}
const expWaText=`Dear {name},\nThis is a reminder from the DME&T office. Under the RIC policy on six-monthly internal assessment examinations (notification of 21 July 2026), failing consecutive internal assessments leads to an extension in training: 2 in a row, three months; 3 in a row, six months; 4 in a row, termination of training. A pass resets the count.\nYou have not passed your last {failed} internal assessment(s). Please prepare well for the next one, and speak to your supervisor or the DME&T office if you need support.\nDME&T office, RIC`;
document.addEventListener("click",e=>{const b=e.target.closest("[data-expf],[data-act^='exp-']");if(!b||!DB)return;
 if(b.dataset.expf){UI.expF=b.dataset.expf;return render()}
 const a=b.dataset.act;if(isViewer())return;e.preventDefault();
 if(a==="exp-abs"){const C=expCfg(),abs={...C.abs,[b.dataset.k]:b.dataset.v};expPut({abs});const[xid,pid]=b.dataset.k.split("|"),p=DB.pgts.find(z=>z.id===pid),x=DB.exams.find(z=>z.id===xid);
  log(`Extension policy: absence of Dr. ${p?p.name:pid} in ${x?x.session:xid} ${b.dataset.v==="fail"?"counted as failed":"not counted"}`,"pgt-"+pid);toast("Saved");return render()}
 if(a==="exp-rec"){const p=DB.pgts.find(z=>z.id===b.dataset.id);if(p)sheetExpRec(p);return}
 if(a==="exp-wa"){const L=expAll().filter(o=>o.s>0&&o.c.active!==false&&!o.c.departed&&(!UI.expSp||o.p.spec===UI.expSp));
  UI.msg.text=expWaText;msgSet(L.map(o=>{const r=recPgt(o.p);r.vars={...r.vars,failed:String(o.s)};return r}),"expol");toast(`${L.length} added to the WhatsApp message`)}});
document.addEventListener("change",e=>{const t=e.target;if(!DB||isViewer()&&t.id!=="exp-sp")return;if(t.closest&&t.closest("#exp-set"))UI.expSet=true;
 if(t.id==="exp-sp"){UI.expSp=t.value;return render()}
 if(t.id==="exp-from"&&/^\d{4}-\d{2}$/.test(t.value)){expPut({from:t.value});log(`Extension policy: exams counted from ${t.value}`);return render()}
 if(t.dataset&&t.dataset.expx){const C=expCfg(),s=new Set(C.skip);t.checked?s.delete(t.dataset.expx):s.add(t.dataset.expx);expPut({skip:[...s]});log("Extension policy: exams counted changed");return render()}});
EXPORTS.expol=()=>{const A=expAll().filter(o=>o.c.active!==false&&!o.c.departed);
 return{file:`Extension policy ${iso(TODAY)}`,sheets:[sheetFrom("PGTs",A.sort((a,b)=>b.s-a.s).map(o=>({"PGT ID":o.p.code||"","Name":"Dr. "+o.p.name,"Specialty":o.p.spec,"Programme":o.p.program||"","Results":o.rows.map(r=>`${expShort(r.x)}: ${{pass:"Pass",fail:"Fail",failabs:"Absent (failed)",skip:"Absent (not counted)",decide:"Absent (decide)"}[r.r]}${r.m!=null?" "+Math.round(r.m)+"%":""}`).join("; "),"Failed in a row":o.s,"Now":(expLv(o.s)||[0,o.pend.length?"Absence to decide":"Clear"])[1],"If the next one is failed":expNext(o.s),"Earlier":o.peaks.map(k=>expLv(k.n)[1]+" after "+expShort(k.x)).join("; "),"Decisions recorded":expRec(o.p.id).map(r=>`${r.lvl} (${r.on}${r.note?", "+r.note:""})`).join("; ")})))]}};
{const i=NAVG.findIndex(n=>n[1]==="exams");if(i>=0&&!NAVG.some(n=>n[1]==="expol"))NAVG.splice(i+1,0,["Teaching and assessment","expol","Extension policy"])}
/* the Examinations page: a line on the policy; the PGT profile: a flag when the PGT is at risk or beyond */
{const _v=vExams;vExams=function(){const h=_v();let A=[];try{A=expAll().filter(o=>o.c.active!==false&&!o.c.departed)}catch(e){return h}const n=k=>A.filter(o=>o.s>=k).length,d=A.reduce((s,o)=>s+o.pend.length,0);
 const line=`<div class="flag ${n(2)?"":"info"}" id="exp-line" style="margin:0 0 12px">Training extension policy: <b>${n(2)}</b> PGT${n(2)===1?"":"s"} liable to an extension or termination, <b>${A.filter(o=>o.s===1).length}</b> at risk${d?`, <b>${d}</b> absence${d===1?"":"s"} to decide`:""}. <a href="#expol">Open the policy list</a></div>`;
 const i=h.indexOf('<div class="kpis">');return i<0?line+h:h.slice(0,i)+line+h.slice(i)}}
{const _p=vPgt;vPgt=function(){const h=_p.apply(this,arguments),p=DB.pgts.find(x=>x.id===route.id);if(!p||h.includes('id="pgt-expol"'))return h;let o=null;try{o=expAll().find(z=>z.p.id===p.id)}catch(e){}
 if(!o||!(o.s>0||o.pend.length))return h;const l=expLv(o.s);const f=`<div class="flag" id="pgt-expol">Training extension policy: ${o.s} internal assessment${o.s===1?"":"s"} failed in a row${l?` · <b>${esc(l[1])}</b>`:""}${o.s&&expNext(o.s)?`. Failing the next one: ${esc(expNext(o.s).toLowerCase())}`:""}${o.pend.length?`. ${o.pend.length} absence${o.pend.length===1?"":"s"} to decide`:""}. <a href="#expol">Extension policy</a></div>`;
 const i=h.indexOf('<div class="cols');return i<0?h+f:h.slice(0,i)+f+h.slice(i)}}
