/* =====================================================================
   P105 · ATTENDANCE BY THE MORNING CHECK-IN
   Rosters are hard to keep, so attendance is marked from the first punch
   of the day only (DB.settings.bio.mc; on unless switched off in
   PGT attendance → Duty hours → Morning check-in):
     Present  first punch by the duty start + grace (per department or usual)
     Late     first punch after that
     Absent   no punch on a duty day
   Leave, rotation, off days, holidays and recorded duties stay as before
   (not duty days); out punches, duty hours and duty from punches are not
   used. Excuses and recorded absences still count.
   Report (the "Report" tab): by department; absent and late PGTs in their
   own highlighted tables, PGTs on leave apart, PGTs on time every day in
   one line. Print and Excel.
   Weekly review made from now on (v:3): the focal person sees only the
   days with no punch (absent) and says whether the PGT was absent or why;
   late arrivals are not sent; PGTs on leave are listed apart. Staff accept
   it as before (p83). The "machine number but no punch yet" box is gone.
   ===================================================================== */
const mcCfg=()=>((DB.settings&&DB.settings.bio)||{}).mc||{};
const mcAll=()=>{const b=DB.settings.bio=DB.settings.bio||{};if(!b.mc||typeof b.mc!=="object")b.mc={};return b.mc};
const mcOn=()=>!mcCfg().off;
const mcHHMM=m=>String(Math.floor(m/60)%24).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
const mcOkT=t=>/^\d{1,2}:\d{2}$/.test(t||"");
const mcNum=v=>v!=null&&v!==""&&!isNaN(+v);
function mcUsualStart(){const c=mcCfg();if(mcOkT(c.start))return c.start;const W=typeof bdDuties==="function"?bdDuties():[];return W[0]&&mcOkT(W[0].f)?W[0].f:"08:00"}
function mcUsualGrace(){const c=mcCfg();return mcNum(c.grace)?+c.grace:(typeof bdOpt==="function"&&mcNum(bdOpt().grace)?+bdOpt().grace:15)}
function mcStart(spec){const d=(mcCfg().dept||{})[spec]||{};return mcOkT(d.s)?d.s:mcUsualStart()}
function mcGrace(spec){const d=(mcCfg().dept||{})[spec]||{};return mcNum(d.g)?+d.g:mcUsualGrace()}
const mcBy=spec=>mcHHMM(bioMin(mcStart(spec))+mcGrace(spec));
const mcIsLeave=r=>!!(r&&r.why&&/leave/i.test(r.why));

/* duty from punches is not used while the morning check-in is on */
{const _c=cdCfg;cdCfg=function(spec){const o=_c(spec);if(mcOn())o.on=false;return o}}

/* ---------- each day: present, late or absent from the first punch ---------- */
function mcFix(r,D,a,b,IX,today,nowM){if(!r||!r.p)return;r.mc=true;
 const L=r.no?(IX.get(String(r.no).trim())||[]):[],TS=L.filter(t=>t>=a&&t<b);
 r.first=TS[0]||"";r.last=TS.length>1?TS[TS.length-1]:"";r.n=TS.length;r.lastNext=false;r.miss=0;r.bdFlag=false;r.bdNotes=[];r.mcLate=0;
 r.hrs=r.first&&r.last?Math.round((Date.parse(r.last.replace(" ","T"))-Date.parse(r.first.replace(" ","T")))/36e5*10)/10:null;
 if(r.why){r.st=r.first?"Came (not on duty)":"Not on duty";r.notes=[];r.ex=null;return}
 if(r.ex){r.st="Excused";r.notes=[];return}
 if(r.bdRec&&r.bdRec.k==="ab"){r.st="Absent";r.notes=["confirmed absent"];return}
 const s=mcStart(r.p.spec),g=mcGrace(r.p.spec);
 if(!r.first){r.st=D>today||(D===today&&nowM<bioMin(s)+g)?"Not in yet":"Absent";r.notes=[];r.bdFlag=r.st==="Absent";return}
 const m=Math.round((Date.parse(r.first.replace(" ","T"))-Date.parse(D+"T00:00:00"))/60000),late=m-bioMin(s);
 if(late>g){r.st="Late";r.mcLate=late;r.notes=[`${late} min after ${s}`]}else{r.st="Present";r.notes=[]}}
{const _d=bioDay;bioDay=function(D){const R=_d(D);if(!mcOn()||!R||!Array.isArray(R.rows)||R._mc===D)return R;R._mc=D;
 const day=bioCfg().day||"05:00",a=D+" "+day,b=bioAdd(D,1)+" "+day,IX=bdIx(),today=iso(TODAY),now=new Date(),nowM=now.getHours()*60+now.getMinutes();
 R.rows.forEach(r=>{try{mcFix(r,D,a,b,IX,today,nowM)}catch(e){console.error(e)}});return R}}

