/* ---------- Duty hours by department, and attendance over a date range (p97; no SQL) ----------
   PGT attendance → "Duty hours" (UI.bioView="duty"):
   - duty timings: add, rename, change hours, remove (DB.settings.bio.duties, the p86 handlers); the first is the
     default for departments that have not chosen one;
   - each department's usual duty and grace minutes for late arrival (DB.settings.bio.dept {spec:{k,g}}); a department
     without its own grace uses the usual grace (bio.grace);
   - every PGT is checked against their department's usual duty and grace (bdUsual, bdOptP; reps in build.py in bdFix
     and the day's "Duty" form), unless a different duty is recorded for that day.
   PGT attendance → "Date range" (UI.bioView="range", UI.rgF to UI.rgT, at most 62 days): each PGT's duty days,
   present, late, absent, left early, no out punch, excused, attendance % and average hours; filters as the other
   views; Excel. */
const RG_MAX=62;
const bdDeptMap=()=>{const b=(DB&&DB.settings&&DB.settings.bio)||{};return b.dept&&typeof b.dept==="object"?b.dept:{}};
function bdUsual(p){const W=bdDuties(),x=bdDeptMap()[p&&p.spec]||{};return(x.k&&bdFind(x.k,W))||W[0]}
function bdGrace(spec){const x=bdDeptMap()[spec]||{};return x.g!=null&&x.g!==""&&!isNaN(+x.g)?+x.g:bdOpt().grace}
const bdOptP=p=>({...bdOpt(),grace:bdGrace(p&&p.spec)});
const BD_GRACES=[0,5,10,15,20,30,45,60];
function bdDeptSave(spec,f,v){const c={...((DB.settings&&DB.settings.bio)||{})},m={...(c.dept||{})},x={...(m[spec]||{})};
 if(v===""||v==null)delete x[f];else x[f]=f==="g"?+v:v;if(Object.keys(x).length)m[spec]=x;else delete m[spec];c.dept=m;DB.settings.bio=c;persist()}
const bdPgtCount=spec=>DB.pgts.filter(p=>p.spec===spec&&p.reg==="Verified"&&!(cur(p).departed)).length;

