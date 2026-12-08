/* ---------- PGT attendance: in and out for every day, more filters (p89; no SQL) ----------
   - "In and out" view (UI.bioView="io", week from UI.ioW, a Monday): every PGT, every day of the week, with the time
     in and out (next morning for an overnight duty), the duty recorded and the status, so the punches can be held
     against the duty roster. Filters: All, absent on any day, late on any day, left early / no out punch. Excel.
   - Where filter on Day, Month and In and out (UI.bioWh): at RIC, not at RIC, or one place (bioWhereNow: where the
     PGT is now). bioMatch is a const: changed through a rep in build.py to call bioWhereOk.
   - Month view: All, absent at least once, late at least once, below 75% (UI.bioMF; bioMonthOk, a rep in build.py).
   - A review page (#brev-<id>): "The whole week" under the review, each PGT's in and out on every day, with the
     duty chosen where there is one. */
UI.bioWh=UI.bioWh||"";UI.bioMF=UI.bioMF||"all";UI.ioF=UI.ioF||"all";UI.ioW=UI.ioW||brevMon(iso(TODAY));
const bioWhereOf=p=>{try{return typeof bioWhereNow==="function"?bioWhereNow(p)||"At RIC":"At RIC"}catch(e){return"At RIC"}};
function bioWhereOk(p){const w=UI.bioWh;if(!w)return true;const n=bioWhereOf(p);return w==="ric"?n==="At RIC":w==="out"?n!=="At RIC":n===w}
function bioWhereSel(){const L=[...new Set(DB.pgts.filter(p=>p.bioNo!=null&&String(p.bioNo).trim()).map(bioWhereOf))].filter(x=>x!=="At RIC").sort();
 return`<select id="bio-wh" aria-label="Where"><option value="">At RIC and away</option><option value="ric" ${UI.bioWh==="ric"?"selected":""}>At RIC</option><option value="out" ${UI.bioWh==="out"?"selected":""}>Not at RIC</option>${L.map(x=>`<option value="${esc(x)}" ${UI.bioWh===x?"selected":""}>${esc(x)}</option>`).join("")}</select>`}
const BIO_MF=[["all","All"],["abs","Absent at least once"],["late","Late at least once"],["low","Below 75%"]];
function bioMonthOk(o){const f=UI.bioMF;if(f==="abs")return o.abs>0;if(f==="late")return o.late>0;if(f==="low"){const v=bioPct(o);return v!=null&&v<75}return true}
const bioMonthChips=()=>`<div class="chips" id="bio-mf">${BIO_MF.map(([k,l])=>`<button class="chip" data-biomf="${k}" aria-pressed="${UI.bioMF===k}">${l}</button>`).join("")}</div>`;

/* ---------- the week of ins and outs ---------- */
const IO_F=[["all","All"],["abs","Absent on any day"],["late","Late on any day"],["short","Left early or no out punch"]];
const ioDays=from=>{const L=[];for(let i=0;i<7;i++){const D=bioAdd(from,i);if(D<=iso(TODAY))L.push(D)}return L};
const ioDayTxt=D=>P(D).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
function ioDutyTxt(r){const rec=r.bdRec;if(!rec)return"";const d=bdFind(rec.k),n=bdNon(rec.k);return d?d.n:n?n[1]:""}
function ioShort(r){return!r.why&&!r.ex&&(r.st==="Present"||r.st==="Late")&&(r.bdFlag||!r.last||(r.notes||[]).some(n=>/left|no out|short/i.test(n)))}
function ioRows(from){const M=new Map(),days=ioDays(from);
 days.forEach(D=>bioDay(D).rows.forEach(r=>{if(!bioMatch(r.p))return;if(!M.has(r.p.id))M.set(r.p.id,{p:r.p,no:r.no||"",d:{}});M.get(r.p.id).d[D]=r}));
 const f=UI.ioF,ok=o=>{const R=Object.values(o.d);return f==="abs"?R.some(r=>r.st==="Absent"):f==="late"?R.some(r=>r.st==="Late"):f==="short"?R.some(ioShort):true};
 return{days,rows:[...M.values()].filter(ok).sort((a,b)=>specIdx(a.p.spec)-specIdx(b.p.spec)||a.p.name.localeCompare(b.p.name))}}