/* ---------- settings: Duty hours tab, Morning check-in on top ---------- */
function mcSetHtml(){const can=!isViewer(),dis=can?"":"disabled",c=mcCfg(),D=c.dept||{},S=(typeof brevSpecs==="function"?brevSpecs():specNames(1));
 return`<div class="panel" style="display:grid;gap:10px" id="mc-set"><h3 style="margin:0">Morning check-in</h3>
 <label class="check2"><input type="checkbox" data-mc="on" ${mcOn()?"checked":""} ${dis}> Mark attendance by the morning check-in only</label>
 <p class="subt" style="margin:0">Present: first punch of the day by the time below. Late: first punch after it. Absent: no punch on a duty day. Leave, rotation, off days and holidays are not duty days. Out punches, duty hours and duty from punches are not used while this is on.</p>
 <div class="grid2"><label class="f">Duty starts at<input type="time" data-mc="start" value="${esc(mcUsualStart())}" ${dis}></label><label class="f">Late after (minutes)<input type="number" min="0" max="240" step="1" data-mc="grace" value="${esc(mcUsualGrace())}" ${dis}></label></div>
 <p style="margin:0" id="mc-by">On time if in by <b>${mcHHMM(bioMin(mcUsualStart())+mcUsualGrace())}</b>.</p>
 <details ${Object.keys(D).length?"open":""}><summary>A different time for a department</summary><div class="tblwrap" style="margin-top:6px"><table id="mc-dept"><thead><tr><th>Department</th><th>Duty starts at</th><th>Late after (minutes)</th><th>On time if in by</th></tr></thead><tbody>
 ${S.map(s=>{const x=D[s]||{},e=encodeURIComponent(s);return`<tr><td>${esc(s)}</td><td><input type="time" data-mc="d|${e}|s" value="${esc(mcOkT(x.s)?x.s:"")}" ${dis} aria-label="${esc(s)} duty starts"></td><td><input type="number" min="0" max="240" data-mc="d|${e}|g" value="${mcNum(x.g)?esc(x.g):""}" placeholder="${mcUsualGrace()}" ${dis} style="width:6em" aria-label="${esc(s)} late after"></td><td><b>${mcBy(s)}</b></td></tr>`}).join("")}</tbody></table></div><p class="subt" style="margin:4px 0 0">Leave blank to use the usual time.</p></details></div>`}
{const _d=bioDutyHtml;bioDutyHtml=function(){const h=_d();if(!mcOn())return mcSetHtml()+h;
 return mcSetHtml()+`<details class="mc-old" id="mc-old"><summary>Duty hours and duty from punches <span class="subt">(not used while the morning check-in is on)</span></summary><div style="display:grid;gap:18px;margin-top:10px">${h}</div></details>`}}
document.addEventListener("change",e=>{const t=e.target;if(!t||!t.dataset||t.dataset.mc==null||!DB||isViewer())return;const k=t.dataset.mc,c=mcAll();
 if(k==="on"){c.off=!t.checked;log(`Attendance: morning check-in ${t.checked?"on":"off"}`,"bio")}
 else if(k==="start"){if(!mcOkT(t.value))return render();c.start=t.value;log(`Attendance: duty starts at ${t.value} (morning check-in)`,"bio")}
 else if(k==="grace"){const n=Math.max(0,Math.min(240,Math.round(+t.value)));if(isNaN(n))return render();c.grace=n;log(`Attendance: late after ${n} minutes (morning check-in)`,"bio")}
 else if(k.startsWith("d|")){const[,s0,f]=k.split("|"),s=decodeURIComponent(s0),D=c.dept=c.dept||{},x=D[s]={...(D[s]||{})},v=t.value.trim();
  if(f==="s"){if(v&&!mcOkT(v))return render();if(v)x.s=v;else delete x.s}else{if(v&&isNaN(+v))return render();if(v)x.g=Math.max(0,Math.min(240,Math.round(+v)));else delete x.g}
  if(!Object.keys(x).length)delete D[s];log(`Attendance: ${s} on time if in by ${mcBy(s)}`,"bio")}
 persist();render()});