function bioDutyHtml(){const can=!isViewer(),dis=can?"":"disabled",W=bdDuties(),o=bdOpt(),M=bdDeptMap();
 const specs=DB.specs.filter(s=>s.active).map(s=>s.name).filter(s=>bdPgtCount(s)||M[s]);
 const late=(d,g)=>bdHM(bioMin(d.f)+g);
 return`<div class="panel" style="display:grid;gap:10px" id="bd-duties"><h3 style="margin:0">Duty timings</h3>
  <p class="subt" style="margin:0">Add every duty PGTs do (e.g. 8 to 2, 8 to 5, 8 to 9). A duty that ends at or before its start ends the next day (out punch the next morning). The first one is the default for departments that have not chosen their own.</p>
  <div class="tblwrap"><table><thead><tr><th>Duty</th><th>Starts</th><th>Ends</th><th>Post-call day off after it</th><th class="num">Departments</th>${can?"<th></th>":""}</tr></thead><tbody>
  ${W.map((d,i)=>{const n=specs.filter(s=>bdUsual({spec:s}).k===d.k).length;return`<tr><td><input data-bdd="${i}.n" value="${esc(d.n)}" ${dis} style="min-width:11em" aria-label="Duty name">${i===0?'<div class="subt">default</div>':""}</td><td><input type="time" data-bdd="${i}.f" value="${esc(d.f)}" ${dis} aria-label="Starts"></td><td><input type="time" data-bdd="${i}.t" value="${esc(d.t)}" ${dis} aria-label="Ends">${bdOver(d)?'<div class="subt">next day</div>':""}</td><td><input type="checkbox" data-bdd="${i}.pc" ${d.pc?"checked":""} ${dis} aria-label="Post-call day off"></td><td class="num">${n||"—"}</td>
   ${can?`<td class="actions">${i?`<button type="button" class="btn small" data-act="bd-dfirst" data-i="${i}">Make default</button><button type="button" class="btn small" data-act="bd-drem" data-i="${i}">Delete</button>`:""}</td>`:""}</tr>`}).join("")}</tbody></table></div>
  ${can?`<div><button type="button" class="btn small primary" data-act="bd-dadd">Add a duty timing</button></div>`:""}</div>
 <div class="panel" style="display:grid;gap:10px" id="bd-depts"><h3 style="margin:0">Departments: usual duty and grace</h3>
  <p class="subt" style="margin:0">Each department's PGTs are checked against its usual duty. Grace: how many minutes after the start a PGT can come before counting as late (the MS's decision for each department). A different duty on one day can be recorded with <b>Duty</b> on the Day view.</p>
  <div class="tblwrap"><table><thead><tr><th>Department</th><th class="num">PGTs</th><th>Usual duty</th><th>Grace</th><th>Late after</th></tr></thead><tbody>
  ${specs.map(s=>{const x=M[s]||{},d=bdUsual({spec:s}),g=bdGrace(s);return`<tr data-bddep="${esc(s)}"><td>${esc(s)}</td><td class="num">${bdPgtCount(s)}</td>
   <td><select data-bddk="${esc(s)}" ${dis} aria-label="Usual duty"><option value="">Default: ${esc(W[0].n)} (${esc(bdDutyTxt(W[0]))})</option>${W.slice(1).map(w=>`<option value="${esc(w.k)}" ${x.k===w.k?"selected":""}>${esc(w.n)} (${esc(bdDutyTxt(w))})</option>`).join("")}</select></td>
   <td><select data-bddg="${esc(s)}" ${dis} aria-label="Grace"><option value="">Usual (${o.grace} min)</option>${[...new Set([...BD_GRACES,...(x.g!=null&&x.g!==""?[+x.g]:[])])].sort((a,b)=>a-b).map(m=>`<option value="${m}" ${x.g!=null&&x.g!==""&&+x.g===m?"selected":""}>${m} min</option>`).join("")}</select></td>
   <td class="bd-late">${late(d,g)}</td></tr>`}).join("")||`<tr><td colspan="5" class="subt">No departments with PGTs yet.</td></tr>`}</tbody></table></div></div>
 <div class="panel" style="display:grid;gap:10px" id="bd-general"><h3 style="margin:0">For every department</h3>
  <div class="formgrid3"><label class="f">Usual grace (minutes) <span class="h">departments without their own</span><input type="number" min="0" max="180" data-bioset="grace" value="${esc(o.grace)}" ${dis}></label>
  <label class="f">Left early: more than (minutes) before the duty ends<input type="number" min="0" max="240" data-bdnum="early" value="${esc(o.early)}" ${dis}></label>
  <label class="f">Second punch ignored within (minutes) <span class="h">pressed twice</span><input type="number" min="0" max="60" data-bdnum="dup" value="${esc(bdDup())}" ${dis}></label>
  <label class="f">A day runs from <span class="h">for night duty</span><input type="time" data-bioset="day" value="${esc(o.day)}" ${dis}></label></div>
  <p class="subt" style="margin:0">Weekly off days and holidays: Settings → Fingerprint attendance, and "Mark as holiday" on the Day view.</p></div>`}

/* ---------- date range ---------- */
function rgDefault(){const t=iso(TODAY);if(!UI.rgT)UI.rgT=t;if(!UI.rgF)UI.rgF=t.slice(0,8)+"01";if(UI.rgF>UI.rgT)[UI.rgF,UI.rgT]=[UI.rgT,UI.rgF]}
const rgDays=(f,t)=>Math.round((P(t)-P(f))/864e5)+1;
function rgQuick(k){const t=iso(TODAY),d=TODAY.getDay(),mon=bioAdd(t,-((d+6)%7));
 if(k==="tw")return[mon,t];if(k==="lw")return[bioAdd(mon,-7),bioAdd(mon,-1)];
 if(k==="tm")return[t.slice(0,8)+"01",t];if(k==="lm"){const a=new Date(TODAY.getFullYear(),TODAY.getMonth()-1,1),b=new Date(TODAY.getFullYear(),TODAY.getMonth(),0);return[iso(a),iso(b)]}
 return[t,t]}
const RG_Q=[["tw","This week"],["lw","Last week"],["tm","This month"],["lm","Last month"]];
function bioRangeNav(){rgDefault();const cur=RG_Q.find(([k])=>{const[a,b]=rgQuick(k);return a===UI.rgF&&b===UI.rgT});
 return`<span class="dstep rg-dates"><label class="rg-l">From <input type="date" id="rg-f" value="${UI.rgF}" max="${iso(TODAY)}"></label><label class="rg-l">to <input type="date" id="rg-t" value="${UI.rgT}" max="${iso(TODAY)}"></label></span>
 <span class="chips rg-q">${RG_Q.map(([k,l])=>`<button class="chip" data-rgq="${k}" aria-pressed="${cur&&cur[0]===k}">${l}</button>`).join("")}</span>`}
