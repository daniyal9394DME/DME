
/* =====================================================================
   P74 · FINGERPRINT ATTENDANCE (ZKTeco machine)
   - The machine is read on the office network by the bridge program
     (hosting/dme-bridge.py) on an always-on office computer; it sends new
     punches to the database every few minutes (sql/12_biometric.sql).
     A machine file copied with a USB stick can be uploaded too.
   - Each PGT has a machine number (p.bioNo), the "User ID" they are
     enrolled under on the machine. Numbers on the machine not linked to a
     PGT are listed, with the name typed on the machine, to link them.
   - A machine day runs from 05:00 to 05:00 (night duty). First punch =
     in, last = out. Expected at RIC: active, at RIC (not on rotation,
     leave or paused), not an off day or holiday. Late after the duty start
     plus grace; short day under the minimum hours. All in Settings.
   - Staff can excuse a day (forgot to punch, machine down, official duty,
     post-call...): DB.bioex, its own collection.
   - PGT attendance page (#bio): a day, or a month per PGT; Excel download.
   In the prototype, punches are kept in the page (DB.bioLocal).
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("bioex"))ARR_COLLS.push("bioex");
const BIO_DEF={start:"08:00",grace:15,min:6,off:[0],day:"05:00"};
const bioCfg=()=>({...BIO_DEF,...((DB.settings&&DB.settings.bio)||{})});
const bioHol=()=>(DB.settings&&DB.settings.bioHol)||[];
const bioEx=()=>{if(!DB.bioex)DB.bioex=[];return DB.bioex};
const BIO_EXW=["Forgot to punch","Machine not working","Official duty (exam, workshop, meeting)","Post-call / night duty","Other"];
const bioAdd=(d,n)=>{const x=P(d);x.setDate(x.getDate()+n);return iso(x)};
const bioMin=s=>{const m=String(s||"").match(/(\d{1,2}):(\d{2})/);return m?+m[1]*60+ +m[2]:0};
const bioHM=t=>t?t.slice(11,16):"";
let BIO={key:"",rows:[],users:[],busy:false,err:"",at:0,st:null,stAt:0};

/* ---------- punches: from the database (live) or the page (prototype) ---------- */
async function bioLoad(from,to,force){const key=from+"|"+to;if(!force&&BIO.key===key&&Date.now()-BIO.at<120000)return;if(BIO.busy)return;BIO.busy=true;await Promise.resolve();
 try{if(LIVE&&SYNC&&SYNC.sb){const{data,error}=await SYNC.sb.rpc("dme_bio_get",{p_from:from,p_to:to});if(error||!data||data.error)throw new Error(error?error.message:data?data.error:"no answer");BIO.rows=data.rows||[];BIO.users=data.users||[]}
  else{const end=bioAdd(to,2);BIO.rows=(DB.bioLocal||[]).filter(r=>r.t>=from&&r.t<end).sort((a,b)=>a.t<b.t?-1:1);BIO.users=DB.bioUsers||[]}
  BIO.key=key;BIO.at=Date.now();BIO.err=""}catch(e){BIO.err=String(e.message||e);BIO.key=key;BIO.at=Date.now()}finally{BIO.busy=false}
 /* redraw after the current drawing has finished (in the prototype the punches load at once) */
 setTimeout(()=>{if(route.v==="bio"||route.v==="pgt")render()},0)}
const bioHave=(from,to)=>{if(BIO.key===from+"|"+to&&!BIO.busy)return true;bioLoad(from,to);return false};
async function bioStatus(force){if(!LIVE||!SYNC||!SYNC.sb)return null;if(!force&&BIO.st&&Date.now()-BIO.stAt<120000)return BIO.st;BIO.stAt=Date.now();
 try{const{data}=await SYNC.sb.rpc("dme_bio_status");BIO.st=data&&!data.error?data:{error:(data&&data.error)||"none"}}catch(e){BIO.st={error:"none"}}
 if(route.v==="bio"||route.v==="settings")render();return BIO.st}

/* ---------- who is expected, and what the day shows ---------- */
const bioByNo=()=>{const m=new Map();DB.pgts.forEach(p=>{if(p.bioNo!=null&&String(p.bioNo).trim()!=="")m.set(String(p.bioNo).trim(),p)});return m};
function bioWhy(p,D){const c=CUR.get(p.id)||cur(p),cfg=bioCfg();
 if(bioHol().includes(D))return"Holiday";if(cfg.off.includes(P(D).getDay()))return"Weekly off";
 if(p.reg!=="Verified")return"Not verified";if(p.start&&p.start>D)return"Not started";
 if(c.departed&&(!c.statusDate||c.statusDate<=D))return c.status||"Left";if(c.pk==="pause")return"Training paused";
 const lv=DB.leaves.find(l=>l.pid===p.id&&l.start<=D&&l.end>=D);if(lv)return`${lv.type||""} leave`.trim();
 if(c.rotational&&c.rotStart&&D>=c.rotStart&&D<(c.preRet||c.ret||"9999"))return"On rotation";
 if(typeof trOf==="function"&&trOf(p.id).some(r=>r.out&&r.start<=D&&(!r.end||r.end>=D)))return"On rotation (post-IMM)";
 return null}