/* ---------- the page: the rule in one line; no "no punch yet" box ---------- */
function mcRuleLine(){const S=(typeof brevSpecs==="function"?brevSpecs():specNames(1)),u=mcHHMM(bioMin(mcUsualStart())+mcUsualGrace()),diff=S.filter(s=>mcBy(s)!==u);
 return`<p class="subt" style="margin:0" id="mc-note">Morning check-in: on time if in by <b>${u}</b>${diff.length?` (${diff.map(s=>`${esc(s)} ${mcBy(s)}`).join(", ")})`:""}; late after that; no punch on a duty day is absent. <a href="#bio" data-bioview="duty">Change</a></p>`}
{const _v=vBio;vBio=function(){let h=_v();
 h=h.replace(/<div class="flag info" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>\d+ PGTs? ha(?:ve|s) a machine number but no punch yet<\/b>[\s\S]*?<\/button><\/div>/,"");
 if(mcOn()&&!["duty","week"].includes(UI.bioView))h=h.replace('<div class="att-row att-ctl">',mcRuleLine()+'<div class="att-row att-ctl">');return h}}

/* ---------- the report ---------- */
function mcRange(f,t){const last=t<iso(TODAY)?t:iso(TODAY),M=new Map();
 for(let D=f;D<=last;D=bioAdd(D,1))bioDay(D).rows.forEach(r=>{if(!r.p||!bioMatch(r.p))return;
  if(!M.has(r.p.id))M.set(r.p.id,{p:r.p,no:r.no||"",duty:0,ok:0,late:[],abs:[],exc:[],lv:[]});const o=M.get(r.p.id);
  if(mcIsLeave(r)){o.lv.push({d:D,w:r.why});return}
  if(r.why||r.st==="Not in yet")return;o.duty++;
  if(r.st==="Present")o.ok++;else if(r.st==="Late")o.late.push({d:D,t:bioHM(r.first),m:r.mcLate||0});else if(r.st==="Absent")o.abs.push({d:D,c:(r.notes||[]).includes("confirmed absent")});else if(r.st==="Excused")o.exc.push({d:D,w:r.ex?r.ex.why:""})});
 return[...M.values()].filter(o=>o.duty||o.lv.length)}
function mcLeaves(pid,f,t){return(DB.leaves||[]).filter(l=>l.pid===pid&&l.start<=t&&l.end>=f).sort((a,b)=>a.start<b.start?-1:1).map(l=>`${l.type||""} leave, ${fd(l.start)} to ${fd(l.end)}`.trim())}
const mcDayTxt=(d,one)=>one?"":brevDayTxt(d);
const mcPct=(a,b)=>b>0?Math.round(a/b*100):null;
function mcGroups(f,t){const R=mcRange(f,t),G=new Map();R.forEach(o=>{const s=o.p.spec||"No department";if(!G.has(s))G.set(s,[]);G.get(s).push(o)});
 return[...G.entries()].sort((a,b)=>specIdx(a[0])-specIdx(b[0])||a[0].localeCompare(b[0])).map(([s,L])=>{L.sort((a,b)=>a.p.name.localeCompare(b.p.name));
  const sum=L.reduce((x,o)=>{x.duty+=o.duty;x.ok+=o.ok;x.late+=o.late.length;x.abs+=o.abs.length;x.exc+=o.exc.length;if(o.lv.length)x.lv++;if(o.duty)x.n++;return x},{duty:0,ok:0,late:0,abs:0,exc:0,lv:0,n:0});
  return{s,L,sum}})}
