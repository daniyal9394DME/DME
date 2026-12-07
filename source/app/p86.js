/* =====================================================================
   P86 · DUTY HOURS FOR PGT ATTENDANCE, AND THE WEEKLY REVIEW BY DUTY
   - Duty hours (Settings → Fingerprint attendance), editable:
       Morning station 08:00–14:00 (the usual duty),
       Evening ER with morning station 08:00–21:00,
       Night ER with morning station 08:00–08:00 next day (post-call off),
       24-hour ward duty 08:00–08:00 next day (post-call off).
     DB.settings.bio.duties [{k,n,f,t,pc}]; the first is the usual duty.
     A duty that ends at or before it starts ends the next day: its out
     punch is the first punch the next morning (before 12:00), unless the
     PGT punched out the same day.
   - Each day is checked against the PGT's duty that day: the usual duty,
     or the one recorded for that day (DB.bioduty, own collection, no SQL:
     {id,pid,d,k,n,by,at,rev,src}; k is a duty key or one of BD_NON).
     Late: in after the start plus "late after"; left early: out more than
     bio.early minutes before the end; no out punch.
   - Repeat punches: a punch within bio.dup minutes (default 15) of the
     PGT's previous punch is ignored (pressed twice by mistake).
   - Weekly review (records made from now on, r.v=2): one row per day that
     does not fit the duty: day, in, out, and "What duty did the PGT do?".
     The result (present, late, left early, absent) is worked out from the
     punches at once. Each day keeps its punches (T) and the next morning's
     (N), and the record keeps the duty hours (r.duties, r.cfg), so the
     public link needs no settings. Accepting records each day's duty in
     DB.bioduty; the attendance pages then use it. Reviews made before
     this keep the earlier form (p83.js).
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("bioduty"))ARR_COLLS.push("bioduty");
const BD_NON=[["pc","Post-call day off","why"],["off","Day off (on the roster)","why"],["lv","On leave","why"],["od","Official duty elsewhere","exc"],["ab","Absent","abs"],["x","Other (write a note)","exc"]];
const bdDefDuties=()=>{const s=(DB&&DB.settings&&DB.settings.bio&&DB.settings.bio.start)||"08:00";
 return[{k:"m",n:"Morning station",f:s,t:"14:00"},{k:"e",n:"Evening ER (with morning station)",f:s,t:"21:00"},{k:"n",n:"Night ER (with morning station)",f:s,t:"08:00",pc:true},{k:"w",n:"24-hour ward duty",f:"08:00",t:"08:00",pc:true}]};
const bdDuties=()=>{const L=DB&&DB.settings&&DB.settings.bio&&DB.settings.bio.duties;return Array.isArray(L)&&L.length?L.filter(x=>x&&x.k&&x.f&&x.t):bdDefDuties()};
const bdOver=d=>bioMin(d.t)<=bioMin(d.f);
const bdHM=m=>{m=((m%1440)+1440)%1440;return String(m/60|0).padStart(2,"0")+":"+String(m%60).padStart(2,"0")};
const bdDutyTxt=d=>`${d.f}–${d.t}${bdOver(d)?" next day":""}`;
const bdOpt=()=>{const c=bioCfg();return{day:c.day||"05:00",grace:+c.grace||0,early:c.early!=null&&c.early!==""?+c.early:15}};
const bdDup=()=>{const v=bioCfg().dup;return v==null||v===""||isNaN(+v)?15:Math.max(0,+v)};

/* ---------- repeat punches ---------- */
function bdDedupe(){const m=bdDup();if(BIO.rows!==BIO._dd)BIO._raw=BIO.rows;else if(BIO._ddk===m)return;
 const last=new Map(),out=[];let n=0;
 [...(BIO._raw||[])].sort((a,b)=>a.t<b.t?-1:a.t>b.t?1:0).forEach(r=>{const u=String(r.u).trim(),t=Date.parse(String(r.t).replace(" ","T")),l=last.get(u);
  if(l!=null&&m>0&&t-l<m*60000){n++;return}last.set(u,t);out.push(r)});
 BIO.rows=out;BIO._dd=out;BIO._ddk=m;BIO.dupN=n;BIO._ix=null}
function bdIx(){if(BIO._ix&&BIO._ixs===BIO.rows)return BIO._ix;const m=new Map();BIO.rows.forEach(r=>{const k=String(r.u).trim();if(!m.has(k))m.set(k,[]);m.get(k).push(r.t)});m.forEach(L=>L.sort());BIO._ix=m;BIO._ixs=BIO.rows;return m}