function bioDay(D){const cfg=bioCfg(),from=D+" "+cfg.day,to=bioAdd(D,1)+" "+cfg.day,by=new Map();
 BIO.rows.forEach(r=>{if(r.t>=from&&r.t<to){const k=String(r.u).trim();if(!by.has(k))by.set(k,[]);by.get(k).push(r.t)}});
 const M=bioByNo(),today=iso(TODAY),nowMin=new Date().getHours()*60+new Date().getMinutes(),late=bioMin(cfg.start)+(+cfg.grace||0);
 const P2=DB.pgts.filter(p=>p.reg==="Verified"&&(CUR.get(p.id)||{}).active!==false||(p.bioNo&&by.has(String(p.bioNo).trim())));
 const rows=P2.map(p=>{const k=p.bioNo!=null?String(p.bioNo).trim():"",T=(k&&by.get(k)||[]).sort(),first=T[0]||"",last=T.length>1?T[T.length-1]:"";
  const hrs=first&&last?Math.round((Date.parse(last.replace(" ","T"))-Date.parse(first.replace(" ","T")))/36e5*10)/10:null;const why=bioWhy(p,D),ex=bioEx().find(e=>e.pid===p.id&&e.date===D);
  let st,notes=[];
  if(why)st=first?"Came (not on duty)":"Not on duty";
  else if(ex)st="Excused";
  else if(!first)st=D===today&&nowMin<late?"Not in yet":"Absent";
  else{const fm=bioMin(first.slice(11));st=fm>late?"Late":"Present";if(st==="Late")notes.push(`${fm-bioMin(cfg.start)} min after ${cfg.start}`)}
  const done=D<today;if(first&&!why&&done){if(!last)notes.push("no out punch");else if(hrs<(+cfg.min||0))notes.push(`short day (${hrs} h)`)}
  if(!k&&!why)notes.push("no machine number");
  return{p,no:k,first,last,n:T.length,hrs,why,st,ex,notes}});
 const unl=[...by.entries()].filter(([k])=>!M.has(k)).map(([k,T])=>({u:k,n:T.length,first:T.sort()[0],name:((BIO.users||[]).find(x=>String(x.u)===k)||{}).n||""}));
 return{rows,unl}}
const BIO_PILL={Present:"p-ric",Late:"p-pause",Absent:"p-bad",Excused:"p-done","Not in yet":"p-pend","Not on duty":"p-done","Came (not on duty)":"p-rot"};

/* ---------- the page ---------- */
UI.bioD=UI.bioD||iso(TODAY);UI.bioView=UI.bioView||"day";UI.bioF=UI.bioF||"All";UI.bioSp=UI.bioSp||"";UI.bioQ=UI.bioQ||"";UI.bioM=UI.bioM||iso(TODAY).slice(0,7);
function bioBridgeLine(){if(!LIVE)return`<div class="flag info" style="margin:0">Prototype: punches come from a machine file you upload here. In the live app the office computer sends them by itself.</div>`;
 const s=BIO.st;if(!s){bioStatus();return""}if(s.error)return`<div class="flag" style="margin:0">Fingerprint attendance is not set up in the database yet: run <b>12_biometric.sql</b> in Supabase.</div>`;
 const k=(s.keys||[]).filter(x=>!x.off),seen=k.map(x=>x.seen).filter(Boolean).sort().pop();
 if(!k.length)return`<div class="flag" style="margin:0">The office computer is not set up to send punches yet. ${isAdmin()?`<a href="#settings" data-bio-set="1">Set it up in Settings → Biometric attendance</a>.`:"Ask an Admin to set it up in Settings → Biometric attendance."}</div>`;
 const ago=seen?Math.round((Date.now()-Date.parse(seen))/60000):null,old=ago==null||ago>30;
 return`<div class="flag ${old?"":"ok"}" style="margin:0;${old?"":"background:var(--ok-soft);color:var(--ok)"}">${seen?`Machine last sent punches ${ago<1?"just now":ago<60?ago+" min ago":fdt(seen)}`:"The office computer has not sent anything yet"} · ${(s.today||0)} punches today.${old?" Check that the office computer is on and the bridge window is open.":""}</div>`}
function vBio(){const can=!isViewer(),cfg=bioCfg();
 const head=`<div class="head"><div><h2>PGT attendance</h2><p>From the fingerprint machine. A day runs from ${cfg.day} to ${cfg.day}; duty starts ${cfg.start}, late after ${cfg.grace} minutes.</p></div>
 <div class="actions">${xbtn("bio")}${can?`<label class="btn" style="cursor:pointer">Upload machine file<input type="file" id="bio-file" accept=".dat,.txt,.csv,.xls,.xlsx" hidden></label><button class="btn" data-act="bio-nos">Machine numbers</button>`:""}</div></div>`;
 const bar=`<div class="panel" style="display:grid;gap:10px">${bioBridgeLine()}<div class="toolbar" style="flex-wrap:wrap;gap:8px"><div class="chips">${[["day","Day"],["month","Month"]].map(([k,l])=>`<button class="chip" data-bioview="${k}" aria-pressed="${UI.bioView===k}">${l}</button>`).join("")}</div>
  ${UI.bioView==="day"?`<button class="btn small" data-bio-step="-1" aria-label="Previous day">‹</button><input type="date" id="bio-d" value="${UI.bioD}"><button class="btn small" data-bio-step="1" aria-label="Next day">›</button><button class="btn small" data-bio-step="0">Today</button>`:`<input type="month" id="bio-m" value="${UI.bioM}">`}
  <select id="bio-sp" aria-label="Specialty"><option value="">All specialties</option>${specNames(1).map(s=>`<option ${UI.bioSp===s?"selected":""}>${esc(s)}</option>`).join("")}</select><input type="search" id="bio-q" placeholder="Find a PGT" value="${esc(UI.bioQ)}" style="min-width:150px"></div></div>`;
 return head+bar+(UI.bioView==="month"?bioMonthHtml():bioDayHtml())}
