/* =====================================================================
   P99 · DUTY FROM PUNCHES (CARDIOLOGY), HOURS IN HOSPITAL, REPORT,
         AND THE REORGANISED PGT ATTENDANCE PAGE (no SQL needed; 23 is optional)
   - Departments with many stations and duty exchanges (Cardiology for now):
     each day's duty is worked out from the PGT's own punches instead of a
     roster. Every duty starts with the morning station:
       A 08:00 in · B 14:00 · C 21:00 · X 08:00 next morning
       Morning station        A → B
       Morning + evening ER   A → C
       Night ER               A → B, then C → X (left between duties)
       Night ER or 24-hour    A → X (stayed; the focal person says which)
     Each punch goes to the nearest of these points (within cd.w minutes,
     default 120); a punch further from all of them makes the day Unclear.
     The next morning's punch near 08:00 ends an overnight duty only if the
     PGT does not punch again that day (otherwise it was a normal arrival);
     where the PGT uses the machine's check-in / check-out keys, the key
     decides that punch. After a night ER or 24-hour duty the next day is
     post-call off. Days: Clear (nothing to do), Probable (one punch missing:
     the likely duty is used), Unclear (two or more missing, a punch far from
     the times, or night ER / 24-hour): these go to the weekly review.
     Missed punches are counted (r.miss), never counted as absent.
     Settings: DB.settings.bio.auto {spec:{on,a,b,c,w}} (Cardiology on by default);
     a duty recorded for the day (DB.bioduty) always wins.
   - Weekly off days and holidays stay off: punches are shown, nothing counted.
   - Page: department chips, view tabs (Day · Week · Month · Hours in hospital ·
     Report · Weekly review · Duty hours), one row of controls, actions in one
     place. Hours in hospital (UI.bioView="hours"): each PGT's hours per week
     and per month. Report (the Date range view): a summary by department
     (on time, late, absent, PGTs absent or late at least once), print, Excel.
   ===================================================================== */
const CD_DEF={a:"08:00",b:"14:00",c:"21:00",w:120};
const cdAll=()=>{const b=DB.settings.bio=DB.settings.bio||{};if(!b.auto||typeof b.auto!=="object")b.auto={};return b.auto};
const cdDefOn=spec=>/^(general |adult |clinical )?cardiology$/i.test(String(spec||"").trim());
function cdCfg(spec){const x=((DB.settings&&DB.settings.bio&&DB.settings.bio.auto)||{})[spec]||{};
 const o={...CD_DEF,...x,on:x.on!=null?!!x.on:cdDefOn(spec)};o.w=Math.max(30,Math.min(240,+o.w||120));["a","b","c"].forEach(k=>{if(!/^\d{1,2}:\d{2}$/.test(o[k]||""))o[k]=CD_DEF[k]});return o}