/* ---------- each day's duty ---------- */
const bdList=()=>{if(!DB.bioduty)DB.bioduty=[];return DB.bioduty};
let BD_IX={a:null,n:-1,m:null};
function bdRec(pid,d){const L=bdList();if(BD_IX.a!==L||BD_IX.n!==L.length){const m=new Map();L.forEach(x=>{if(x&&x.pid&&x.d)m.set(x.pid+"|"+x.d,x)});BD_IX={a:L,n:L.length,m}}const x=BD_IX.m.get(pid+"|"+d);return x&&x.k?x:null}
function bdSet(pid,d,k,n,extra){const L=bdList();let x=L.find(y=>y.pid===pid&&y.d===d);if(!x){x={id:uid("BD"),pid,d};L.push(x)}Object.assign(x,{k:k||"",n:n||"",by:ME,at:new Date().toISOString()},extra||{});BD_IX.n=-1;return x}
const bdFind=(k,duties)=>(duties||bdDuties()).find(x=>x.k===k);
const bdNon=k=>BD_NON.find(x=>x[0]===k);
const bdName=(k,duties)=>{const d=bdFind(k,duties);if(d)return`${d.n} (${bdDutyTxt(d)})`;const x=bdNon(k);return x?x[1]:k||""};

/* ---------- a day against a duty ----------
   T: the day's punches "HH:MM" (the day runs from bio.day to bio.day), N: the
   next morning's punches (bio.day to 12:00), d: the duty, o: {day,grace,early},
   now: minutes since the day's midnight (Infinity for past days). */
function bdEval(T,N,d,o,now){const ds=bioMin(o.day),tm=x=>{const m=bioMin(x);return m<ds?m+1440:m};now=now==null?Infinity:now;
 const fM=bioMin(d.f),ov=bdOver(d),tM=bioMin(d.t)+(ov?1440:0),t=(T||[]).map(tm).sort((a,b)=>a-b);
 const iM=t.length?t[0]:null;let oM=null,on=false;if(t.length>1)oM=t[t.length-1];else if(ov&&N&&N.length){oM=1440+bioMin(N[0]);on=true}
 let st,late=0;const notes=[];
 if(iM==null)st=now<fM+o.grace?"Not in yet":"Absent";else{late=iM-fM;st=late>o.grace?"Late":"Present";if(st==="Late")notes.push(`${late} min after ${d.f}`)}
 if(iM!=null&&now>=tM){if(oM==null)notes.push("no out punch");else if(oM<tM-o.early)notes.push(`left at ${bdHM(oM)}, duty till ${d.t}${ov?" next day":""}`)}
 return{st,iM,oM,on,late,notes,i:iM==null?"":bdHM(iM),o:oM==null?"":bdHM(oM)+(on?" next day":""),hrs:iM!=null&&oM!=null?Math.round((oM-iM)/6)/10:null,flag:st==="Absent"||st==="Late"||notes.length>0}}

/* ---------- the attendance pages use the duty ---------- */
function bdFix(r,D){const o=bdOpt(),L=r.no?bdIx().get(r.no)||[]:[],D1=bioAdd(D,1),a=D+" "+o.day,b=D1+" "+o.day,c=D1+" 12:00";
 const TS=L.filter(t=>t>=a&&t<b),NS=L.filter(t=>t>=b&&t<c),T=TS.map(t=>t.slice(11,16)),N=NS.map(t=>t.slice(11,16));
 const rec=bdRec(r.p.id,D),W=bdDuties(),duty=rec?bdFind(rec.k):null,non=rec?bdNon(rec.k):null;
 r.bdT=T;r.bdN=N;r.bdK=rec?rec.k:"";r.bdRec=rec;r.bdFlag=false;r.bdNotes=[];
 const plain=()=>{r.first=TS[0]||"";r.last=TS.length>1?TS[TS.length-1]:"";r.n=TS.length;r.hrs=r.first&&r.last?Math.round((Date.parse(r.last.replace(" ","T"))-Date.parse(r.first.replace(" ","T")))/36e5*10)/10:null;
  if(r.why)r.st=r.first?"Came (not on duty)":"Not on duty"};
 if(r.why&&!(duty&&/^(Weekly off|Holiday)$/.test(r.why)))return plain();
 if(r.why)r.why=null;
 if(r.ex)return plain();
 if(non){plain();const why=non[2];
  if(why==="why"){r.why=non[1];r.st=r.first?"Came (not on duty)":"Not on duty"}
  else if(why==="exc"){r.st="Excused";r.ex={why:non[1],note:rec.n||"",bd:true};r.notes=[]}
  else{r.st="Absent";r.notes=["confirmed absent"+(rec.src?` by ${rec.src}`:"")]}return}
 /* the day after an overnight duty with post-call off: only the morning punch that ended it */
 const prev=bdRec(r.p.id,bioAdd(D,-1)),pd=prev?bdFind(prev.k):null;
 if(!rec&&pd&&bdOver(pd)&&pd.pc&&T.every(t=>bioMin(t)<720&&bioMin(t)>=bioMin(o.day))){plain();r.why="Post-call day off";r.st=r.first?"Came (not on duty)":"Not on duty";return}
 const d=duty||W[0],today=iso(TODAY),now=D<today?(P(today)-P(D))/864e5*1440+new Date().getHours()*60+new Date().getMinutes():D===today?new Date().getHours()*60+new Date().getMinutes():-1;
 const e=bdEval(T,N,d,o,now);
 r.first=TS[0]||"";r.last=e.on?NS[0]:(TS.length>1?TS[TS.length-1]:"");r.lastNext=e.on;r.n=TS.length;r.hrs=e.hrs;r.st=e.st;
 r.bdFlag=e.flag;r.bdNotes=e.notes;r.notes=[...e.notes];
 if(rec)r.notes.unshift(`Duty: ${d.n}${e.on?`; out ${e.o}`:""}${rec.n?` (${rec.n})`:""}`);
 if(!r.no)r.notes.push("no machine number")}
{const _b=bioDay;bioDay=function(D){bdDedupe();const R=_b(D);R.rows.forEach(r=>{try{bdFix(r,D)}catch(e){console.error(e)}});return R}}