function mcSec(g,f,t,one,pr){const{s,L}=g,A=L.filter(o=>o.abs.length),La=L.filter(o=>o.late.length),Lv=L.filter(o=>o.lv.length),E=L.filter(o=>o.exc.length),OK=L.filter(o=>o.duty&&!o.abs.length&&!o.late.length);
 const nm=o=>pr?`Dr. ${esc(o.p.name)}`:`<a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a>`,no=o=>o.no?` <span class="subt">${esc(o.no)}</span>`:"";
 const tbl=(cls,title,head,rows)=>`<div class="mc-blk ${cls}"><h4>${title}</h4><div class="tblwrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
 const abs=A.length?tbl("mc-abs",`Absent · ${A.length} PGT${A.length===1?"":"s"}`,`<th>PGT</th>${one?"":`<th class="num">Days</th><th>Dates</th>`}`,
  A.sort((a,b)=>b.abs.length-a.abs.length||a.p.name.localeCompare(b.p.name)).map(o=>`<tr><td>${nm(o)}${no(o)}${o.abs.some(x=>x.c)?` <span class="subt">confirmed</span>`:""}</td>${one?"":`<td class="num"><b class="d-red">${o.abs.length}</b> <span class="subt">of ${o.duty}</span></td><td class="wrapcell">${o.abs.map(x=>brevDayTxt(x.d)).join(", ")}</td>`}</tr>`).join("")):"";
 const late=La.length?tbl("mc-late",`Late · ${La.length} PGT${La.length===1?"":"s"}`,`<th>PGT</th>${one?`<th>In at</th><th class="num">Minutes late</th>`:`<th class="num">Times</th><th>Dates (in at)</th>`}`,
  La.sort((a,b)=>b.late.length-a.late.length||a.p.name.localeCompare(b.p.name)).map(o=>one?`<tr><td>${nm(o)}${no(o)}</td><td>${o.late[0].t}</td><td class="num">${o.late[0].m}</td></tr>`
   :`<tr><td>${nm(o)}${no(o)}</td><td class="num"><b class="d-amb">${o.late.length}</b></td><td class="wrapcell">${o.late.map(x=>`${brevDayTxt(x.d)} ${x.t} <span class="subt">+${x.m}</span>`).join(", ")}</td></tr>`).join("")):"";
 const lv=Lv.length?tbl("mc-lv",`On leave · ${Lv.length} PGT${Lv.length===1?"":"s"}`,`<th>PGT</th><th>Leave</th>${one?"":`<th class="num">Days in these dates</th>`}`,
  Lv.map(o=>`<tr><td>${nm(o)}${no(o)}</td><td class="wrapcell">${(mcLeaves(o.p.id,f,t).join("; ")||esc(o.lv[0].w))}</td>${one?"":`<td class="num">${o.lv.length}</td>`}</tr>`).join("")):"";
 const exc=E.length?`<p class="subt mc-exc" style="margin:0"><b>Excused:</b> ${E.map(o=>`${nm(o)} (${one?"":o.exc.length+" day"+(o.exc.length===1?"":"s")+": "}${esc([...new Set(o.exc.map(x=>x.w).filter(Boolean))].join("; ")||"excused")})`).join(", ")}</p>`:"";
 const ok=OK.length?`<p class="mc-ok" style="margin:0"><b>${one?"Present on time":"On time every duty day"} · ${OK.length}:</b> ${OK.map(nm).join(", ")}</p>`:"";
 return`<div class="panel mc-sec" style="display:grid;gap:10px" data-mcsec="${esc(s)}"><h3 style="margin:0">${esc(s)} <span class="subt" style="font-weight:400">· on time if in by ${mcBy(s)}</span></h3>
  ${abs}${late}${ok}${exc}${lv}${!A.length&&!La.length&&!OK.length&&!Lv.length?`<p class="subt" style="margin:0">No duty days in these dates.</p>`:""}</div>`}
function mcSumTable(G,pr){const T=G.reduce((x,g)=>{Object.keys(g.sum).forEach(k=>x[k]=(x[k]||0)+g.sum[k]);return x},{}),row=(n,x,tot)=>{const base=x.duty-x.exc,came=mcPct(x.ok+x.late,base),ot=mcPct(x.ok,base);
  return`<tr${tot?' class="tot"':""}><td>${n}</td><td class="num">${x.n||0}</td><td class="num">${x.duty||0}</td><td class="num">${x.ok||0}</td><td class="num">${x.late?`<b class="d-amb">${x.late}</b>`:0}</td><td class="num">${x.abs?`<b class="d-red">${x.abs}</b>`:0}</td><td class="num">${x.exc||0}</td><td class="num">${x.lv||0}</td><td class="num"><b>${came!=null?came+"%":"—"}</b></td><td class="num">${ot!=null?ot+"%":"—"}</td></tr>`};
 return`<div class="tblwrap"><table id="mc-sum"><thead><tr><th>Department</th><th class="num">PGTs</th><th class="num">Duty days</th><th class="num">On time</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Excused</th><th class="num">PGTs on leave</th><th class="num">Came in</th><th class="num">On time</th></tr></thead><tbody>
 ${G.map(g=>row(pr?esc(g.s):`<a href="#mcsec" data-mcgo="${esc(g.s)}">${esc(g.s)}</a>`,g.sum)).join("")}${G.length>1?row("<b>All departments</b>",T,true):""}</tbody></table></div>`}
function mcReportHtml(){rgDefault();const f=UI.rgF,t=UI.rgT,n=rgDays(f,t),one=f===t;
 if(n>RG_MAX)return`<div class="panel"><div class="flag" style="margin:0">Choose ${RG_MAX} days or fewer (now ${n}). For longer periods use the Month view.</div></div>`;
 if(f>iso(TODAY))return`<div class="panel empty">These days have not come yet.</div>`;
 if(!bioHave(f,t))return`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const G=mcGroups(f,t);
 return`<div class="panel" style="display:grid;gap:10px" id="mc-report"><div class="toolbar" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h3 style="margin:0">Attendance report · ${one?fd(f):`${fd(f)} to ${fd(t)}`}</h3><span class="actions"><button class="btn small" data-act="mc-print">Print</button>${xbtn("bio","Excel")}</span></div>
  <p class="subt" style="margin:0">From the morning check-in. <b>Came in</b>: on time and late, of the duty days (excused days left out). Absent and late PGTs are listed under each department; PGTs on leave are listed apart and not counted.</p>
  ${G.length?mcSumTable(G):`<p class="subt" style="margin:0">No PGTs with duty days in these dates.</p>`}</div>
 ${G.map(g=>mcSec(g,f,t,one)).join("")}`}
{const _h=bioRangeHtml;bioRangeHtml=function(){return mcOn()?mcReportHtml():_h()}}
document.addEventListener("click",e=>{const a=e.target.closest("[data-mcgo]");if(!a)return;e.preventDefault();const s=document.querySelector(`[data-mcsec="${CSS.escape(a.dataset.mcgo)}"]`);if(s)s.scrollIntoView({behavior:"smooth",block:"start"})});
function mcPrint(){rgDefault();const f=UI.rgF,t=UI.rgT,one=f===t;if(!bioHave(f,t))return toast("Loading punches… press again in a moment");const G=mcGroups(f,t),w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
 const fdx=D=>P(D).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"}),img=typeof DMET_EMBLEM!=="undefined"&&DMET_EMBLEM?`<img src="${DMET_EMBLEM}" alt="" style="height:54px">`:"";
 w.document.write(`<!doctype html><meta charset="utf-8"><title>PGT attendance report</title><style>body{font:12px Arial,sans-serif;margin:22px;color:#111}h1{font-size:16px;margin:0}h3{font-size:14px;margin:16px 0 6px;border-bottom:2px solid #333;padding-bottom:3px}h4{font-size:12.5px;margin:8px 0 4px}p{margin:3px 0 8px;color:#333}table{border-collapse:collapse;width:100%;margin-bottom:6px}th,td{border:1px solid #555;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eee}td.num,th.num{text-align:right}tr.tot td{font-weight:700;background:#f4f4f4}.mc-abs h4{color:#a40000}.mc-late h4{color:#8a5a00}.subt{color:#666;font-weight:400}.d-red{color:#a40000}.d-amb{color:#8a5a00}.hd{display:flex;gap:12px;align-items:center;margin-bottom:6px}.panel{break-inside:avoid-page}@page{size:A4 portrait;margin:12mm}</style>
  <div class="hd">${img}<div><h1>Rawalpindi Institute of Cardiology · Department of Medical Education and Training</h1><p>PGT attendance (morning check-in) · ${esc(UI.bioSp||"All departments")} · ${one?fdx(f):`${fdx(f)} to ${fdx(t)}`} · printed ${fd(iso(TODAY))}</p></div></div>
  ${mcSumTable(G,true)}${G.map(g=>mcSec(g,f,t,one,true)).join("")}<script>print()<\/script>`);w.document.close()}