function ioCell(r){if(!r)return`<td class="subt">—</td>`;const i=bioHM(r.first),o=bioHM(r.last),dt=ioDutyTxt(r);
 const tone=r.st==="Absent"?"d-red":r.st==="Late"||ioShort(r)?"d-amber":"";
 const io=i&&o?`${i}–${o}${r.lastNext?"<sup>+1</sup>":""}`:i?`${i} in · no out`:o?`no in · ${o} out`:"";
 return`<td class="io-c" data-io="${esc(r.p.id)}|${esc(r.d||"")}"><div class="${tone}" style="white-space:nowrap;font-variant-numeric:tabular-nums">${io||(r.why?"":"no punch")}</div>
  <div class="subt" style="white-space:nowrap">${esc(r.why?r.why.replace(/^On rotation · /,"Rotation: "):r.ex?r.ex.why:r.st)}${dt&&!r.why?` · ${esc(dt)}`:""}</div></td>`}
function bioIoNav(){const from=UI.ioW,to=bioAdd(from,6);
 return`<button class="btn small" data-iow="-7" aria-label="Previous week">‹</button><b id="io-week">${brevWeekTxt(from,to)}</b><button class="btn small" data-iow="7" aria-label="Next week">›</button><button class="btn small" data-iow="0">This week</button>`}