const cdOn=spec=>!!spec&&cdCfg(spec).on;
const cdSpecs=()=>[...new Set([...specNames(1),...(DB.pgts||[]).map(p=>p.spec).filter(Boolean)])].filter(cdOn);
const cdMin=t=>Math.round(Date.parse(String(t).replace(" ","T"))/60000);
const cdBase=D=>Math.round(Date.parse(D+"T00:00:00")/60000);
const cdHM=m=>{const d=new Date(m*60000);return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")};
const cdTs=m=>{const d=new Date(m*60000),p=n=>String(n).padStart(2,"0");return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`};

/* punches per machine number, with the key pressed (v: 0 check-in, 1 check-out) when known */
let CDC={rows:null,stamp:"",ix:null,memo:new Map()};
function cdStamp(){return JSON.stringify((DB.settings.bio||{}).auto||{})+"|"+(DB.bioduty||[]).length+"|"+bioCfg().day+"|"+bdDup()}
function cdIx(){const st=cdStamp();if(CDC.rows===BIO.rows&&CDC.stamp===st&&CDC.ix)return CDC.ix;const m=new Map();
 (BIO.rows||[]).forEach(r=>{const k=String(r.u).trim();if(!m.has(k))m.set(k,[]);const v=r.v!=null&&r.v!==""?+r.v:null;m.get(k).push({t:r.t,m:cdMin(r.t),v:isNaN(v)?null:v})});
 m.forEach(L=>{L.sort((a,b)=>a.m-b.m);const s=new Set(L.map(x=>x.v));L.keys=s.has(0)&&s.has(1)});
 CDC={rows:BIO.rows,stamp:st,ix:m,memo:new Map()};return m}
const cdPts=k=>cdIx().get(String(k).trim())||[];

/* the punch near 08:00 the next morning that ends day D's overnight duty, or null */
function cdNightOut(k,D,cfg,depth){const key=`n|${k}|${D}|${depth}`;if(CDC.memo.has(key))return CDC.memo.get(key);
 const L=cdPts(k),b0=cdBase(D),A=b0+bioMin(cfg.a),C=b0+bioMin(cfg.c),X=b0+1440+bioMin(cfg.a),w=cfg.w;
 const claimed=depth>0?cdNightOut(k,bioAdd(D,-1),cfg,depth-1):null;
 const started=L.some(p=>p!==claimed&&p.m>=A-w&&p.m<X-w);
 let out=null;
 if(started){const xp=L.find(p=>Math.abs(p.m-X)<=w);
  if(xp){const later=L.some(p=>p.m>xp.m+180&&p.m<X+1440-w);
   if(!later&&!(L.keys&&xp.v===0))out=xp;
   if(L.keys&&xp.v===1&&!later)out=xp}}
 CDC.memo.set(key,out);return out}

const CD_NAMES=c=>({M:`Morning station ${c.a}–${c.b}`,E:`Morning station and evening ER ${c.a}–${c.c}`,N:`Night ER (morning station, then ${c.c}–${c.a} next day)`,O:`Night ER or 24-hour (${c.a}–${c.a} next day)`});
const CD_SHORT={M:"Morning station",E:"Morning + evening ER",N:"Night ER",O:"Night ER or 24-hour"};
const CD_NEED={M:["A","B"],E:["A","C"],N:["A","B","C","X"],O:["A","X"]};
const CD_LEVEL={clear:"Clear",probable:"Probable",unclear:"Unclear"};
/* duty keys of the Duty hours list that match each pattern (for the weekly review) */
function cdKey(c){const W=bdDuties(),has=k=>W.some(d=>d.k===k);return c==="M"&&has("m")?"m":c==="E"&&has("e")?"e":c==="N"&&has("n")?"n":""}
/* a duty recorded for the day (department or office) → its pattern */
function cdFromDuty(d,cfg){if(!d)return null;if(bdOver(d))return/24/.test(d.n)?"W":"N";const t=bioMin(d.t);return Math.abs(t-bioMin(cfg.b))<=Math.abs(t-bioMin(cfg.c))?"M":"E"}

/* day D for machine number k: the duty from the punches */
function cdClass(k,D,cfg,forced,now){const key=`c|${k}|${D}|${forced||""}|${now==null?"":Math.floor(now/15)}`;if(CDC.memo.has(key))return CDC.memo.get(key);
 const L=cdPts(k),b0=cdBase(D),T={A:b0+bioMin(cfg.a),B:b0+bioMin(cfg.b),C:b0+bioMin(cfg.c),X:b0+1440+bioMin(cfg.a)},w=cfg.w;
 const claimed=cdNightOut(k,bioAdd(D,-1),cfg,2),xo=cdNightOut(k,D,cfg,2);
 const lo=Math.min(T.A-w,b0+bioMin(bioCfg().day||"05:00")),hi=T.X-w;
 const S=L.filter(p=>p!==claimed&&p.m>=lo&&p.m<hi);
 const at={A:[],B:[],C:[],X:xo?[xo]:[]},stray=[];
 S.forEach(p=>{let best=null,bd=Infinity;["A","B","C"].forEach(a=>{const d=Math.abs(p.m-T[a]);if(d<bd){bd=d;best=a}});if(bd<=w)at[best].push(p);else stray.push(p)});
 const all=[...S,...(xo?[xo]:[])].sort((a,b)=>a.m-b.m);
 const res={k:null,name:"",level:"clear",miss:[],missTxt:[],stray:stray.length,first:null,last:null,lastNext:false,late:0,lateC:0,early:[],mins:null,part:false,T};
 if(!all.length){CDC.memo.set(key,res);return res}
 const has=a=>at[a].length>0,P=new Set(["A","B","C","X"].filter(has));
 let k2=null;
 if(forced==="W"||forced==="N"){k2=forced==="N"&&(has("B")||has("C"))?"N":"O"}else if(forced==="M"||forced==="E")k2=forced;
 else if(stray.length){const lp=all[all.length-1],cand=[["M",T.B],["E",T.C],["X",T.X]].map(([c,m])=>[c,Math.abs(lp.m-m)]).sort((a,b)=>a[1]-b[1])[0][0];
  k2=cand==="X"?(has("B")||has("C")?"N":"O"):cand}
 else{let best=null,bs=Infinity;["M","E","N","O"].forEach(c=>{const need=CD_NEED[c],miss=need.filter(a=>!P.has(a)).length,extra=[...P].filter(a=>!need.includes(a)).length,s=miss+1.5*extra;if(s<bs-1e-9){bs=s;best=c}});k2=best}
 res.k=k2;const names=CD_NAMES(cfg);res.name=forced==="W"?"24-hour duty":forced==="N"&&k2==="O"?"Night ER (stayed in hospital)":names[k2];
 /* in and out */
 const first=all[0],inA=has("A")?at.A[0]:null,outEnd=k2==="M"?(has("B")?at.B[at.B.length-1]:null):k2==="E"?(has("C")?at.C[at.C.length-1]:null):xo;
 res.first=first;res.last=outEnd||(all.length>1?all[all.length-1]:null);res.lastNext=!!(outEnd&&outEnd===xo);
 const nowM=now==null?Infinity:now,past=a=>nowM>=T[a]+w;
 /* missed punches (only once the time has passed) */
 let need=CD_NEED[k2].slice();if(k2==="N"&&!has("B")&&!has("C")){need=["A","X"]}
 if(k2==="N"&&!has("A")&&!has("B")&&has("C")){need=["C","X"];res.mornMiss=true}
 const lbl={A:"no in punch",B:`no ${cfg.b} punch`,C:`no ${cfg.c} punch`,X:"no out punch"};
 if(k2==="M")lbl.B="no out punch";if(k2==="E")lbl.C="no out punch";
 const onlyOut=first===outEnd||(!outEnd&&all.length===1&&stray.length===0&&!has("A"));
 need.forEach(a=>{if(has(a)||!past(a))return;if(a==="A"&&!onlyOut)return;if(stray.length&&a!=="A"&&outEnd==null&&res.last&&res.last!==first)return;res.miss.push(a);res.missTxt.push(lbl[a])});
 /* late: the first punch against the duty's start; night ER: also back for the night */
 res.late=Math.max(0,first.m-T.A);if(k2==="N"&&has("C")&&(has("A")||has("B")))res.lateC=Math.max(0,at.C[0].m-T.C);
 /* left early */
 const ends={M:T.B,E:T.C,N:T.X,O:T.X},endTxt={M:cfg.b,E:cfg.c,N:cfg.a+" next day",O:cfg.a+" next day"},early=bdOpt().early;
 if(outEnd&&outEnd.m<ends[k2]-early)res.early.push(`left at ${cdHM(outEnd.m)}, duty till ${endTxt[k2]}`);
 else if(!outEnd&&stray.length&&res.last&&res.last!==first&&res.last.m<ends[k2]-early)res.early.push(`left at ${cdHM(res.last.m)}, duty till ${endTxt[k2]}`);
 if(k2==="N"&&has("B")){const b=at.B[at.B.length-1];if(b.m<T.B-early)res.early.push(`left the morning station at ${cdHM(b.m)}`)}
 /* minutes in hospital: complete stays only */
 const stay=(a,b)=>a&&b&&b.m>a.m?b.m-a.m:null;let mins=0,part=false;
 if(k2==="N"&&(has("B")||has("C"))){const s1=stay(inA||first,has("B")?at.B[at.B.length-1]:null),s2=stay(has("C")?at.C[0]:null,xo);if(s1!=null)mins+=s1;else part=true;if(s2!=null)mins+=s2;else part=true}
 else{const s=stay(first,outEnd||(stray.length&&res.last!==first?res.last:null));if(s!=null)mins=s;else part=true}
 res.mins=mins||null;res.part=part;
 res.level=forced?"clear":stray.length||res.miss.length>=2||(k2==="O")?"unclear":res.miss.length===1?"probable":"clear";
 if(forced&&res.miss.length===1)res.level="probable";
 CDC.memo.set(key,res);return res}

/* the day's row on the attendance pages */
function cdFix(r,D){if(!r||!r.p||!r.no||!cdOn(r.p.spec))return;const cfg=cdCfg(r.p.spec),rec=bdRec(r.p.id,D);
 if(rec&&bdNon(rec.k))return;
 const today=iso(TODAY),nowAbs=D<=today?Math.round(Date.now()/60000):null,duty=rec?bdFind(rec.k):null,forced=duty?cdFromDuty(duty,cfg):null;
 const c=cdClass(r.no,D,cfg,forced,D>=bioAdd(today,-1)?nowAbs:null),why0=bioWhy(r.p,D);
 r.cd=c;r.miss=0;r.first=c.first?c.first.t:"";r.last=c.last&&c.last!==c.first?c.last.t:"";r.lastNext=!!c.lastNext;r.hrs=c.mins!=null?Math.round(c.mins/6)/10:null;
 r.bdFlag=false;r.bdNotes=[];if(!rec)r.bdK="";
 const dutyTxt=c.k?`Duty from punches: ${c.name}`:"";
 if(why0){r.why=why0;r.ex=r.ex&&!r.ex.bd?r.ex:null;r.st=c.k?"Came (not on duty)":"Not on duty";r.notes=c.k?[dutyTxt]:[];return}
 if(!c.k){const pf=bdRec(r.p.id,bioAdd(D,-1)),pd=pf?bdFind(pf.k):null,pv=cdClass(r.no,bioAdd(D,-1),cfg,pd?cdFromDuty(pd,cfg):null,null);
  if(pv.k==="N"||pv.k==="O"||(pd&&bdOver(pd)&&pd.pc)){r.why="Post-call day off";r.st="Not on duty";r.notes=[];r.ex=null;return}}
 r.why=null;
 if(r.ex&&!r.ex.bd){r.st="Excused";r.notes=dutyTxt?[dutyTxt]:[];return}
 r.ex=null;
 const grace=typeof bdGrace==="function"?bdGrace(r.p.spec):bdOpt().grace,nowM=nowAbs==null?Infinity:nowAbs;
 if(!c.k){r.st=D===today&&nowM<c.T.A+grace?"Not in yet":"Absent";r.notes=[];r.bdFlag=r.st==="Absent";r.bdNotes=r.bdFlag?["no punch"]:[];return}
 const notes=[];let st="Present";
 if(c.late>grace){st="Late";notes.push(`${c.late} min after ${cfg.a}`)}
 if(c.mornMiss)notes.push("morning station missed");
 if(c.lateC>grace){st="Late";notes.push(`back at ${cdHM(c.T.C+c.lateC)} for the night, ${c.lateC} min after ${cfg.c}`)}
 notes.push(...c.early,...c.missTxt);
 r.st=st;r.miss=c.miss.length;
 r.notes=[`${dutyTxt}${c.level!=="clear"?` · ${c.k==="O"&&!c.miss.length&&!c.stray?"the department to confirm which":CD_LEVEL[c.level].toLowerCase()}`:""}${rec?" (recorded)":""}`,...notes];
 r.bdFlag=c.level!=="clear"||st==="Late"||c.early.length>0||c.miss.length>0;
 r.bdNotes=[...(c.level==="unclear"?[c.k==="O"?"night ER or 24-hour?":"unclear: please check the duty"]:[]),...notes];
 if(!rec)r.bdK=c.level==="clear"||c.level==="probable"?cdKey(c.k):""}
{const _b=bioDay;bioDay=function(D){const R=_b(D);R.rows.forEach(r=>{try{cdFix(r,D)}catch(e){console.error(e)}});return R}}
/* one drawing of a page asks for the same day many times (report, hours, month): keep each day for that drawing only */
const BDAY={m:new Map(),on:0,rows:null};
{const _b=bioDay;bioDay=function(D){if(!BDAY.on)return _b(D);if(BDAY.rows!==BIO.rows){BDAY.m=new Map();BDAY.rows=BIO.rows}
 if(BDAY.m.has(D))return BDAY.m.get(D);const R=_b(D);BDAY.m.set(D,R);return R}}
{const _r=render;render=function(){BDAY.m=new Map();BDAY.on++;try{return _r.apply(this,arguments)}finally{BDAY.on--;BDAY.m=new Map()}}}
/* the weekly review's own check: an overnight duty with a gap (in, out, back in) ends with the next morning's punch */
{const _e=bdEval;bdEval=function(T,N,d,o,now){if(d&&bdOver(d)&&(T||[]).length>=3&&(N||[]).length){const ds=bioMin((o&&o.day)||"05:00"),k=x=>{const m=bioMin(x);return m<ds?m+1440:m};
  const f=T.slice().sort((a,b)=>k(a)-k(b))[0];return _e([f],N,d,o,now)}return _e.apply(this,arguments)}}

/* ---------- Duty hours tab: "Duty from punches" for each department ---------- */
function cdSetHtml(){const can=!isViewer(),dis=can?"":"disabled",S=(typeof brevSpecs==="function"?brevSpecs():specNames(1));const L=[...new Set([...S,...cdSpecs()])];
 return`<div class="panel" style="display:grid;gap:10px" id="cd-set"><h3 style="margin:0">Duty from punches</h3>
 <p class="subt" style="margin:0">For departments with many stations and duty exchanges. The app does not need a roster: it works out each day's duty from the PGT's own punches. Every duty starts at the morning time. Each punch counts for the nearest time below if it is within the window; further away, the day is marked unclear for the department to check.</p>
 <div class="tblwrap"><table><thead><tr><th>Department</th><th>Duty from punches</th><th>Morning</th><th>Morning station ends</th><th>Evening ER ends / night starts</th><th>Window (minutes)</th></tr></thead><tbody>
 ${L.map(s=>{const c=cdCfg(s),e=encodeURIComponent(s);return`<tr data-cdrow="${esc(s)}"><td>${esc(s)}</td><td><label class="check2"><input type="checkbox" data-cd="${e}|on" ${c.on?"checked":""} ${dis}> ${c.on?"On":"Off"}</label></td>
  <td><input type="time" data-cd="${e}|a" value="${esc(c.a)}" ${dis||(c.on?"":"disabled")} aria-label="Morning"></td><td><input type="time" data-cd="${e}|b" value="${esc(c.b)}" ${dis||(c.on?"":"disabled")} aria-label="Morning station ends"></td>
  <td><input type="time" data-cd="${e}|c" value="${esc(c.c)}" ${dis||(c.on?"":"disabled")} aria-label="Evening ER ends"></td><td><input type="number" min="30" max="240" step="15" data-cd="${e}|w" value="${esc(c.w)}" ${dis||(c.on?"":"disabled")} style="width:6em" aria-label="Window"></td></tr>`}).join("")}</tbody></table></div>
 <ul class="subt" style="margin:0;padding-left:18px;display:grid;gap:2px"><li><b>Morning station</b>: in at the morning time, out when the morning station ends.</li><li><b>Morning station and evening ER</b>: in in the morning, out when the evening ER ends.</li><li><b>Night ER</b>: morning station, out, back in for the night, out the next morning. Post-call day off follows.</li><li><b>Night ER or 24-hour</b>: in in the morning and out the next morning. The department's focal person says which on the weekly review. Post-call day off follows.</li><li>The next morning's punch ends the night only if the PGT does not punch again that day. Where a PGT uses the machine's check-in and check-out keys, the key decides.</li><li>One punch missing: the likely duty is used and the missed punch is counted. Two or more, or a punch far from these times: unclear, sent to the weekly review. A duty recorded by the department or the office always wins.</li></ul></div>`}
{const _d=bioDutyHtml;bioDutyHtml=function(){return cdSetHtml()+_d()}}
document.addEventListener("change",e=>{const t=e.target;if(!t||!t.dataset||t.dataset.cd==null||!DB||isViewer())return;const[s0,f]=t.dataset.cd.split("|"),s=decodeURIComponent(s0),A=cdAll(),cur=cdCfg(s);
 const x=A[s]={on:cur.on,a:cur.a,b:cur.b,c:cur.c,w:cur.w,...(A[s]||{})};
 if(f==="on")x.on=t.checked;else if(f==="w")x.w=Math.max(30,Math.min(240,+t.value||120));else if(/^\d{1,2}:\d{2}$/.test(t.value))x[f]=t.value;else return render();
 log(`Attendance: ${s}, duty from punches ${f==="on"?(x.on?"on":"off"):"times changed"}`,"bio");persist();render()});

/* ---------- missed punches in the counts ---------- */
{const _m=bioMonthRows;bioMonthRows=function(m){const from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0)),to=last<iso(TODAY)?last:iso(TODAY),M=new Map();
 for(let D=from;D<=to;D=bioAdd(D,1))bioDay(D).rows.forEach(r=>{if(!r.why&&r.miss)M.set(r.p.id,(M.get(r.p.id)||0)+r.miss)});
 return _m(m).map(o=>({...o,miss:M.get(o.p.id)||0}))}}