document.addEventListener("click",e=>{const t=e.target.closest('[data-act="mc-print"]');if(!t||!DB)return;e.preventDefault();mcPrint()});
if(typeof VIEW_ACTS!=="undefined")VIEW_ACTS.add("mc-print");
{const _e=EXPORTS.bio;EXPORTS.bio=()=>{if(!mcOn()||UI.bioView!=="range")return _e();rgDefault();const f=UI.rgF,t=UI.rgT,G=mcGroups(f,t),each=[];
 G.forEach(g=>g.L.forEach(o=>each.push({o,s:g.s})));
 const sum=G.map(g=>{const x=g.sum,b=x.duty-x.exc;return{"Department":g.s,"On time if in by":mcBy(g.s),"PGTs":x.n,"Duty days":x.duty,"On time":x.ok,"Late":x.late,"Absent":x.abs,"Excused":x.exc,"PGTs on leave":x.lv,"Came in %":mcPct(x.ok+x.late,b)??"","On time %":mcPct(x.ok,b)??""}});
 return{file:`PGT attendance report ${f}${f===t?"":" to "+t}`,sheets:[sheetFrom("Summary",sum),
  sheetFrom("Absent",each.filter(z=>z.o.abs.length).map(({o,s})=>({"Department":s,"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Days absent":o.abs.length,"Duty days":o.duty,"Dates":o.abs.map(x=>fd(x.d)).join(", ")}))),
  sheetFrom("Late",each.filter(z=>z.o.late.length).map(({o,s})=>({"Department":s,"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Times late":o.late.length,"Dates and time in":o.late.map(x=>`${fd(x.d)} ${x.t} (+${x.m})`).join(", ")}))),
  sheetFrom("On leave",each.filter(z=>z.o.lv.length).map(({o,s})=>({"Department":s,"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Leave":mcLeaves(o.p.id,f,t).join("; "),"Days in these dates":o.lv.length}))),
  sheetFrom("Each PGT",each.map(({o,s})=>({"Department":s,"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Duty days":o.duty,"On time":o.ok,"Late":o.late.length,"Absent":o.abs.length,"Excused":o.exc.length,"Leave days":o.lv.length})))]}}}