function bioRangeRows(f,t){const out=new Map(),last=t<iso(TODAY)?t:iso(TODAY);
 for(let D=f;D<=last;D=bioAdd(D,1)){bioDay(D).rows.forEach(r=>{if(!out.has(r.p.id))out.set(r.p.id,{p:r.p,no:r.no,exp:0,pres:0,late:0,lmin:0,abs:0,exc:0,early:0,noout:0,hrs:0,nh:0,days:0});const o=out.get(r.p.id);
  if(r.why)return;if(r.st==="Not in yet")return;o.exp++;
  if(r.st==="Present"||r.st==="Late"){o.pres++;if(r.hrs!=null){o.hrs+=r.hrs;o.nh++}}
  if(r.st==="Late"){o.late++;const m=(r.notes||[]).map(x=>/^(\d+) min after/.exec(x)).find(Boolean);if(m)o.lmin+=+m[1]}
  if(r.st==="Absent")o.abs++;if(r.st==="Excused")o.exc++;
  if((r.notes||[]).some(x=>/^left at /.test(x)))o.early++;if((r.notes||[]).some(x=>/^no out punch/.test(x)))o.noout++})}
 return[...out.values()].filter(o=>o.exp||o.pres)}
const RG_F=[["all","All"],["abs","Absent"],["late","Late"],["early","Left early"],["noout","No out punch"],["low","Under 75%"]];
const rgOk=o=>{const f=UI.rgFl||"all";return f==="all"||(f==="abs"?o.abs>0:f==="late"?o.late>0:f==="early"?o.early>0:f==="noout"?o.noout>0:f==="low"?(bioPct(o)!=null&&bioPct(o)<75):true)};
function bioRangeHtml(){rgDefault();const f=UI.rgF,t=UI.rgT,n=rgDays(f,t);
 if(n>RG_MAX)return`<div class="panel"><div class="flag" style="margin:0">Choose ${RG_MAX} days or fewer (now ${n}). For longer periods use the Month view.</div></div>`;
 if(f>iso(TODAY))return`<div class="panel empty">These days have not come yet.</div>`;
 if(!bioHave(f,t))return`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const all=bioRangeRows(f,t).filter(o=>bioMatch(o.p)),R=all.filter(rgOk).sort((a,b)=>b.abs-a.abs||b.late-a.late||specIdx(a.p.spec)-specIdx(b.p.spec)||a.p.name.localeCompare(b.p.name));
 const cnt=k=>all.filter(o=>{const s=UI.rgFl;UI.rgFl=k;const ok=rgOk(o);UI.rgFl=s;return ok}).length;
 const tot=all.reduce((a,o)=>{a.exp+=o.exp;a.pres+=o.pres;a.exc+=o.exc;return a},{exp:0,pres:0,exc:0}),tp=tot.exp-tot.exc>0?Math.round(tot.pres/(tot.exp-tot.exc)*100):null;
 const fdx=D=>P(D).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
 return`${BIO.err?`<div class="flag">${esc(BIO.err)}</div>`:""}<div class="panel" style="display:grid;gap:10px" id="bio-range">
 <h3 style="margin:0">${f===t?fdx(f):`${fdx(f)} to ${fdx(t)}`} · ${n} day${n>1?"s":""}${t>=iso(TODAY)?" (today so far)":""}</h3>
 <p class="subt" style="margin:0">${all.length} PGTs on duty in these days${tp!=null?` · overall attendance <b>${tp}%</b>`:""}. Each day is checked against the PGT's duty and the department's grace (Duty hours tab).</p>
 <div class="chips">${RG_F.map(([k,l])=>`<button class="chip" data-rgfl="${k}" aria-pressed="${(UI.rgFl||"all")===k}">${l}${k==="all"?"":`<span class="c">${cnt(k)}</span>`}</button>`).join("")}</div>
 <div class="tblwrap"><table id="rg-tbl"><thead><tr><th>No.</th><th>PGT</th><th>Duty</th><th class="num">Duty days</th><th class="num">Present</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Left early</th><th class="num">No out</th><th class="num">Excused</th><th class="num">Attendance</th><th class="num">Average hours</th></tr></thead><tbody>
 ${R.map(o=>{const pc=bioPct(o),d=bdUsual(o.p);return`<tr data-rgpid="${o.p.id}"><td class="code">${esc(o.no||"—")}</td><td><a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a><div class="subt">${esc(o.p.spec)}</div></td><td class="subt">${esc(d.n)}<br>${esc(bdDutyTxt(d))}, grace ${bdGrace(o.p.spec)} min</td>
  <td class="num">${o.exp}</td><td class="num">${o.pres}</td><td class="num">${o.late?`<b class="d-amber">${o.late}</b>${o.lmin?`<div class="subt">${o.lmin} min</div>`:""}`:0}</td><td class="num">${o.abs?`<b class="d-red">${o.abs}</b>`:0}</td><td class="num">${o.early?`<b class="d-amber">${o.early}</b>`:0}</td><td class="num">${o.noout||0}</td><td class="num">${o.exc}</td>
  <td class="num">${pc!=null?`<b class="${pc<75?"d-red":""}">${pc}%</b>`:"—"}</td><td class="num">${o.nh?Math.round(o.hrs/o.nh*10)/10:"—"}</td></tr>`}).join("")||`<tr><td colspan="12" class="subt">Nobody here.</td></tr>`}</tbody></table></div></div>`}

/* page: chips, head line, Excel */
{const _v=vBio;vBio=function(){let h=_v();
 h=h.replace(/<button class="chip" data-bioview="io"/,`<button class="chip" data-bioview="range" aria-pressed="${UI.bioView==="range"}">Date range</button>$&`);
 h=h.replace(/(<button class="chip" data-bioview="week"[^>]*>Weekly review<\/button>)/,`$1<button class="chip" data-bioview="duty" aria-pressed="${UI.bioView==="duty"}">Duty hours</button>`);
 h=h.replace(/duty starts [0-9:]+, late after \d+ minutes\./,`each department's duty hours and grace are on the <a href="#bio" data-bioview="duty">Duty hours</a> tab.`);
 return h}}
{const _e=EXPORTS.bio;EXPORTS.bio=()=>{if(UI.bioView!=="range")return _e();rgDefault();const f=UI.rgF,t=UI.rgT;
 const R=bioRangeRows(f,t).filter(o=>bioMatch(o.p)&&rgOk(o));
 return{file:`PGT attendance ${f} to ${t}`,sheets:[sheetFrom("Date range",R.map(o=>{const d=bdUsual(o.p);return{"Machine no.":o.no||"","Name":"Dr. "+o.p.name,"Specialty":o.p.spec,"Programme":o.p.program||"","Usual duty":`${d.n} (${bdDutyTxt(d)})`,"Grace (min)":bdGrace(o.p.spec),"Duty days":o.exp,"Present":o.pres,"Late":o.late,"Minutes late":o.lmin,"Absent":o.abs,"Left early":o.early,"No out punch":o.noout,"Excused":o.exc,"Attendance %":bioPct(o)!=null?bioPct(o):"","Average hours":o.nh?Math.round(o.hrs/o.nh*10)/10:""}}))]}}}