/* the day page: "Duty" next to "Excuse"; "Undo excuse" also undoes a duty that excused the day */
{const _v=bioDayHtml;bioDayHtml=function(){return _v().replace(/<button class="btn small" data-act="bio-ex" data-id="([^"]+)">Excuse<\/button>/g,`<button class="btn small" data-act="bd-set" data-id="$1">Duty</button>$&`)}}
function sheetBdSet(p,D){const rec=bdRec(p.id,D),W=bdDuties();
 openSheet(`Duty · Dr. ${p.name}`,`<p class="subt" style="margin:0">${fd(D)}. The day is checked against this duty's hours.</p>
  <label class="f">Duty that day<select name="k"><option value="">Usual duty: ${esc(bdName(W[0].k))}</option><optgroup label="Duty">${W.slice(1).map(d=>`<option value="${esc(d.k)}" ${rec&&rec.k===d.k?"selected":""}>${esc(bdName(d.k))}</option>`).join("")}</optgroup><optgroup label="No duty">${BD_NON.map(x=>`<option value="${x[0]}" ${rec&&rec.k===x[0]?"selected":""}>${esc(x[1])}</option>`).join("")}</optgroup></select></label>
  <label class="f">Note <span class="h">optional</span><input name="n" value="${esc(rec?rec.n||"":"")}" placeholder="e.g. swapped with Dr. …"></label>`,()=>{
  const k=fv("k");bdSet(p.id,D,k,fv("n"),{src:ME});log(`Attendance: Dr. ${p.name}, ${fd(D)}: duty ${k?bdName(k):"usual"}`,"pgt-"+p.id);toast("Saved");return true},"Save")}
document.addEventListener("click",e=>{const t=e.target.closest('[data-act="bd-set"],[data-act="bio-unex"]');if(!t||!DB||isViewer())return;const p=DB.pgts.find(x=>x.id===t.dataset.id),D=UI.bioD;if(!p)return;
 if(t.dataset.act==="bd-set"){e.preventDefault();e.stopImmediatePropagation();return sheetBdSet(p,D)}
 if(!bioEx().some(x=>x.pid===p.id&&x.date===D)&&bdRec(p.id,D)){e.preventDefault();e.stopImmediatePropagation();bdSet(p.id,D,"","");log(`Attendance: Dr. ${p.name}, ${fd(D)}: duty cleared`,"pgt-"+p.id);persist();render()}},true);

/* ---------- settings: duty hours, left early, repeat punches ---------- */
{const _v=bioSetPanel;bioSetPanel=function(){const c=bioCfg(),can=!isViewer(),dis=can?"":"disabled",W=bdDuties();let h=_v();
 h=h.replace(/<label class="f">Duty starts<input[^>]*><\/label>/,"").replace(/<label class="f">Full day: at least \(hours\)<input[^>]*><\/label>/,"");
 h=h.replace(/(<label class="f">Late after \(minutes\)<input[^>]*><\/label>)/,`$1<label class="f">Left early: more than (minutes) before the duty ends<input type="number" min="0" max="240" data-bdnum="early" value="${esc(bdOpt().early)}" ${dis}></label><label class="f">Second punch ignored within (minutes) <span class="h">pressed twice</span><input type="number" min="0" max="60" data-bdnum="dup" value="${esc(bdDup())}" ${dis}></label>`);
 const tbl=`<div class="f" id="bd-duties" style="display:grid;gap:6px"><span style="font-weight:600">Duty hours</span><span class="subt">Each day is checked against the PGT's duty. The first is the usual duty, used unless the department's weekly review or the office says otherwise. A duty that ends at or before its start ends the next day (out punch the next morning).</span>
  <div class="tblwrap"><table><thead><tr><th>Duty</th><th>Starts</th><th>Ends</th><th>Post-call day off after it</th>${can?"<th></th>":""}</tr></thead><tbody>
  ${W.map((d,i)=>`<tr><td><input data-bdd="${i}.n" value="${esc(d.n)}" ${dis} style="min-width:12em" aria-label="Duty name">${i===0?'<div class="subt">usual duty</div>':""}</td><td><input type="time" data-bdd="${i}.f" value="${esc(d.f)}" ${dis} aria-label="Starts"></td><td><input type="time" data-bdd="${i}.t" value="${esc(d.t)}" ${dis} aria-label="Ends"></td><td><input type="checkbox" data-bdd="${i}.pc" ${d.pc?"checked":""} ${dis} aria-label="Post-call day off"></td>
   ${can?`<td class="actions">${i?`<button type="button" class="btn small" data-act="bd-dfirst" data-i="${i}">Make usual</button><button type="button" class="btn small" data-act="bd-drem" data-i="${i}">Remove</button>`:""}</td>`:""}</tr>`).join("")}</tbody></table></div>
  ${can?`<div><button type="button" class="btn small" data-act="bd-dadd">Add a duty</button></div>`:""}</div>`;
 const k='<p class="subt" style="margin:0">Holidays:';return h.includes(k)?h.replace(k,tbl+k):h}}
const bdSaveDuties=(W,what)=>{const c={...((DB.settings&&DB.settings.bio)||{})};c.duties=W;if(W[0])c.start=W[0].f;DB.settings.bio=c;log("Attendance rule: duty hours "+what,"bio");persist()};
document.addEventListener("change",e=>{const t=e.target;if(!DB||isViewer()||!t.dataset)return;
 if(t.dataset.bdnum){const v=+t.value;if(t.value===""||isNaN(v)||v<0){toast("Enter a number");return}const c={...((DB.settings&&DB.settings.bio)||{})};c[t.dataset.bdnum]=v;DB.settings.bio=c;
  log(`Attendance rule: ${t.dataset.bdnum==="dup"?"second punch ignored within (minutes)":"left early (minutes)"} ${v}`,"bio");persist();toast("Saved");return}
 if(t.dataset.bdd){const[i,f]=t.dataset.bdd.split("."),W=bdDuties().map(x=>({...x})),d=W[+i];if(!d)return;
  if(f==="pc")d.pc=t.checked;else{const v=t.value.trim();if(!v){toast("This cannot be empty");return}d[f]=v}
  bdSaveDuties(W,`changed (${d.n})`);toast("Saved")}});
document.addEventListener("click",e=>{const t=e.target.closest('[data-act="bd-dadd"],[data-act="bd-drem"],[data-act="bd-dfirst"]');if(!t||!DB||isViewer())return;e.preventDefault();
 const W=bdDuties().map(x=>({...x})),i=+t.dataset.i;
 if(t.dataset.act==="bd-dadd"){let n=1;while(W.some(x=>x.k==="d"+n))n++;W.push({k:"d"+n,n:"New duty",f:"08:00",t:"14:00"});bdSaveDuties(W,"added")}
 if(t.dataset.act==="bd-drem"){if(!W[i]||!confirm(`Remove “${W[i].n}”? Days already recorded with it are then checked against the usual duty.`))return;const x=W.splice(i,1)[0];bdSaveDuties(W,`removed (${x.n})`)}
 if(t.dataset.act==="bd-dfirst"){if(!W[i])return;const x=W.splice(i,1)[0];W.unshift(x);bdSaveDuties(W,`usual duty now ${x.n}`)}
 render()});

/* ---------- the weekly review: one row per day that does not fit the duty ---------- */
const brevV2=r=>!!r&&(r.v===2||(r.rows||[]).some(o=>(o.days||[]).some(x=>Array.isArray(x.T))));
{const _r=brevRows;brevRows=function(spec,from){bdDedupe();const to=bioAdd(from,6),last=to<iso(TODAY)?to:bioAdd(iso(TODAY),-1),M=new Map();
 for(let D=from;D<=last;D=bioAdd(D,1))bioDay(D).rows.filter(r=>r.p.spec===spec&&r.no).forEach(r=>{if(!M.has(r.p.id))M.set(r.p.id,{pid:r.p.id,n:r.p.name,no:r.no||"",days:[]});
  const w=r.why||(r.ex?r.ex.why:"");M.get(r.p.id).days.push({d:D,s:r.st,i:bioHM(r.first),o:bioHM(r.last)+(r.lastNext?" next day":""),h:r.hrs,w,x:!w&&r.bdFlag?r.bdNotes.join("; ")||r.st:"",T:r.bdT||[],N:r.bdN||[],k:r.bdK||""})});
 return[...M.values()].filter(o=>o.days.some(x=>!x.w||x.s==="Came (not on duty)")).sort((a,b)=>a.n.localeCompare(b.n))}}
{const _m=brevMake;brevMake=function(spec,from){const r=_m(spec,from);r.v=2;r.duties=bdDuties().map(x=>({...x}));r.cfg=bdOpt();persist();return r}}
const brevDuties=r=>Array.isArray(r&&r.duties)&&r.duties.length?r.duties:bdDuties();
const brevOpt=r=>r&&r.cfg?{day:"05:00",grace:15,early:15,...r.cfg}:bdOpt();
/* what a day comes to with a chosen duty */
function bdResult(r,x,k){const W=brevDuties(r),d=bdFind(k,W),non=bdNon(k),e=bdEval(x.T||[],x.N||[],d||W[0],brevOpt(r),Infinity);
 const out={i:e.i||x.i||"",o:e.o||"",txt:"",cls:""};if(!k)return out;
 if(non){out.txt=non[0]==="ab"?"Absent":non[2]==="why"?`Not on duty: ${non[1].toLowerCase()}`:non[0]==="x"?"The office will decide (see the note)":`Excused: ${non[1].toLowerCase()}`;out.cls=non[0]==="ab"?"d-red":"";return out}
 if(e.st==="Absent"){out.txt="Absent: no punch that day";out.cls="d-red";return out}
 const bits=[e.st==="Late"?`Late by ${e.late} min`:"Present"].concat(e.notes.filter(n=>!/min after/.test(n)));out.txt=bits.join("; ");out.cls=e.flag?"d-amber":"d-green";return out}
const bdSel=(r,attr,k,ph)=>{const W=brevDuties(r);return`<select ${attr} style="width:100%;min-width:12em"><option value="">${esc(ph)}</option><optgroup label="Duty">${W.map(d=>`<option value="${esc(d.k)}" ${k===d.k?"selected":""}>${esc(d.n)} · ${esc(bdDutyTxt(d))}</option>`).join("")}</optgroup><optgroup label="No duty">${BD_NON.map(x=>`<option value="${x[0]}" ${k===x[0]?"selected":""}>${esc(x[1])}</option>`).join("")}</optgroup></select>`};
/* duties whose hours the punches fit */
const bdFits=(r,x)=>(x.T||[]).length?brevDuties(r).filter(d=>!bdEval(x.T,x.N,d,brevOpt(r),Infinity).flag).map(d=>d.n):[];
const brevChoice=(r,key)=>{const o=(r.ovr||{})[key],a=(r.ans||{})[key];return(o&&o.k!=null?o.k:a&&a.k)||""};

/* in the app: the department's answers, a result for each, accept */
{const _v=vBrev;vBrev=function(){const r=brevGet(route.id);if(!brevV2(r))return _v();UI.bioView="week";
 if(!isViewer()&&!r.applied&&(!r.duties||!r.cfg)){r.v=2;r.duties=r.duties||bdDuties().map(x=>({...x}));r.cfg=r.cfg||bdOpt();persist()}
 const can=!isViewer(),[st,pc]=brevState(r),open=can&&!r.applied,A=r.ans||{},O=r.ovr||{};let any=false;
 const body=(r.rows||[]).map(o=>{const D=o.days.filter(brevNeeds);if(!D.length)return"";
  return D.map((x,i)=>{const key=o.pid+"|"+x.d,a=A[key]||{},ov=O[key],k=brevChoice(r,key),res=bdResult(r,x,k),rec=bdRec(o.pid,x.d);if(k)any=true;
   return`<tr>${i?"":`<td rowspan="${D.length}"><a href="#pgt-${o.pid}">Dr. ${esc(o.n)}</a>${o.no?`<div class="subt">No. ${esc(o.no)}</div>`:""}</td>`}
   <td style="white-space:nowrap">${brevDayTxt(x.d)}</td><td>${res.i||"—"}</td><td>${res.o||"—"}</td>
   <td><span class="pill ${BIO_PILL[x.s]||"p-done"}">${esc(x.s)}</span>${x.x&&x.x!==x.s?`<div class="subt">${esc(x.x)}</div>`:""}</td>
   <td>${open?bdSel(r,`data-bdo="${esc(key)}" aria-label="Duty"`,k,r.ansAt?"No answer":"Choose…"):k?`<b>${esc(bdName(k,brevDuties(r)))}</b>`:`<span class="subt">${r.ansAt?"no answer":"—"}</span>`}
    ${ov&&a.k&&ov.k!==a.k?`<div class="subt">Department said: ${esc(bdName(a.k,brevDuties(r)))}; changed by ${esc(ov.by||"the office")}</div>`:ov&&!a.k&&ov.k?`<div class="subt">Chosen by ${esc(ov.by||"the office")}</div>`:""}${a.n?`<div class="subt">“${esc(a.n)}”</div>`:""}${rec&&r.applied?`<div class="subt">recorded</div>`:""}</td>
   <td>${res.txt?`<b class="${res.cls}">${esc(res.txt)}</b>`:"—"}</td>
   ${open?`<td>${k?`<input type="checkbox" class="brev-ok" data-k="${esc(key)}" checked aria-label="Accept">`:""}</td>`:""}</tr>`}).join("")}).join("");
 const fine=(r.rows||[]).filter(o=>!o.days.some(brevNeeds)).map(o=>"Dr. "+o.n),inR=new Set((r.rows||[]).map(o=>o.pid)),noNo=surPop().filter(p=>p.spec===r.spec&&!inR.has(p.id)&&!(p.bioNo!=null&&String(p.bioNo).trim())).map(p=>"Dr. "+p.name);
 return`<p style="margin:0 0 6px"><a href="#bio">← PGT attendance</a></p>
 <div class="head"><div><h2>${esc(r.spec)}: week of ${brevWeekTxt(r.from,r.to)} <span class="pill ${pc}">${st}</span></h2><p>${r.focal&&r.focal.name?`Focal person: ${esc(r.focal.name)}. `:""}${r.ansAt?`Answered by ${esc(r.ansBy||"")} on ${sfAtTxt(r.ansAt)}.`:r.sentAt?`Link sent ${fdt(r.sentAt)}; no answer yet.`:"Link not sent yet."}</p></div>
 <div class="actions">${open?`<button class="btn" data-act="brev-send" data-id="${r.id}">Send on WhatsApp</button><button class="btn" data-act="brev-copy" data-id="${r.id}">Copy link</button>${!r.ansAt?`<button class="btn" data-act="brev-refresh" data-id="${r.id}">Refresh from the machine</button>`:""}`:""}<a class="btn" href="#brevpre-${r.id}">What the department sees</a>${open&&any?`<button class="btn primary" data-act="brev-apply" data-id="${r.id}">Accept the ticked duties</button>`:""}${can&&(r.applied||r.closed)?`<button class="btn" data-act="brev-reopen" data-id="${r.id}">Open again for the department</button>`:""}</div></div>
 ${r.applied?`<div class="flag ok">Accepted on ${fdt(r.applied.at)} by ${esc(r.applied.by)}: duty recorded for ${r.applied.n} day${r.applied.n===1?"":"s"}${r.applied.abs?`, ${r.applied.abs} absence${r.applied.abs===1?"":"s"}`:""}${r.applied.late?`, ${r.applied.late} late or short`:""}. The attendance pages now check these days against these duties.</div>`:""}
 ${A.note?`<div class="flag info"><b>Note from the department:</b> ${esc(A.note)}</div>`:""}
 <p class="subt" style="margin:0 0 8px">Days that do not fit ${esc(bdName(brevDuties(r)[0].k,brevDuties(r)))}. The result is worked out from the punches and the duty chosen.${open?" You can change a duty before accepting.":""}</p>
 <div class="panel flush"><div class="tblwrap"><table id="brev-tbl"><thead><tr><th>PGT</th><th>Day</th><th>In</th><th>Out</th><th>Machine</th><th>What duty did the PGT do?</th><th>Result</th>${open?"<th>Accept</th>":""}</tr></thead><tbody>
 ${body||`<tr><td colspan="8" class="subt">Nothing to review: every day fits the usual duty.</td></tr>`}</tbody></table></div></div>
 ${fine.length?`<p class="subt">Every day fine: ${esc(fine.join(", "))}.</p>`:""}${noNo.length?`<p class="subt" id="brev-nono">Not on the fingerprint machine yet (no machine number), so not in this review: ${esc(noNo.join(", "))}.</p>`:""}`}}
document.addEventListener("change",e=>{const t=e.target.closest("[data-bdo]");if(!t||!DB||isViewer())return;const r=brevGet(route.id);if(!r)return;
 r.ovr=r.ovr||{};const a=(r.ans||{})[t.dataset.bdo];if(a&&a.k===t.value)delete r.ovr[t.dataset.bdo];else r.ovr[t.dataset.bdo]={k:t.value,by:ME,at:new Date().toISOString()};persist();render()});
{const _a=brevApply;brevApply=function(r){if(!brevV2(r))return _a(r);const keep=new Set([...document.querySelectorAll(".brev-ok")].filter(c=>c.checked).map(c=>c.dataset.k));let n=0,abs=0,late=0;
 (r.rows||[]).forEach(o=>o.days.filter(brevNeeds).forEach(x=>{const key=o.pid+"|"+x.d,k=brevChoice(r,key);if(!k||!keep.has(key))return;const a=(r.ans||{})[key]||{},ov=(r.ovr||{})[key];
  bdSet(o.pid,x.d,k,a.n||"",{rev:r.id,src:ov&&ov.k!==a.k?ov.by||ME:r.ansBy||"the department"});n++;if(k==="ab")abs++;else{const res=bdResult(r,x,k);if(/Absent/.test(res.txt))abs++;else if(res.cls==="d-amber")late++}}));
 r.applied={at:new Date().toISOString(),by:ME,n,abs,late};r.closed=true;brevLog(r,`Duties accepted for ${n} days (${abs} absent, ${late} late or short)`);persist();return n}}

/* the focal person's page */
{const _p=brevPubRender;brevPubRender=function(){const R=BRPUB.r;if(!R||BRPUB.done||R.closed||!brevV2(R))return _p();
 const head=formHead(null,"Weekly attendance review",`${esc(R.spec)} · ${brevWeekTxt(R.from,R.to)}`),A=R.ans||{},W=brevDuties(R),need=(R.rows||[]).reduce((k,o)=>k+o.days.filter(brevNeeds).length,0);
 const cards=(R.rows||[]).map(o=>{const D=o.days.filter(brevNeeds);if(!D.length)return"";
  const line=o.days.map(x=>`<span class="code" style="white-space:nowrap">${brevDayTxt(x.d).split(" ")[0]} ${x.w&&x.s!=="Came (not on duty)"?esc(x.w):x.i?x.i+(x.o?"–"+x.o:""):esc(x.s)}</span>`).join(" · ");
  return`<fieldset class="pfsec brev-pgt" style="min-width:0;display:grid;gap:8px"><legend>Dr. ${esc(o.n)}</legend><p class="subt" style="margin:0;line-height:1.6">${line}</p>
   ${D.length>1?`<label class="f">Same duty for all ${D.length} days <span class="h">fills the days not chosen yet</span>${bdSel(R,`data-bdall="${esc(o.pid)}"`,"","Choose…")}</label>`:""}
   <div class="tblwrap"><table class="bd-tbl"><thead><tr><th>Day</th><th>In</th><th>Out</th><th>What duty did the PGT do?</th></tr></thead><tbody>
   ${D.map(x=>{const key=o.pid+"|"+x.d,a=A[key]||{},k=a.k||x.k||"",res=bdResult(R,x,k),fit=bdFits(R,x);
    return`<tr data-bdrow="${esc(key)}"><td style="white-space:nowrap"><b>${brevDayTxt(x.d)}</b><div class="subt ${x.s==="Absent"?"d-red":""}">${esc(x.s==="Present"?x.x||x.s:x.s+(x.x&&x.x!==x.s?": "+x.x:""))}</div></td><td class="bd-i">${res.i||"—"}</td><td class="bd-o">${res.o||"—"}</td>
     <td style="min-width:13em">${bdSel(R,`name="k|${esc(key)}" aria-label="Duty"`,k,"Choose…")}<div class="bd-res" style="margin-top:4px">${res.txt?`<b class="${res.cls}">${esc(res.txt)}</b>`:""}</div>
     ${fit.length?`<div class="subt">The punches fit: ${esc(fit.join(", "))}</div>`:""}<input name="n|${esc(key)}" value="${esc(a.n||"")}" placeholder="Note (optional), e.g. swapped with Dr. …" aria-label="Note" style="width:100%;margin-top:4px"></td></tr>`}).join("")}</tbody></table></div></fieldset>`}).join("");
 brevShell(`<form class="panel fbform" id="brevform" novalidate>${head}
  <div class="flag info" style="display:grid;gap:4px"><span>Below are the days on which the fingerprint machine does not match the usual duty (${esc(W[0].n)}, ${esc(bdDutyTxt(W[0]))}). For each day, choose the duty the PGT actually did. The result shows at once from the in and out times. Choose <b>Absent</b> only if the PGT really was not on duty.</span>
   <span>Duty hours: ${W.map(d=>`${esc(d.n)} ${esc(bdDutyTxt(d))}`).join(" · ")}.</span><span>${need} day${need===1?"":"s"} to review.</span></div>
  ${R.ansAt?`<p class="subt" style="margin:0">Sent by ${esc(R.ansBy||"")} on ${sfAtTxt(R.ansAt)}. You can change it and send it again.</p>`:""}
  ${cards||`<p>Every day fits the usual duty this week. Nothing to review.</p>`}
  <label class="f">Anything else <span class="h">optional</span><textarea name="note" rows="2">${esc(A.note||"")}</textarea></label>
  <label class="f"><span class="req">Your name</span><input name="by" value="${esc(R.ansBy||"")}" placeholder="Dr. …"></label>
  <div class="err" id="breverr" role="alert">${esc(BRPUB.msg||"")}</div><button class="btn primary" type="button" data-act="bd-go" style="justify-self:start;font-size:17px;padding:11px 22px">Send to the DME&T office</button></form>`)}}
function bdRowUpdate(sel){const tr=sel.closest("[data-bdrow]"),R=BRPUB.r;if(!tr||!R)return;const[pid,d]=tr.dataset.bdrow.split("|"),o=(R.rows||[]).find(y=>y.pid===pid),x=o&&o.days.find(y=>y.d===d);if(!x)return;
 const res=bdResult(R,x,sel.value);tr.querySelector(".bd-i").textContent=res.i||"—";tr.querySelector(".bd-o").textContent=res.o||"—";tr.querySelector(".bd-res").innerHTML=res.txt?`<b class="${res.cls}">${esc(res.txt)}</b>`:""}
document.addEventListener("change",e=>{const t=e.target;if(!t.closest||!t.closest("#brevform"))return;
 if(t.name&&t.name.startsWith("k|"))return bdRowUpdate(t);
 if(t.dataset&&t.dataset.bdall!=null){if(!t.value)return;const fs=t.closest(".brev-pgt");fs.querySelectorAll('select[name^="k|"]').forEach(s=>{if(!s.value){s.value=t.value;bdRowUpdate(s)}});t.value=""}});
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act="bd-go"]');if(!b)return;e.preventDefault();const fm=document.getElementById("brevform");if(!fm)return;
 const er=t=>{BRPUB.msg=t;document.getElementById("breverr").textContent=t},R=BRPUB.r,ans={};let miss="";
 fm.querySelectorAll('select[name^="k|"]').forEach(s=>{const key=s.name.slice(2);if(s.value)ans[key]={k:s.value};else if(!miss)miss=key});
 fm.querySelectorAll('input[name^="n|"]').forEach(el=>{const key=el.name.slice(2),v=el.value.trim();if(v&&ans[key])ans[key].n=v});
 const note=(fm.note.value||"").trim();if(note)ans.note=note;
 if(miss){const o=(R.rows||[]).find(x=>x.pid===miss.split("|")[0]);return er(`Choose the duty for every day listed${o?` (first: Dr. ${o.n}, ${brevDayTxt(miss.split("|")[1])})`:""}.`)}
 const by=(fm.by.value||"").trim();if(by.length<3)return er("Write your name.");
 b.disabled=true;b.textContent="Sending…";let x=null;try{x=await brevApi("dme_brev_submit",{p_id:BRPUB.id,p_key:BRPUB.key,p_by:by,p_ans:ans})}catch(z){}
 b.disabled=false;b.textContent="Send to the DME&T office";
 if(x&&x.ok){BRPUB.done=true;BRPUB.msg="";window.scrollTo(0,0);return brevPubRender()}
 if(x&&x.error==="closed"){BRPUB.r={...R,closed:true};return brevPubRender()}
 er(!x?"Could not send. Check the internet and press Send again; your answers are still here.":"Could not send ("+x.error+"). Please call the DME&T office.")});