/* ---------- weekly review: absences only, leave apart ---------- */
const MC_WHY=["Absent","On leave","Official duty elsewhere","Was on duty (did not punch)","Post-call day off","Day off on the roster","Other"];
function mcRows(spec,from){const to=bioAdd(from,6),last=to<iso(TODAY)?to:bioAdd(iso(TODAY),-1),M=new Map();
 for(let D=from;D<=last;D=bioAdd(D,1))bioDay(D).rows.filter(r=>r.p&&r.p.spec===spec).forEach(r=>{if(!M.has(r.p.id))M.set(r.p.id,{pid:r.p.id,n:r.p.name,no:r.no||"",days:[]});
  const lv=mcIsLeave(r),x={d:D,s:r.st==="Late"?"Came late":r.st,i:bioHM(r.first),o:"",w:r.why||(r.ex?r.ex.why:""),x:""};if(lv)x.lv=1;M.get(r.p.id).days.push(x)});
 return[...M.values()].filter(o=>o.days.some(x=>!x.w||x.lv)).sort((a,b)=>a.n.localeCompare(b.n))}
{const _r=brevRows;brevRows=function(spec,from){return mcOn()?mcRows(spec,from):_r(spec,from)}}
{const _m=brevMake;brevMake=function(spec,from){if(!mcOn())return _m(spec,from);
 const r={id:uid("BR"),key:brevKey(),v:3,spec,from,to:bioAdd(from,6),rows:mcRows(spec,from),mc:{by:mcBy(spec)},focal:{...(brevFocal()[spec]||{})},ans:{},at:new Date().toISOString(),by:ME,log:[]};
 brevList().push(r);brevLog(r,"Review link made (absences only)");persist();return r}}