/* the weekly review uses the department's usual duty first and its grace */
{const _m=brevMake;brevMake=function(spec,from){const r=_m(spec,from);if(r&&r.v===2){const u=bdUsual({spec}),W=(r.duties||[]).slice(),i=W.findIndex(x=>x.k===u.k);if(i>0)W.unshift(W.splice(i,1)[0]);r.duties=W;r.cfg={...(r.cfg||bdOpt()),grace:bdGrace(spec)};persist()}return r}}
/* Settings keeps a link */
function bdSetLink(){return`<p class="subt" style="margin:0" id="bd-set-link">Duty timings, each department's usual duty and grace: <a href="#bio" data-bioview="duty">PGT attendance → Duty hours</a>.</p>`}

document.addEventListener("change",e=>{const t=e.target;if(!DB||!t.dataset)return;
 if(t.id==="rg-f"||t.id==="rg-t"){if(!t.value)return;if(t.id==="rg-f")UI.rgF=t.value;else UI.rgT=t.value;if(UI.rgF>UI.rgT)[UI.rgF,UI.rgT]=[UI.rgT,UI.rgF];render();return}
 if(isViewer())return;
 if(t.dataset.bddk!=null){const s=t.dataset.bddk;bdDeptSave(s,"k",t.value);log(`Attendance rule: ${s} usual duty ${t.value?bdName(t.value):"default"}`,"bio");toast("Saved");render();return}
 if(t.dataset.bddg!=null){const s=t.dataset.bddg;bdDeptSave(s,"g",t.value);log(`Attendance rule: ${s} grace ${t.value===""?"usual":t.value+" min"}`,"bio");toast("Saved");render();return}});
document.addEventListener("click",e=>{const t=e.target.closest("[data-rgq],[data-rgfl]");if(!t||!DB)return;
 if(t.dataset.rgq){[UI.rgF,UI.rgT]=rgQuick(t.dataset.rgq);render();return}
 if(t.dataset.rgfl){UI.rgFl=t.dataset.rgfl;render()}});