/* ---------- hours in hospital ---------- */
const dayMins=r=>r.cd?(r.cd.mins||0):r.hrs!=null?Math.round(r.hrs*60):0;
function hrsWeeks(m){const from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0)),W=[];let a=from;
 while(a<=last){let b=a;while(b<last&&P(b).getDay()!==0)b=bioAdd(b,1);W.push([a,b]);a=bioAdd(b,1)}return W}
function hrsRows(m){const from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0)),to=last<iso(TODAY)?last:iso(TODAY),W=hrsWeeks(m),out=new Map();
 for(let D=from;D<=to;D=bioAdd(D,1)){const wi=W.findIndex(([a,b])=>D>=a&&D<=b);bioDay(D).rows.forEach(r=>{if(!r.no)return;if(!out.has(r.p.id))out.set(r.p.id,{p:r.p,no:r.no,w:W.map(()=>0),tot:0,days:0,miss:0,part:0});const o=out.get(r.p.id),mm=dayMins(r);
  if(mm>0){o.w[wi]+=mm;o.tot+=mm;o.days++}if(!r.why&&r.miss)o.miss+=r.miss;if(r.first&&(!r.last||(r.cd&&r.cd.part)))o.part++})}
 const nd=Math.max(1,(P(to)-P(from))/864e5+1);return[...out.values()].map(o=>({...o,avg:Math.round(o.tot/60/(nd/7)*10)/10}))}