const bioMatch=p=>(!UI.bioSp||p.spec===UI.bioSp)&&(!UI.bioQ||(p.name+" "+(p.bioNo||"")).toLowerCase().includes(UI.bioQ.toLowerCase()));
function bioDayHtml(){const D=UI.bioD;if(!bioHave(D,D))return`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const{rows,unl}=bioDay(D),can=!isViewer(),R=rows.filter(r=>bioMatch(r.p));
 const cnt=k=>R.filter(r=>k==="Expected"?!r.why:k==="Not on duty"?!!r.why:k==="Present"?(r.st==="Present"||r.st==="Late"):r.st===k).length;
 const KS=["Expected","Present","Late","Absent","Excused","Not on duty"],F=UI.bioF;
 const show=R.filter(r=>F==="All"||(F==="Not on duty"?!!r.why:F==="Present"?(r.st==="Present"||r.st==="Late"):r.st===F)).sort((a,b)=>(a.why?1:0)-(b.why?1:0)||specIdx(a.p.spec)-specIdx(b.p.spec)||a.p.name.localeCompare(b.p.name));
 const off=bioHol().includes(D)?"Holiday":bioCfg().off.includes(P(D).getDay())?"Weekly off":"";
 return`${BIO.err?`<div class="flag">${esc(BIO.err)}</div>`:""}
 <div class="panel" style="display:grid;gap:10px"><div class="head"><h3 style="margin:0">${P(D).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}${off?` · <span class="pill p-done">${off}</span>`:""}</h3>${can?`<button class="btn small" data-act="bio-hol">${bioHol().includes(D)?"Not a holiday":"Mark as holiday"}</button>`:""}</div>
  <div class="chips">${["All",...KS].map(k=>`<button class="chip" data-biof="${k}" aria-pressed="${F===k}">${k}${k==="All"?"":`<span class="c">${cnt(k)}</span>`}</button>`).join("")}</div>
  <div class="tblwrap"><table><thead><tr><th>No.</th><th>PGT</th><th>In</th><th>Out</th><th class="num">Hours</th><th>Status</th>${can?"<th></th>":""}</tr></thead><tbody>
  ${show.map(r=>`<tr><td class="code">${esc(r.no||"—")}</td><td><a href="#pgt-${r.p.id}">Dr. ${esc(r.p.name)}</a><div class="subt">${esc(r.p.spec)} · ${esc(r.p.program||"")}</div></td><td>${bioHM(r.first)||"—"}</td><td>${bioHM(r.last)||"—"}</td><td class="num">${r.hrs!=null?r.hrs:"—"}</td>
   <td><span class="pill ${BIO_PILL[r.st]||"p-done"}">${esc(r.st)}</span>${r.why?`<div class="subt">${esc(r.why)}</div>`:""}${r.ex?`<div class="subt">${esc(r.ex.why)}${r.ex.note?": "+esc(r.ex.note):""}</div>`:""}${r.notes.length?`<div class="subt">${esc(r.notes.join(" · "))}</div>`:""}</td>
   ${can?`<td>${r.ex?`<button class="btn small" data-act="bio-unex" data-id="${r.p.id}">Undo excuse</button>`:!r.why&&(r.st==="Absent"||r.st==="Late"||r.notes.length)?`<button class="btn small" data-act="bio-ex" data-id="${r.p.id}">Excuse</button>`:""}</td>`:""}</tr>`).join("")||`<tr><td colspan="7" class="subt">Nobody here.</td></tr>`}</tbody></table></div></div>
 ${unl.length?`<div class="panel" style="display:grid;gap:8px"><h3 style="margin:0">Machine numbers not linked to a PGT · ${unl.length}</h3><p class="subt" style="margin:0">They punched on this day. Link each number to the PGT enrolled under it.</p>
  <div class="tblwrap"><table><thead><tr><th>No.</th><th>Name on the machine</th><th>First punch</th><th class="num">Punches</th>${can?"<th></th>":""}</tr></thead><tbody>${unl.map(x=>`<tr><td class="code">${esc(x.u)}</td><td>${esc(x.name||"—")}</td><td>${bioHM(x.first)}</td><td class="num">${x.n}</td>${can?`<td><button class="btn small" data-act="bio-link" data-u="${esc(x.u)}" data-n="${esc(x.name||"")}">Link to a PGT</button></td>`:""}</tr>`).join("")}</tbody></table></div></div>`:""}`}
/* attendance %: days present out of duty days, excused days left out */
const bioPct=o=>{const d=o.exp-o.exc;return d>0?Math.round(o.pres/d*100):null};
function bioMonthRows(m){const from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0)),to=last<iso(TODAY)?last:iso(TODAY),out=new Map();
 for(let D=from;D<=to;D=bioAdd(D,1)){bioDay(D).rows.forEach(r=>{if(!out.has(r.p.id))out.set(r.p.id,{p:r.p,no:r.no,exp:0,pres:0,late:0,abs:0,exc:0,hrs:0,nh:0});const o=out.get(r.p.id);
  if(r.why)return;o.exp++;if(r.st==="Present"||r.st==="Late"){o.pres++;if(r.hrs!=null){o.hrs+=r.hrs;o.nh++}}if(r.st==="Late")o.late++;if(r.st==="Absent")o.abs++;if(r.st==="Excused")o.exc++})}
 return[...out.values()].filter(o=>o.exp||o.pres)}
function bioMonthHtml(){const m=UI.bioM,from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0));if(!bioHave(from,last))return`<div class="panel"><p class="subt" style="margin:0">${BIO.err?esc(BIO.err):"Loading punches…"}</p></div>`;
 const R=bioMonthRows(m).filter(o=>bioMatch(o.p)).sort((a,b)=>b.abs-a.abs||b.late-a.late||a.p.name.localeCompare(b.p.name));
 return`<div class="panel" style="display:grid;gap:10px"><h3 style="margin:0">${P(from).toLocaleDateString("en-GB",{month:"long",year:"numeric"})}${last>iso(TODAY)?" · so far":""}</h3>
 <div class="tblwrap"><table><thead><tr><th>No.</th><th>PGT</th><th class="num">Duty days</th><th class="num">Present</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Excused</th><th class="num">Attendance</th><th class="num">Average hours</th></tr></thead><tbody>
 ${R.map(o=>`<tr><td class="code">${esc(o.no||"—")}</td><td><a href="#pgt-${o.p.id}">Dr. ${esc(o.p.name)}</a><div class="subt">${esc(o.p.spec)}</div></td><td class="num">${o.exp}</td><td class="num">${o.pres}</td><td class="num">${o.late?`<b class="d-amber">${o.late}</b>`:0}</td><td class="num">${o.abs?`<b class="d-red">${o.abs}</b>`:0}</td><td class="num">${o.exc}</td><td class="num">${bioPct(o)!=null?`<b class="${bioPct(o)<75?"d-red":""}">${bioPct(o)}%</b>`:"—"}</td><td class="num">${o.nh?Math.round(o.hrs/o.nh*10)/10:"—"}</td></tr>`).join("")||`<tr><td colspan="9" class="subt">Nobody here.</td></tr>`}</tbody></table></div></div>`}
EXPORTS.bio=()=>{if(UI.bioView==="month"){const R=bioMonthRows(UI.bioM).filter(o=>bioMatch(o.p));return{file:`PGT attendance ${UI.bioM}`,sheets:[sheetFrom("Month",R.map(o=>({"Machine no.":o.no,"Name":"Dr. "+o.p.name,"Specialty":o.p.spec,"Programme":o.p.program,"Duty days":o.exp,"Present":o.pres,"Late":o.late,"Absent":o.abs,"Excused":o.exc,"Attendance %":bioPct(o)??"","Average hours":o.nh?Math.round(o.hrs/o.nh*10)/10:""})))]}}
 const{rows}=bioDay(UI.bioD);return{file:`PGT attendance ${UI.bioD}`,sheets:[sheetFrom(UI.bioD,rows.filter(r=>bioMatch(r.p)).map(r=>({"Machine no.":r.no,"Name":"Dr. "+r.p.name,"Specialty":r.p.spec,"Programme":r.p.program,"In":bioHM(r.first),"Out":bioHM(r.last),"Hours":r.hrs??"","Status":r.st,"Reason":r.why||(r.ex?r.ex.why+(r.ex.note?": "+r.ex.note:""):""),"Notes":r.notes.join("; ")})))]}};

/* ---------- page controls ---------- */
document.addEventListener("click",e=>{const t=e.target.closest("[data-bioview],[data-biof],[data-bio-step],[data-act^='bio-'],[data-bio-set]");if(!t||!DB)return;
 if(t.dataset.bioSet){UI.setTab="bio";return}
 if(t.dataset.bioview){UI.bioView=t.dataset.bioview;render();return}
 if(t.dataset.biof){UI.bioF=t.dataset.biof;render();return}
 if(t.dataset.bioStep!=null){const n=+t.dataset.bioStep;UI.bioD=n===0?iso(TODAY):bioAdd(UI.bioD,n);render();return}
 const a=t.dataset.act;
 if(a==="bio-nos")return isViewer()?null:sheetBioNos();
 if(isViewer())return;
 if(a==="bio-ex"){const p=DB.pgts.find(x=>x.id===t.dataset.id);if(p)sheetBioEx(p,UI.bioD);return}
 if(a==="bio-unex"){const D=UI.bioD;DB.bioex=bioEx().filter(x=>!(x.pid===t.dataset.id&&x.date===D));const p=DB.pgts.find(x=>x.id===t.dataset.id);log(`Attendance: excuse removed for Dr. ${p?p.name:"?"} on ${fd(D)}`,"bio");persist();render();return}
 if(a==="bio-hol"){const D=UI.bioD,h=bioHol().slice(),i=h.indexOf(D);if(i<0)h.push(D);else h.splice(i,1);DB.settings.bioHol=h.sort();log(`Attendance: ${fd(D)} ${i<0?"marked as a holiday":"is not a holiday"}`,"bio");persist();render();return}
 if(a==="bio-link")return sheetBioLink(t.dataset.u,t.dataset.n)});
document.addEventListener("change",e=>{const t=e.target;if(!DB)return;
 if(t.id==="bio-d"&&t.value){UI.bioD=t.value;render()}else if(t.id==="bio-m"&&t.value){UI.bioM=t.value;render()}else if(t.id==="bio-sp"){UI.bioSp=t.value;render()}
 else if(t.id==="bio-file"&&t.files&&t.files[0]){const f=t.files[0];t.value="";bioUpload(f)}});
document.addEventListener("input",e=>{if(e.target.id!=="bio-q")return;UI.bioQ=e.target.value;const pos=e.target.selectionStart;render();const n=document.getElementById("bio-q");if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}}});
setInterval(()=>{if(route.v==="bio"&&LIVE&&document.visibilityState==="visible"){BIO.at=0;bioStatus(true);render()}},120000);

/* ---------- excuse a day ---------- */
function sheetBioEx(p,D){openSheet(`Excuse · Dr. ${p.name}`,`<p class="subt" style="margin:0">${fd(D)}. The day is then not counted as absent or late.</p>
 <label class="f">Reason<select name="why">${opt(BIO_EXW,BIO_EXW[0])}</select></label><label class="f">Note <span class="h">optional</span><input name="note" placeholder="e.g. exam duty, office order no."></label>`,()=>{
  bioEx().push({id:uid("BX"),pid:p.id,date:D,why:fv("why"),note:fv("note"),by:ME,at:new Date().toISOString()});log(`Attendance: Dr. ${p.name} excused on ${fd(D)} (${fv("why")})`,"pgt-"+p.id);toast("Excused");return true},"Excuse")}

/* ---------- machine numbers ---------- */
function bioPgts(){return DB.pgts.filter(p=>p.reg==="Verified"&&(CUR.get(p.id)||{}).active!==false).sort((a,b)=>specIdx(a.spec)-specIdx(b.spec)||a.name.localeCompare(b.name))}
function sheetBioNos(){const L=bioPgts();
 openSheet("Machine numbers",`<p class="subt" style="margin:0">Each PGT's number is the <b>User ID</b> they are enrolled under on the fingerprint machine. Give numbers here, print the list, and enrol each PGT on the machine with that number (two fingers each).</p>
 <div class="actions" style="justify-content:flex-start"><button type="button" class="btn small" data-act="bion-fill">Give numbers to those without one</button><button type="button" class="btn small" data-act="bion-print">Print the enrolment list</button></div>
 <div class="tblwrap"><table><thead><tr><th>PGT</th><th>No.</th></tr></thead><tbody>${L.map(p=>`<tr><td>Dr. ${esc(p.name)}<div class="subt">${esc(p.spec)} · ${esc(p.program||"")}</div></td><td><input data-bion="${p.id}" value="${esc(p.bioNo??"")}" inputmode="numeric" style="width:86px" aria-label="Machine number for Dr. ${esc(p.name)}"></td></tr>`).join("")}</tbody></table></div>`,()=>{
  const ins=[...document.querySelectorAll("#sheetform [data-bion]")],seen=new Map();
  for(const i of ins){const v=i.value.trim();if(v&&!/^[0-9]{1,9}$/.test(v))return fail(`Numbers only: "${v}".`);if(v){if(seen.has(v))return fail(`Number ${v} is given twice.`);seen.set(v,i.dataset.bion)}}
  let n=0;ins.forEach(i=>{const p=DB.pgts.find(x=>x.id===i.dataset.bion),v=i.value.trim();if(!p)return;const old=p.bioNo!=null?String(p.bioNo):"";if(old!==v){if(v)p.bioNo=v;else delete p.bioNo;n++}});
  const clash=DB.pgts.find(p=>p.bioNo&&seen.has(String(p.bioNo))&&seen.get(String(p.bioNo))!==p.id&&!ins.some(i=>i.dataset.bion===p.id));if(clash)return fail(`Number ${clash.bioNo} already belongs to Dr. ${clash.name}.`);
  if(n)log(`Attendance: machine numbers changed for ${n} PGT${n>1?"s":""}`,"bio");toast(n?"Machine numbers saved":"No changes");return true},"Save numbers")}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="bion-fill"],[data-act="bion-print"]');if(!b)return;const ins=[...document.querySelectorAll("#sheetform [data-bion]")];
 if(b.dataset.act==="bion-fill"){const used=new Set([...DB.pgts.map(p=>p.bioNo).filter(Boolean).map(String),...ins.map(i=>i.value.trim()).filter(Boolean)]);let n=1;ins.forEach(i=>{if(i.value.trim())return;while(used.has(String(n)))n++;i.value=String(n);used.add(String(n))});toast("Numbers filled in. Press Save numbers.");return}
 const rows=ins.map(i=>{const p=DB.pgts.find(x=>x.id===i.dataset.bion);return[i.value.trim(),p]}).filter(([v])=>v).sort((a,b)=>+a[0]-+b[0]);
 const w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
 w.document.write(`<!doctype html><meta charset="utf-8"><title>Fingerprint enrolment list</title><style>body{font:13px Arial,sans-serif;margin:24px}h1{font-size:18px;margin:0}p{margin:4px 0 14px;color:#444}table{border-collapse:collapse;width:100%}th,td{border:1px solid #333;padding:5px 7px;text-align:left}th{background:#eee}td.n{text-align:center;font-weight:700;width:70px}td.t{width:110px}</style>
  <h1>Rawalpindi Institute of Cardiology · DME&amp;T · Fingerprint enrolment list</h1><p>Enrol each PGT on the machine under this User ID, two fingers each. Printed ${fd(iso(TODAY))}.</p>
  <table><tr><th>User ID</th><th>Name</th><th>Specialty</th><th>Programme</th><th>Enrolled (tick)</th></tr>${rows.map(([v,p])=>`<tr><td class="n">${esc(v)}</td><td>Dr. ${esc(p.name)}</td><td>${esc(p.spec)}</td><td>${esc(p.program||"")}</td><td class="t"></td></tr>`).join("")}</table><script>print()<\/script>`);w.document.close()});
function sheetBioLink(u,name){const L=bioPgts().filter(p=>!p.bioNo);
 openSheet(`Link machine number ${u}`,`<p class="subt" style="margin:0">${name?`Name on the machine: <b>${esc(name)}</b>. `:""}Choose the PGT enrolled under number ${esc(u)}.</p>
 <label class="f">PGT<input name="pgt" list="bio-pl" placeholder="Type a name" autocomplete="off"></label><datalist id="bio-pl">${L.map(p=>`<option value="Dr. ${esc(p.name)} · ${esc(p.spec)}">`).join("")}</datalist>`,()=>{
  const v=fv("pgt"),p=L.find(x=>`Dr. ${x.name} · ${x.spec}`===v);if(!p)return fail("Pick the PGT from the list (only PGTs without a number are listed).");
  p.bioNo=String(u);log(`Attendance: machine number ${u} linked to Dr. ${p.name}`,"pgt-"+p.id);toast("Linked");return true},"Link")}

/* ---------- a machine file (USB stick) ---------- */
function bioParse(text){const out=[];String(text||"").split(/\r?\n/).forEach(line=>{const s=line.trim();if(!s)return;
 let m=s.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/),t=null;
 if(m)t=`${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")} ${m[4].padStart(2,"0")}:${m[5]}:${m[6]||"00"}`;
 else{m=s.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);if(m)t=`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")} ${m[4].padStart(2,"0")}:${m[5]}:${m[6]||"00"}`}
 if(!t)return;const before=s.slice(0,s.indexOf(m[0])),ids=before.split(/[\t,;\s]+/).filter(x=>/^[0-9A-Za-z]{1,24}$/.test(x)&&!/^\d{4}$/.test(x)&&!/^(id|no|name|user)$/i.test(x));
 const u=ids.find(x=>/^\d+$/.test(x))||ids[0];if(!u)return;const rest=s.slice(s.indexOf(m[0])+m[0].length).trim().split(/[\t,;\s]+/);out.push({u:String(+u||u),t,s:/^\d{1,3}$/.test(rest[0]||"")?+rest[0]:0,v:/^\d{1,3}$/.test(rest[1]||"")?+rest[1]:0})});
 return out}