const mcAsk=r=>`Dear {name},\nPlease confirm the attendance of ${r.spec} PGTs for the week ${brevWeekTxt(r.from,r.to)}. The fingerprint machine shows no morning punch for some of them; for each day, tell us if the PGT was absent or had a reason:\n${brevLink(r)}\nPlease send it by Tuesday.\nDME&T office, RIC`;
{const _s=brevSend;brevSend=function(r){if(!r||r.v!==3)return _s(r);const f=r.focal&&r.focal.name?r.focal:(brevFocal()[r.spec]||{});if(!f.mobile){toast("Add the focal person's mobile number first");return sheetBrevFocal()}
 const rec={key:"bf:"+r.spec,kind:"Focal person",name:f.name||"Focal person",mobile:f.mobile,href:"brev-"+r.id,sub:r.spec,vars:{name:f.name||"",first:f.name||"",pgtid:"",roll:"",specialty:r.spec,programme:"",supervisor:"",year:""}};
 r.sentAt=new Date().toISOString();brevLog(r,`Link sent to ${f.name||"the focal person"}`);persist();UI.msg.text=mcAsk(r);msgSet([rec],"brev")}}
const mcLvLine=o=>{const D=o.days.filter(x=>x.lv),W=[...new Set(D.map(x=>x.w))];return`${D.map(x=>brevDayTxt(x.d)).join(", ")} <span class="subt">(${esc(W.join("; "))})</span>`};
{const _p=brevPubRender;brevPubRender=function(){const R=BRPUB.r;if(!R||BRPUB.done||R.closed||R.v!==3)return _p();
 const head=formHead(null,"Weekly attendance review",`${esc(R.spec)} · ${brevWeekTxt(R.from,R.to)}`),A=R.ans||{},rows=R.rows||[];
 const absP=rows.filter(o=>o.days.some(x=>x.s==="Absent")),lvP=rows.filter(o=>o.days.some(x=>x.lv)),okP=rows.filter(o=>!o.days.some(x=>x.s==="Absent")&&o.days.some(x=>!x.w));
 const need=absP.reduce((k,o)=>k+o.days.filter(x=>x.s==="Absent").length,0);
 const sel=(name,v)=>`<select name="${name}" style="width:100%"><option value="">Choose…</option>${MC_WHY.map(o=>`<option ${v===o?"selected":""}>${esc(o)}</option>`).join("")}</select>`;
 const cards=absP.map(o=>{const D=o.days.filter(x=>x.s==="Absent");return`<fieldset class="pfsec brev-pgt" style="min-width:0;display:grid;gap:8px"><legend>Dr. ${esc(o.n)}</legend>
  ${D.length>1?`<label class="f">Same answer for all ${D.length} days <span class="h">fills the days not answered yet</span><select data-brall="${esc(o.pid)}" style="width:100%"><option value="">Choose…</option>${MC_WHY.map(w=>`<option>${esc(w)}</option>`).join("")}</select></label>`:""}
  ${D.map(x=>{const a=A[o.pid+"|"+x.d]||{};return`<div style="display:grid;gap:6px;border-top:1px solid var(--line);padding-top:8px"><b>${brevDayTxt(x.d)}: <span class="d-red">no punch</span></b>
   <label class="f"><span class="req">Was the PGT absent?</span>${sel(`w|${o.pid}|${x.d}`,a.w||"")}</label><input name="n|${o.pid}|${x.d}" value="${esc(a.n||"")}" placeholder="Note (optional), e.g. on duty in the ER" aria-label="Note"></div>`}).join("")}</fieldset>`}).join("");
 brevShell(`<form class="panel fbform" id="brevform" novalidate>${head}
  <div class="flag info" style="display:grid;gap:4px"><span>The fingerprint machine shows <b>no morning punch</b> for these PGTs on the days below. For each day, tell us whether the PGT was <b>absent</b> or had a reason. Late arrivals are not asked about.</span><span>${need} day${need===1?"":"s"} to review.</span></div>
  ${R.ansAt?`<p class="subt" style="margin:0">Sent by ${esc(R.ansBy||"")} on ${sfAtTxt(R.ansAt)}. You can change it and send it again.</p>`:""}
  ${cards||`<div class="flag ok">No absences this week. Nothing to review.</div>`}
  ${lvP.length?`<div style="display:grid;gap:4px" id="brev-lv"><b>On leave this week</b><ul style="margin:0;padding-left:18px">${lvP.map(o=>`<li>Dr. ${esc(o.n)}: ${mcLvLine(o)}</li>`).join("")}</ul><p class="subt" style="margin:0">Nothing to do for these. If something is wrong, say so in the note below.</p></div>`:""}
  ${okP.length?`<p class="subt" style="margin:0" id="brev-ok">Punched in on every duty day: ${okP.map(o=>"Dr. "+esc(o.n)).join(", ")}.</p>`:""}
  <label class="f">Anything else <span class="h">optional</span><textarea name="note" rows="2">${esc(A.note||"")}</textarea></label>
  <label class="f"><span class="req">Your name</span><input name="by" value="${esc(R.ansBy||"")}" placeholder="Dr. …"></label>
  <div class="err" id="breverr" role="alert">${esc(BRPUB.msg||"")}</div><button class="btn primary" type="button" data-act="brp-go" style="justify-self:start;font-size:17px;padding:11px 22px">Send to the DME&T office</button></form>`)}}