const hH=m=>m?String(Math.round(m/6)/10):"—";
UI.hrsF=UI.hrsF||"all";
const HRS_F=[["all","All"],["u48","Under 48 h a week"],["o72","Over 72 h a week"],["part","With a missed punch"]];
const hrsOk=o=>{const f=UI.hrsF;return f==="u48"?o.avg<48:f==="o72"?o.avg>72:f==="part"?o.part>0:true};
function bioHoursHtml(){const m=UI.bioM,from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0));
 if(from>iso(TODAY))return`<div class="panel empty">This month has not started yet.</div>`;
 if(!bioHave(from,last))return`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const W=hrsWeeks(m),all=hrsRows(m).filter(o=>bioMatch(o.p)),R=all.filter(hrsOk).sort((a,b)=>specIdx(a.p.spec)-specIdx(b.p.spec)||a.p.name.localeCompare(b.p.name));
 const wl=([a,b])=>a===b?P(a).getDate()+"":`${P(a).getDate()}–${P(b).getDate()}`,mn=P(from).toLocaleDateString("en-GB",{month:"short"});
 const cnt=k=>{const s=UI.hrsF;UI.hrsF=k;const n=all.filter(hrsOk).length;UI.hrsF=s;return n};
 return`<div class="panel" style="display:grid;gap:10px" id="bio-hrs"><h3 style="margin:0">Hours in hospital · ${P(from).toLocaleDateString("en-GB",{month:"long",year:"numeric"})}${last>iso(TODAY)?" (so far)":""}</h3>
 <p class="subt" style="margin:0">Time between each PGT's in and out punches, the night duty counted to the day it started. Weeks run Monday to Sunday. A stay with a missing punch is not counted; those PGTs are marked *.</p>
 <div class="chips">${HRS_F.map(([k,l])=>`<button class="chip" data-hrsf="${k}" aria-pressed="${UI.hrsF===k}">${l}${k==="all"?"":`<span class="c">${cnt(k)}</span>`}</button>`).join("")}</div>
 <div class="tblwrap"><table id="hrs-tbl"><thead><tr><th>No.</th><th>PGT</th>${W.map(w=>`<th class="num">${wl(w)} ${mn}</th>`).join("")}<th class="num">Month</th><th class="num">Average a week</th><th class="num">Days in</th></tr></thead><tbody>
 ${R.map(o=>`<tr data-hrspid="${o.p.id}"><td class="code">${esc(o.no||"—")}</td><td><a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a>${o.part?' <span class="subt" title="A stay with a missing punch is not counted">*</span>':""}<div class="subt">${esc(o.p.spec)}</div></td>${o.w.map(x=>`<td class="num">${hH(x)}</td>`).join("")}<td class="num"><b>${hH(o.tot)}</b></td><td class="num">${o.tot?`<b class="${o.avg<48?"d-amber":""}">${o.avg}</b>`:"—"}</td><td class="num">${o.days}</td></tr>`).join("")||`<tr><td colspan="${W.length+5}" class="subt">Nobody here.</td></tr>`}</tbody></table></div></div>`}
document.addEventListener("click",e=>{const t=e.target.closest("[data-hrsf]");if(!t||!DB)return;UI.hrsF=t.dataset.hrsf;render()});

/* ---------- the report: a summary by department over the dates chosen ---------- */
function repSum(f,t){const all0=bioRangeRows(f,t).filter(o=>bioMatch(o.p)),all=all0.filter(o=>o.no),by=new Map();
 all.forEach(o=>{const s=o.p.spec;if(!by.has(s))by.set(s,{s,n:0,exp:0,pres:0,late:0,abs:0,exc:0,early:0,miss:0,pAbs:0,pLate:0,pGood:0});const x=by.get(s);
  x.n++;x.exp+=o.exp;x.pres+=o.pres;x.late+=o.late;x.abs+=o.abs;x.exc+=o.exc;x.early+=o.early;x.miss+=o.miss||0;if(o.abs)x.pAbs++;if(o.late)x.pLate++;if(!o.abs&&!o.late&&o.exp)x.pGood++});
 const L=[...by.values()].sort((a,b)=>specIdx(a.s)-specIdx(b.s)),T={s:"All departments",n:0,exp:0,pres:0,late:0,abs:0,exc:0,early:0,miss:0,pAbs:0,pLate:0,pGood:0};
 L.forEach(x=>Object.keys(T).forEach(k=>{if(k!=="s")T[k]+=x[k]}));return{L,T,rows:all,noNo:all0.length-all.length}}
const repPct=x=>{const d=x.exp-x.exc;return d>0?Math.round(x.pres/d*100):null};
function repTable(L,T,tot){const row=(x,b)=>`<tr${b?' class="tot"':""}><td>${b?`<b>${esc(x.s)}</b>`:esc(x.s)}</td><td class="num">${x.n}</td><td class="num">${x.pres-x.late}</td><td class="num">${x.late}</td><td class="num">${x.abs}</td><td class="num">${x.exc}</td><td class="num">${x.early}</td><td class="num">${x.miss}</td><td class="num">${repPct(x)!=null?repPct(x)+"%":"—"}</td><td class="num">${x.pGood}</td><td class="num">${x.pLate}</td><td class="num">${x.pAbs}</td></tr>`;
 return`<table id="rep-tbl"><thead><tr><th rowspan="2">Department</th><th rowspan="2" class="num">PGTs</th><th colspan="7" style="text-align:center">Duty days</th><th colspan="3" style="text-align:center">PGTs</th></tr><tr><th class="num">On time</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Excused</th><th class="num">Left early</th><th class="num">Missed punches</th><th class="num">Attendance</th><th class="num">Always on time</th><th class="num">Late at least once</th><th class="num">Absent at least once</th></tr></thead>
 <tbody>${L.map(x=>row(x)).join("")}${tot&&L.length>1?row(T,true):""}</tbody></table>`}
{const _h=bioRangeHtml;bioRangeHtml=function(){const h=_h();if(!/id="bio-range"/.test(h))return h;const f=UI.rgF,t=UI.rgT,{L,T,noNo}=repSum(f,t);
 const sum=`<div class="panel" style="display:grid;gap:10px" id="rep-sum"><div class="head" style="margin:0"><h3 style="margin:0">Report by department</h3><div class="actions"><button class="btn small primary" data-act="rep-print">Print report</button>${xbtn("bio","Excel")}</div></div>
  ${L.length?`<div class="tblwrap">${repTable(L,T,true)}</div>`:`<p class="subt" style="margin:0">No PGTs on duty in these days.</p>`}
  <p class="subt" style="margin:0">On time: present and not late. Attendance: present days of the duty days, excused days left out. Off days, leave, rotation and post-call days are not duty days.${noNo?` ${noNo} PGT${noNo>1?"s":""} without a machine number ${noNo>1?"are":"is"} left out.`:""} Each PGT's figures are below.</p></div>`;
 return sum+h}}