async function bioUpload(f){if(f.size>20*1024*1024){toast("The file is larger than 20 MB");return}let text="";
 try{if(/\.xlsx?$/i.test(f.name)){if(!window.XLSX){toast("The Excel reader did not load. Reload the page.");return}const wb=XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:true});text=wb.SheetNames.map(n=>XLSX.utils.sheet_to_csv(wb.Sheets[n],{dateNF:"yyyy-mm-dd hh:mm:ss"})).join("\n")}else text=await f.text()}catch(e){toast("The file could not be read");return}
 const rows=bioParse(text);if(!rows.length){toast("No punches found in this file. Use the attendance file from the machine (e.g. 1_attlog.dat).");return}
 let added=0;
 if(LIVE&&SYNC&&SYNC.sb){toast(`Sending ${rows.length} punches…`);for(let i=0;i<rows.length;i+=5000){const{data,error}=await SYNC.sb.rpc("dme_bio_import",{p_sn:"usb",p_rows:rows.slice(i,i+5000)});if(error||!data||data.error){toast("The punches could not be saved: "+(error?error.message:data?data.error:"no answer"));return}added+=data.added||0}}
 else{DB.bioLocal=DB.bioLocal||[];const have=new Set(DB.bioLocal.map(r=>r.u+"|"+r.t));rows.forEach(r=>{const k=r.u+"|"+r.t;if(!have.has(k)){have.add(k);DB.bioLocal.push({...r,sn:"usb"});added++}});persist()}
 log(`Attendance: machine file uploaded (${rows.length} punches, ${added} new)`,"bio");toast(`${rows.length} punches read, ${added} new`);BIO.at=0;BIO.key="";const ds=rows.map(r=>r.t.slice(0,10)).sort();if(route.v==="bio"&&UI.bioView==="day"&&!rows.some(r=>r.t.startsWith(UI.bioD)))UI.bioD=ds[ds.length-1];render()}