function bioIoHtml(){const from=UI.ioW,to=bioAdd(from,6);
 if(from>iso(TODAY))return`<div class="panel empty">This week has not started yet.</div>`;
 if(!bioHave(from,to))return`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const{days,rows}=ioRows(from);days.forEach(D=>rows.forEach(o=>{if(o.d[D])o.d[D].d=D}));
 return`<div class="panel" style="display:grid;gap:10px" id="bio-io"><h3 style="margin:0">In and out, ${brevWeekTxt(from,to)}</h3>
 <p class="subt" style="margin:0">Every PGT's first punch in and last punch out on each day (<sup>+1</sup>: out the next morning after an overnight duty), with the duty recorded for the day. Compare with the duty roster; use <b>Duty</b> on the Day view to record a different duty.</p>
 <div class="chips">${IO_F.map(([k,l])=>`<button class="chip" data-iof="${k}" aria-pressed="${UI.ioF===k}">${l}</button>`).join("")}</div>
 <div class="tblwrap"><table id="io-tbl"><thead><tr><th>PGT</th>${days.map(D=>`<th>${ioDayTxt(D)}</th>`).join("")}</tr></thead><tbody>
 ${rows.map(o=>`<tr><td><a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a><div class="subt">${esc(o.p.spec)}${o.no?` · No. ${esc(o.no)}`:""}</div></td>${days.map(D=>ioCell(o.d[D])).join("")}</tr>`).join("")||`<tr><td colspan="8" class="subt">Nobody here.</td></tr>`}
 </tbody></table></div></div>`}
{const _v=vBio;vBio=function(){let h=_v();h=h.replace('<input type="search" id="bio-q"',bioWhereSel()+'<input type="search" id="bio-q"');
 h=h.replace(/<button class="chip" data-bioview="week"/,`<button class="chip" data-bioview="io" aria-pressed="${UI.bioView==="io"}">In and out</button><button class="chip" data-bioview="week"`);return h}}
{const _e=EXPORTS.bio;EXPORTS.bio=()=>{if(UI.bioView!=="io")return _e();const{days,rows}=ioRows(UI.ioW);
 const wide=rows.map(o=>{const r={"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Specialty":o.p.spec,"Where now":bioWhereOf(o.p)};days.forEach(D=>{const x=o.d[D];r[ioDayTxt(D)]=x?`${bioHM(x.first)||""}${x.first||x.last?"–":""}${bioHM(x.last)||""}${x.lastNext?" (+1)":""} ${x.why||x.st}`.trim():""});return r});
 const long=[];rows.forEach(o=>days.forEach(D=>{const x=o.d[D];if(!x)return;long.push({"Date":D,"Day":P(D).toLocaleDateString("en-GB",{weekday:"long"}),"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Specialty":o.p.spec,"In":bioHM(x.first)||"","Out":(bioHM(x.last)||"")+(x.lastNext?" (next day)":""),"Hours":x.hrs??"","Duty":ioDutyTxt(x),"Status":x.st,"Reason":x.why||(x.ex?x.ex.why:""),"Notes":(x.notes||[]).join("; ")})}));
 return{file:`PGT attendance in and out, week of ${UI.ioW}`,sheets:[sheetFrom("Week",wide),sheetFrom("Each day",long)]}}}
document.addEventListener("click",e=>{const t=e.target.closest("[data-iow],[data-iof],[data-biomf]");if(!t||!DB)return;
 if(t.dataset.iow!=null){const n=+t.dataset.iow;UI.ioW=n===0?brevMon(iso(TODAY)):bioAdd(UI.ioW,n);return render()}
 if(t.dataset.iof){UI.ioF=t.dataset.iof;return render()}
 if(t.dataset.biomf){UI.bioMF=t.dataset.biomf;return render()}});
document.addEventListener("change",e=>{if(e.target.id!=="bio-wh"||!DB)return;UI.bioWh=e.target.value;render()});

/* ---------- a review page: the whole week ---------- */
function brevWeekGrid(r){const rows=r&&r.rows||[];if(!rows.length)return"";const days=[];for(let i=0;i<7;i++){const D=bioAdd(r.from,i);if(rows.some(o=>o.days.some(x=>x.d===D)))days.push(D)}
 const cell=(o,D)=>{const x=o.days.find(y=>y.d===D);if(!x)return`<td class="subt">—</td>`;const key=o.pid+"|"+D,k=typeof brevChoice==="function"&&brevV2(r)?brevChoice(r,key):"";
  const tone=x.s==="Absent"?"d-red":x.s==="Late"||x.x?"d-amber":"",io=x.i&&x.o?`${x.i}–${x.o.replace(" next day","<sup>+1</sup>")}`:x.i?`${x.i} in · no out`:x.o?`no in · ${x.o.replace(" next day","<sup>+1</sup>")} out`:x.w?"":"no punch";
  return`<td><div class="${tone}" style="white-space:nowrap;font-variant-numeric:tabular-nums">${io}</div><div class="subt" style="white-space:nowrap">${esc(x.w||x.s)}${k?` · <b>${esc(bdName(k,brevDuties(r)))}</b>`:""}</div></td>`};
 return`<details class="panel" id="brev-week" style="display:grid;gap:8px" open><summary style="cursor:pointer;font-weight:700">The whole week: in and out of every PGT</summary>
 <p class="subt" style="margin:0">Each PGT's first punch in and last punch out on every day of the week (<sup>+1</sup>: the next morning), with the duty chosen in the review, to compare with the duty roster.</p>
 <div class="tblwrap"><table><thead><tr><th>PGT</th>${days.map(D=>`<th>${ioDayTxt(D)}</th>`).join("")}</tr></thead><tbody>
 ${rows.map(o=>`<tr><td><a href="#pgt-${o.pid}">Dr. ${esc(o.n)}</a>${o.no?`<div class="subt">No. ${esc(o.no)}</div>`:""}</td>${days.map(D=>cell(o,D)).join("")}</tr>`).join("")}</tbody></table></div></details>`}
{const _v=vBrev;vBrev=function(){const h=_v(),r=brevGet(route.id);if(!r)return h;return h+brevWeekGrid(r)}}