/* missed punches per PGT in the date range */
{const _r=bioRangeRows;bioRangeRows=function(f,t){const last=t<iso(TODAY)?t:iso(TODAY),M=new Map();
 for(let D=f;D<=last;D=bioAdd(D,1))bioDay(D).rows.forEach(r=>{if(!r.why&&r.miss)M.set(r.p.id,(M.get(r.p.id)||0)+r.miss)});
 return _r(f,t).map(o=>{o.miss=M.get(o.p.id)||0;return o})}}
function repPrint(){rgDefault();const f=UI.rgF,t=UI.rgT,{L,T,rows}=repSum(f,t),w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
 const R=rows.slice().sort((a,b)=>specIdx(a.p.spec)-specIdx(b.p.spec)||a.p.name.localeCompare(b.p.name)),fdx=D=>P(D).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"});
 const img=typeof DMET_EMBLEM!=="undefined"&&DMET_EMBLEM?`<img src="${DMET_EMBLEM}" alt="" style="height:54px">`:"";
 w.document.write(`<!doctype html><meta charset="utf-8"><title>PGT attendance report</title><style>body{font:12px Arial,sans-serif;margin:22px;color:#111}h1{font-size:17px;margin:0}h2{font-size:14px;margin:18px 0 6px}p{margin:3px 0 10px;color:#444}table{border-collapse:collapse;width:100%;margin-bottom:8px}th,td{border:1px solid #444;padding:4px 6px;text-align:left}th{background:#eee}td.num,th.num{text-align:right}tr.tot td{font-weight:700;background:#f6f6f6}.hd{display:flex;gap:12px;align-items:center;margin-bottom:6px}@page{size:A4 landscape;margin:12mm}</style>
  <div class="hd">${img}<div><h1>Rawalpindi Institute of Cardiology · Department of Medical Education and Training</h1><p>PGT attendance report · ${esc(UI.bioSp||"All departments")} · ${fdx(f)} to ${fdx(t)} · printed ${fd(iso(TODAY))}</p></div></div>
  <h2>By department</h2>${repTable(L,T,true).replace(/ id="rep-tbl"/,"")}
  <h2>Each PGT</h2><table><tr><th>No.</th><th>Name</th><th>Department</th><th class="num">Duty days</th><th class="num">On time</th><th class="num">Late</th><th class="num">Minutes late</th><th class="num">Absent</th><th class="num">Excused</th><th class="num">Left early</th><th class="num">Missed punches</th><th class="num">Attendance</th></tr>
  ${R.map(o=>`<tr><td>${esc(o.no||"")}</td><td>Dr. ${esc(o.p.name)}</td><td>${esc(o.p.spec)}</td><td class="num">${o.exp}</td><td class="num">${o.pres-o.late}</td><td class="num">${o.late}</td><td class="num">${o.lmin||0}</td><td class="num">${o.abs}</td><td class="num">${o.exc}</td><td class="num">${o.early}</td><td class="num">${o.miss||0}</td><td class="num">${bioPct(o)!=null?bioPct(o)+"%":"—"}</td></tr>`).join("")}</table>
  <script>print()<\/script>`);w.document.close()}