/* ---------- the PGT's profile ---------- */
function bioProfileHtml(p){const can=!isViewer(),m=iso(TODAY).slice(0,7),from=m+"-01",to=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()+1,0));let s="";
 if(p.bioNo&&bioHave(from,to)){const o=bioMonthRows(m).find(x=>x.p.id===p.id);s=o?`This month so far: <b>${o.pres}</b> of ${o.exp} duty days present · ${o.late} late · <b>${o.abs}</b> absent${o.exc?` · ${o.exc} excused`:""}.`:"No duty days this month yet."}
 return`<div class="panel" id="pgt-bio"><h3>Fingerprint attendance</h3><p style="margin:0">Machine number: <b>${p.bioNo?esc(p.bioNo):"not given"}</b>${can?` <button class="btn link" data-act="bio-one" data-id="${p.id}">${p.bioNo?"Change":"Give a number"}</button>`:""}</p>
  ${s?`<p style="margin:6px 0 0">${s}</p>`:p.bioNo?`<p class="subt" style="margin:6px 0 0">Loading…</p>`:""}<p style="margin:6px 0 0"><a href="#bio" data-bio-who="${esc(p.name)}">Open PGT attendance</a></p></div>`}
{const _v=vPgt;vPgt=function(){const h=_v(),p=DB.pgts.find(x=>x.id===route.id);if(!p||p.reg!=="Verified"||h.includes('id="pgt-bio"'))return h;const a='<div class="panel"><h3>Personal</h3>';return h.includes(a)?h.replace(a,bioProfileHtml(p)+a):h+bioProfileHtml(p)}}
document.addEventListener("click",e=>{const w=e.target.closest("[data-bio-who]");if(w){UI.bioQ=w.dataset.bioWho;UI.bioView="month";return}
 const b=e.target.closest('[data-act="bio-one"]');if(!b||isViewer())return;const p=DB.pgts.find(x=>x.id===b.dataset.id);if(!p)return;
 openSheet(`Machine number · Dr. ${p.name}`,`<label class="f">Machine number <span class="h">the User ID on the fingerprint machine</span><input name="no" value="${esc(p.bioNo??"")}" inputmode="numeric"></label>`,()=>{const v=fv("no");if(v&&!/^[0-9]{1,9}$/.test(v))return fail("Numbers only.");
  const o=v&&DB.pgts.find(x=>x!==p&&String(x.bioNo||"")===v);if(o)return fail(`Number ${v} already belongs to Dr. ${o.name}.`);if(v)p.bioNo=v;else delete p.bioNo;log(`Attendance: machine number for Dr. ${p.name}: ${v||"removed"}`,"pgt-"+p.id);toast("Saved");return true})});