/* accepting a review of absences: "Absent" is recorded as a confirmed absence (shown as "confirmed" in the report) */
{const _a=brevApply;brevApply=function(r){const n=_a(r);if(!r||r.v!==3)return n;
 (r.rows||[]).forEach(o=>o.days.filter(x=>x.s==="Absent").forEach(x=>{const a=brevAns(r,o.pid,x.d);if(a&&a.w==="Absent"&&!bdRec(o.pid,x.d))bdSet(o.pid,x.d,"ab","Absent",{src:"rev",rev:r.id,note:a.n||""})}));
 persist();return n}}
/* the office's page for a review of absences: no shift column; leave apart */
{const _v=vBrev;vBrev=function(){const h=_v(),r=brevGet(route.id);if(!r||r.v!==3)return h;const lvP=(r.rows||[]).filter(o=>o.days.some(x=>x.lv));
 let x=h.replace("<th>PGT</th><th>Shift</th>","<th>PGT</th>").replace(/<td rowspan="\d+">—<\/td>/g,"").replace(/(<\/a><\/td>)<td>—<\/td>(<td colspan=)/g,"$1$2").replace(/Nothing to review this week/g,"No absence this week");
 x=x.replace('<div class="panel flush"><div class="tblwrap"><table id="brev-tbl">',`<p class="subt" style="margin:0" id="brev-v3">Days with no morning punch only (on time if in by ${esc((r.mc||{}).by||mcBy(r.spec))}). Late arrivals are not sent to the department.</p><div class="panel flush"><div class="tblwrap"><table id="brev-tbl">`);
 return x+(lvP.length?`<div class="panel" id="brev-lv" style="display:grid;gap:6px"><h3 style="margin:0">On leave this week · ${lvP.length}</h3><ul style="margin:0;padding-left:18px">${lvP.map(o=>`<li><a href="#pgt-${o.pid}">Dr. ${esc(o.n)}</a>: ${mcLvLine(o)}</li>`).join("")}</ul></div>`:"")}}
{const _h=brevHtml;brevHtml=function(){const h=_h();if(!mcOn())return h;
 return h.replace(/<p class="subt" style="margin:0">Each department's focal person reviews the week:[\s\S]*?<\/p>/,`<p class="subt" style="margin:0">Each department's focal person sees the PGTs who did not punch in on a duty day and says whether they were absent or had a reason. Late arrivals are not sent. PGTs on leave are listed apart. "Days to review" counts the days with no punch.</p>`)}}

if(!document.getElementById("p105-css"))document.head.insertAdjacentHTML("beforeend",`<style id="p105-css">
.mc-blk h4{margin:0 0 4px;font-size:13.5px}
.mc-abs{border-left:4px solid var(--bad);padding-left:10px}.mc-abs h4{color:var(--bad)}
.mc-late{border-left:4px solid var(--warn);padding-left:10px}.mc-late h4{color:var(--warn)}
.mc-lv{border-left:4px solid var(--line2);padding-left:10px}
.mc-ok{line-height:1.7}
details.mc-old>summary{cursor:pointer;font-weight:600;padding:10px 2px}
#mc-sum tr.tot td{font-weight:700;background:var(--sunk)}
</style>`);