document.addEventListener("click",e=>{const t=e.target.closest('[data-act="rep-print"],[data-act="bio-print"]');if(!t||!DB)return;e.preventDefault();if(t.dataset.act==="rep-print")return repPrint();window.print()});
if(typeof VIEW_ACTS!=="undefined")["rep-print","bio-print"].forEach(k=>VIEW_ACTS.add(k));
{const _e=EXPORTS.bio;EXPORTS.bio=()=>{
 if(UI.bioView==="hours"){const m=UI.bioM,W=hrsWeeks(m),R=hrsRows(m).filter(o=>bioMatch(o.p)&&hrsOk(o));
  return{file:`PGT hours in hospital ${m}`,sheets:[sheetFrom("Hours",R.map(o=>{const x={"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Specialty":o.p.spec};W.forEach(([a,b],i)=>{x[`${P(a).getDate()}-${P(b).getDate()} ${P(a).toLocaleDateString("en-GB",{month:"short"})}`]=Math.round(o.w[i]/6)/10});x["Month"]=Math.round(o.tot/6)/10;x["Average a week"]=o.avg;x["Days in"]=o.days;x["Days with a missed punch"]=o.part;return x}))]}}
 const r=_e();
 if(UI.bioView==="range"){const{L,T}=repSum(UI.rgF,UI.rgT);const S=[...L,...(L.length>1?[T]:[])].map(x=>({"Department":x.s,"PGTs":x.n,"On time (days)":x.pres-x.late,"Late (days)":x.late,"Absent (days)":x.abs,"Excused (days)":x.exc,"Left early (days)":x.early,"Missed punches":x.miss,"Attendance %":repPct(x)??"","PGTs always on time":x.pGood,"PGTs late at least once":x.pLate,"PGTs absent at least once":x.pAbs}));
  r.sheets.unshift(sheetFrom("Summary",S));r.file=`PGT attendance report ${UI.rgF} to ${UI.rgT}`}
 return r}}