/* ---------- Settings → Biometric attendance ---------- */
UI.bioNewKey=UI.bioNewKey||null;
function bioSetPanel(){const c=bioCfg(),can=!isViewer(),adm=isAdmin(),D=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],s=BIO.st;if(LIVE&&!s)bioStatus();
 const keys=s&&!s.error?(s.keys||[]):[];
 return`<div class="panel" id="set-bio" style="display:grid;gap:12px"><h3 style="margin:0">Fingerprint attendance</h3>
 <p class="subt" style="margin:0">Rules for PGT attendance from the fingerprint machine. Changes apply to every day shown, past days too.</p>
 <div class="formgrid3"><label class="f">Duty starts<input type="time" data-bioset="start" value="${esc(c.start)}" ${can?"":"disabled"}></label><label class="f">Late after (minutes)<input type="number" min="0" max="180" data-bioset="grace" value="${esc(c.grace)}" ${can?"":"disabled"}></label><label class="f">Full day: at least (hours)<input type="number" min="0" max="24" step="0.5" data-bioset="min" value="${esc(c.min)}" ${can?"":"disabled"}></label></div>
 <div class="formgrid3"><label class="f">A day runs from <span class="h">for night duty</span><input type="time" data-bioset="day" value="${esc(c.day)}" ${can?"":"disabled"}></label></div>
 <div class="f"><span style="font-weight:600">Weekly off days for PGTs</span><div style="display:flex;flex-wrap:wrap;gap:4px 14px">${D.map((d,i)=>`<label class="check2"><input type="checkbox" data-biooff="${i}" ${c.off.includes(i)?"checked":""} ${can?"":"disabled"}> ${d}</label>`).join("")}</div></div>
 <p class="subt" style="margin:0">Holidays: mark them on the PGT attendance page (${bioHol().length} marked).</p>
 <h3 style="margin:6px 0 0">The office computer that sends punches</h3>
 ${!LIVE?`<p class="subt" style="margin:0">Works in the live app.</p>`:s&&s.error?`<div class="flag">Run <b>12_biometric.sql</b> in Supabase first.</div>`:`
  ${keys.length?`<div class="tblwrap"><table><thead><tr><th>Computer</th><th>Last sent</th><th>Machine</th>${adm?"<th></th>":""}</tr></thead><tbody>${keys.map(k=>`<tr><td>${esc(k.label||"")}${k.off?' <span class="pill p-done">switched off</span>':""}<div class="subt">made ${fd(dDay(k.created))}${k.by?" by "+esc(k.by):""}</div></td><td>${k.seen?fdt(k.seen):"never"}</td><td class="subt">${esc((k.info&&k.info.ip)||"")}${k.sn?" · "+esc(k.sn):""}${k.info&&k.info.stored!=null?` · ${k.info.stored} stored`:""}${k.info&&k.info.drift!=null?` · clock ${k.info.drift} s out`:""}</td>${adm?`<td>${k.off?"":`<button class="btn small" data-act="biok-off" data-id="${k.id}">Switch off</button>`}</td>`:""}</tr>`).join("")}</tbody></table></div>`:`<p style="margin:0">No office computer set up yet.</p>`}
  ${UI.bioNewKey?bioKeyBox():adm?`<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="biok-new">Set up an office computer</button></div>`:`<p class="subt" style="margin:0">An Admin sets this up.</p>`}`}
 </div>`}