/* ---------- the page ---------- */
const BIO_VIEWS=[["day","Day","see"],["io","Week","see"],["month","Month","see"],["hours","Hours in hospital","see"],["range","Report","rep"],["week","Weekly review","dept"],["duty","Duty hours","dept"]];
function bioSpecList(){const n=new Map();bioPgts().forEach(p=>{if(p.spec&&p.bioNo!=null&&String(p.bioNo).trim())n.set(p.spec,(n.get(p.spec)||0)+1)});return[...n.keys()].sort((a,b)=>specIdx(a)-specIdx(b)||a.localeCompare(b)).map(s=>[s,n.get(s)])}
function bioMonthNav(){return`<span class="dstep"><button class="btn small" data-bio-mstep="-1" aria-label="Previous month">‹</button><input type="month" id="bio-m" value="${UI.bioM}"><button class="btn small" data-bio-mstep="1" aria-label="Next month">›</button><button class="btn small" data-bio-mstep="0">This month</button></span>`}
function bioDayNav(){return`<span class="dstep"><button class="btn small" aria-label="Previous day" data-bio-step="-1">‹</button><input type="date" id="bio-d" value="${UI.bioD}"><button class="btn small" data-bio-step="1" aria-label="Next day">›</button><button class="btn small" data-bio-step="0">Today</button></span>`}
vBio=function(){const can=!isViewer(),v=BIO_VIEWS.some(x=>x[0]===UI.bioView)?UI.bioView:(UI.bioView="day");
 const L=bioNotEnrolled(),SP=bioSpecList(),total=SP.reduce((a,x)=>a+x[1],0);if(UI.bioSp&&!SP.some(x=>x[0]===UI.bioSp)&&!specNames(1).includes(UI.bioSp))UI.bioSp="";
 const more=`<details class="more-acts toright"><summary class="btn small" aria-label="More actions">More ▾</summary><div class="more-pop">
   ${can?`<label class="btn small" style="cursor:pointer">Upload machine file<input type="file" id="bio-file" accept=".dat,.txt,.csv,.xls,.xlsx" hidden></label><button class="btn small" data-act="bio-nos">Machine numbers</button>`:""}
   <button class="btn small" data-act="bio-list">Enrolment list</button><a class="btn small" href="#zk">Fingerprint machine</a><button class="btn small" data-act="bio-print">Print this page</button></div></details>`;
 const head=`<div class="head"><div><h2>PGT attendance</h2><p>From the fingerprint machine. Choose a department and what to see.</p></div><div class="actions">${["duty","week"].includes(v)?"":xbtn("bio")}${more}</div></div>`;
 const specs=`<div class="att-row"><span class="att-lbl">Department</span><div class="att-specs" role="group" aria-label="Department"><button class="chip" data-biosp="" aria-pressed="${!UI.bioSp}">All<span class="c">${total}</span></button>${SP.map(([s,n])=>`<button class="chip" data-biosp="${esc(s)}" aria-pressed="${UI.bioSp===s}">${esc(s)}<span class="c">${n}</span>${cdOn(s)?'<span class="att-tag" title="Duty worked out from punches">auto</span>':""}</button>`).join("")}</div></div>`;
 const tabs=`<div class="att-row"><span class="att-lbl">Show</span><div class="att-tabs" role="tablist">${BIO_VIEWS.map(([k,l,g],i)=>`${i&&BIO_VIEWS[i-1][2]!==g?'<span class="sep" aria-hidden="true"></span>':""}<button role="tab" data-bioview="${k}" aria-pressed="${v===k}" aria-selected="${v===k}">${l}</button>`).join("")}</div></div>`;
 const nav=v==="day"?bioDayNav():v==="io"?bioIoNav():v==="month"||v==="hours"?bioMonthNav():v==="range"?bioRangeNav():"";
 const ctl=["duty","week"].includes(v)?"":`<div class="att-row att-ctl"><span class="att-lbl">${v==="day"?"Day":v==="io"?"Week":v==="range"?"Dates":"Month"}</span>${nav}<span class="att-fl">${bioWhereSel()}<input type="search" id="bio-q" placeholder="Find a PGT or number" value="${esc(UI.bioQ)}" aria-label="Find a PGT"></span></div>`;
 const cdNote=(UI.bioSp?cdOn(UI.bioSp):cdSpecs().length)&&!["duty","week"].includes(v)?`<p class="subt" style="margin:0" id="cd-note">${UI.bioSp?esc(UI.bioSp):esc(cdSpecs().join(", "))}: each day's duty is worked out from the punches (<a href="#bio" data-bioview="duty">Duty hours</a>). Unclear days go to the weekly review.</p>`:"";
 const bar=`<div class="panel att-bar">${specs}${tabs}${ctl}${cdNote}</div>`;
 const note=L&&L.length?`<div class="flag info" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>${L.length} PGT${L.length>1?"s have":" has"} a machine number but no punch yet</b> (fingerprints not enrolled?): ${L.slice(0,4).map(p=>`${esc(p.bioNo)} Dr. ${esc(p.name)}`).join(", ")}${L.length>4?" …":""}</span><button class="btn small" data-act="bio-list" data-f="new">See the list</button></div>`:"";
 let body="";
 if(v==="week")body=brevHtml().replace(/<div class="chips">(<button class="chip" data-bioview[\s\S]*?)<\/div>/,"");
 else if(v==="duty")body=bioDutyHtml();
 else if(v==="io")body=bioIoHtml();
 else if(v==="month")body=bioMonthHtml();
 else if(v==="hours")body=bioHoursHtml();
 else if(v==="range")body=bioRangeHtml();
 else body=bioDayHtml();
 return head+`<div class="att-status">${bioBridgeLine()}</div>`+bar+note+body};
document.addEventListener("click",e=>{const t=e.target.closest("[data-biosp]");if(!t||!DB)return;UI.bioSp=t.dataset.biosp;render()});
/* the month table shows missed punches */
{const _h=bioMonthHtml;bioMonthHtml=function(){let h=_h();if(!/<th class="num">Average hours<\/th>/.test(h))return h;const R=new Map(bioMonthRows(UI.bioM).map(o=>[o.p.id,o.miss||0]));
 h=h.replace('<th class="num">Average hours</th>','<th class="num">Missed punches</th><th class="num">Average hours</th>');
 return h.replace(/<tr><td class="code">([^<]*)<\/td><td><a href="#pgt-([^"]+)">([\s\S]*?)<\/tr>/g,(all,no,pid)=>{const n=R.get(pid)||0;return all.replace(/(<td class="num">[^<]*<\/td>)<\/tr>$/,`<td class="num">${n?`<b class="d-amber">${n}</b>`:0}</td>$1</tr>`)})}}
/* the PGT profile: missed punches this month and last month */
{const _p=bioProfileHtml;bioProfileHtml=function(p){let h=_p.apply(this,arguments);if(!p||!p.bioNo||!/<\/tbody><\/table><\/div>/.test(h))return h;
 const m=iso(TODAY).slice(0,7),pm=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()-1,1)).slice(0,7),n=k=>(bioMonthRows(k).find(o=>o.p.id===p.id)||{}).miss||0,a=n(m),b=n(pm);
 const line=`<p class="subt" style="margin:6px 0 0" id="pgt-miss">${cdOn(p.spec)?"Duty worked out from the punches. ":""}Missed punches: <b class="${a?"d-amber":""}">${a}</b> this month, ${b} last month.</p>`;
 return h.replace("</tbody></table></div>","</tbody></table></div>"+line)}}