function bioKeyBox(){const k=UI.bioNewKey,base=(typeof pubBase==="function"?pubBase():location.origin+location.pathname).replace(/[^/]*$/,"").replace(/\?.*$/,"");
 return`<div class="flag info" style="display:grid;gap:10px"><b>Bridge key made. It is shown only now.</b>
  <ol style="margin:0;padding-left:18px;display:grid;gap:6px">
   <li>On the machine: Menu → Comm. → Ethernet. Give it a fixed IP address (ask hospital IT for one), and note it. Leave the port at 4370.</li>
   <li>Enter that IP address here, then download the three files into one folder (e.g. C:\\DME-bridge) on an office computer that stays on and is on the same network:<div class="toolbar" style="margin-top:6px;flex-wrap:wrap"><input id="biok-ip" placeholder="Machine IP, e.g. 192.168.1.201" value="${esc(k.ip||"")}" style="min-width:200px"><button class="btn small primary" data-act="biok-conf">1. Settings file</button><a class="btn small" href="${esc(base)}dme-bridge.py" download>2. Bridge program</a><a class="btn small" href="${esc(base)}dme-bridge-start.bat" download>3. Start file</a></div></li>
   <li>On that computer install Python 3 from python.org (tick "Add Python to PATH"). Then open Command Prompt and type: <code>py -m pip install pyzk</code></li>
   <li>In the folder, check it: <code>py dme-bridge.py --test</code>. It should say "everything is ready".</li>
   <li>Double-click <b>dme-bridge-start.bat</b>, and put a shortcut to it in the Startup folder (Windows key + R, type <code>shell:startup</code>) so it starts with the computer.</li></ol>
  <div><button class="btn small" data-act="biok-done">Done: hide the key</button></div></div>`}
document.addEventListener("change",e=>{const t=e.target;if(!DB||isViewer())return;
 if(t.dataset&&t.dataset.bioset){const c={...((DB.settings&&DB.settings.bio)||{})},k=t.dataset.bioset;let v=t.value;if(k==="grace"||k==="min"){v=+v;if(isNaN(v)||v<0){toast("Enter a number");return}}if(!v&&v!==0)return;c[k]=v;DB.settings.bio=c;log(`Attendance rule: ${k==="start"?"duty starts":k==="grace"?"late after (minutes)":k==="min"?"full day (hours)":"day runs from"} ${v}`,"bio");persist();toast("Saved");render();return}
 if(t.dataset&&t.dataset.biooff!=null){const c={...((DB.settings&&DB.settings.bio)||{})},off=new Set(bioCfg().off),i=+t.dataset.biooff;if(t.checked)off.add(i);else off.delete(i);c.off=[...off].sort();DB.settings.bio=c;log("Attendance rule: weekly off days changed","bio");persist();render()}});
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act^="biok-"]');if(!b||!DB||!isAdmin())return;const a=b.dataset.act;
 if(a==="biok-new"){if(!LIVE||!SYNC||!SYNC.sb)return;const label=prompt("A name for the office computer","DME&T office computer");if(label===null)return;
  const{data,error}=await SYNC.sb.rpc("dme_bio_key_new",{p_label:label});if(error||!data||data.error){toast("Could not make a key: "+(error?error.message:data?data.error:""));return}
  UI.bioNewKey={key:data.key,label,ip:""};log(`Attendance: bridge key made for "${label}"`,"bio");BIO.st=null;render();return}
 if(a==="biok-conf"){const k=UI.bioNewKey;if(!k)return;const ip=(document.getElementById("biok-ip")||{}).value||"";if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip.trim())){toast("Enter the machine's IP address, e.g. 192.168.1.201");return}k.ip=ip.trim();
  const conf={device_ip:k.ip,device_port:4370,device_password:0,app_url:SUPA.url,app_key:SUPA.anonKey,bridge_key:k.key,every_minutes:5,sync_clock:true,label:k.label};
  await (DL||BROWSER_DL).save({filename:"dme-bridge.json",data:new Blob([JSON.stringify(conf,null,2)],{type:"application/json"})});return}
 if(a==="biok-done"){UI.bioNewKey=null;render();return}
 if(a==="biok-off"){if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again to switch off";return}const{data,error}=await SYNC.sb.rpc("dme_bio_key_off",{p_id:+b.dataset.id});if(error||!data||data.error){toast("Could not switch it off");return}log("Attendance: a bridge key switched off","bio");BIO.st=null;bioStatus(true)}});
{const _p=stRotOffPanel;stRotOffPanel=function(){return _p()+bioSetPanel()}}
if(!ST_GROUPS.some(g=>g[0]==="bio"))ST_GROUPS.push(["bio","Biometric attendance","Fingerprint machine: duty start, late, full day, off days; the office computer that sends punches.",["set-bio"]]);

/* ---------- menu, health check ---------- */
{const i=NAVG.findIndex(n=>n[1]==="leaves");if(i>=0&&!NAVG.some(n=>n[1]==="bio"))NAVG.splice(i+1,0,[NAVG[i][0],"bio","PGT attendance"])}
if(typeof NAV_ICON==="object"&&NAV_ICON)NAV_ICON.bio=NAV_ICON.leaves||NAV_ICON.status||"";
if(typeof HC_LIST==="object"&&HC_LIST)HC_LIST.bio="vBio";
