
/* =====================================================================
   P67 · HEALTH CHECK, PROBLEMS LOG, STORAGE USAGE (Settings → Data and backup)
   1. Problems log: every "Part of this page could not be shown" and any
      other error in the app's own code is saved (collection "errs"; one
      record per page and reason, with a count), so it can be seen and
      fixed without screenshots. Viewers keep theirs on the device.
   2. Health check: opens every record and page in the background and
      lists any that would fail, each with Open. Failures also go to the
      problems log.
   3. Storage usage: database and uploaded files against the free-plan
      limits (dme_usage(), 09_usage.sql), what takes the space, and a
      warning on the dashboard at 80%.
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("errs"))ARR_COLLS.push("errs");
const ERR_LK="dme-errs-local";
const errHash=s=>{let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))|0;return"E"+(h>>>0).toString(36)};
const errList=()=>{const a=(DB&&Array.isArray(DB.errs))?DB.errs:[];let l=[];try{l=lsGet(ERR_LK,[])}catch(e){}return a.concat(l.filter(x=>!a.some(y=>y.key===x.key)))};
function errLog(page,why,stack,kind){try{if(!DB)return;why=String(why||"Unknown error").slice(0,300);page=String(page||location.hash||"#overview").slice(0,80);
 const key=errHash(page.replace(/-\w+$/,"-*")+"|"+why),now=new Date().toISOString(),who=(typeof ME!=="undefined"&&ME)||"";
 const upd=r=>{r.n=(r.n||1)+1;r.last=now;r.page=page;if(who&&!(r.by||[]).includes(who))r.by=[...(r.by||[]),who].slice(-5);delete r.fixed};
 if(typeof isViewer==="function"&&isViewer()){const L=lsGet(ERR_LK,[]);const r=L.find(x=>x.key===key);if(r)upd(r);else L.unshift({id:key,key,page,why,stack:String(stack||"").slice(0,400),kind:kind||"Page",first:now,last:now,n:1,by:who?[who]:[],build:typeof APP_BUILD!=="undefined"?APP_BUILD:""});lsSet(ERR_LK,L.slice(0,100));return}
 DB.errs=DB.errs||[];let r=DB.errs.find(x=>x.key===key);
 if(r){if(Date.now()-Date.parse(r.last||0)<10*60000&&!r.fixed)return;upd(r)}
 else{if(DB.errs.length>=200)DB.errs.sort((a,b)=>(a.last<b.last?-1:1)).shift();DB.errs.push({id:key,key,page,why,stack:String(stack||"").slice(0,400),kind:kind||"Page",first:now,last:now,n:1,by:who?[who]:[],build:typeof APP_BUILD!=="undefined"?APP_BUILD:""})}
 setTimeout(()=>{try{persist()}catch(e){}},0)}catch(e){}}
{const _ps=pageSafe;pageSafe=function(err){const r=_ps.apply(this,arguments);errLog(location.hash,(err&&err.message)||err,err&&err.stack,"Page");return r}}
/* other errors in the app's own code (not a library that failed to load, not the network) */
window.addEventListener("error",e=>{if(!e||!e.error)return;const f=String(e.filename||"");if(f&&f.split("#")[0]!==location.href.split("#")[0])return;if(/Script error|ResizeObserver/.test(e.message||""))return;errLog(location.hash,e.message,e.error&&e.error.stack,"Action")});
window.addEventListener("unhandledrejection",e=>{const r=e&&e.reason;if(!r||!(r instanceof Error))return;if(/fetch|network|Load failed|Failed to fetch|NetworkError/i.test(r.message||""))return;errLog(location.hash,r.message,r.stack,"Action")});

/* ---------- 2. health check ---------- */
const HC_LIST={overview:"vOverview",pgts:"vPgts",verify:"vVerify",datacheck:"vDataCheck",leaves:"vLeaves",exits:"vExits",rotating:"vRotating",observers:"vObservers",status:"vStatus",accr:"vAccr",faculty:"vFaculty",supervisors:"vSupervisors",credentials:"vCreds",calendar:"vCalendar",workshops:"vWorkshops",exams:"vExams",orientation:"vOrients",tasks:"vTasks",messages:"vMessages",audit:"vAudit",settings:"vSettings"};
function hcPlan(){const P=[],add=(v,id,fn,label)=>{if(typeof window[fn]==="function")P.push({v,id,fn,label})},A=a=>Array.isArray(a)?a:[];
 Object.entries(HC_LIST).forEach(([k,fn])=>add(k,null,fn,(NAVG.find(n=>n[1]===k)||[0,0,k])[2]));
 A(DB.pgts).forEach(p=>add("pgt",p.id,"vPgt","PGT: Dr. "+p.name));A(DB.faculty).forEach(f=>{add("fac",f.id,"vFac","Faculty: "+f.name);add("cred",f.id,"vCreds","Credentials: "+f.name)});
 A(DB.workshops).forEach(w=>{add("ws",w.id,"vWs","Workshop: "+w.title);add("reg",w.id,"vReg","Registration form: "+w.title)});
 A(DB.exams).forEach(x=>add("exam",x.id,"vExam","Exam: "+(x.title||"")+" "+(x.session||"")));A(DB.orients).forEach(o=>add("orient",o.id,"vOrient","Orientation: "+(o.cycle||"")));
 A(DB.tasks).forEach(t=>add("task",t.id,"vTask","Task: "+(t.title||"")));A(DB.visitors).forEach(v=>v.kind==="obs"?add("obs",v.id,"vObs","Observer: "+(v.name||"")):add("rot",v.id,"vRot","Rotating trainee: "+(v.name||"")));
 return P}
async function healthRun(){if(UI.hc&&UI.hc.running)return;const P=hcPlan(),bad=[],t0=Date.now(),keep=route;UI.hc={running:true,done:0,total:P.length,bad};
 const prog=()=>{const el=document.getElementById("hc-prog");if(el)el.textContent=`Checking ${UI.hc.done} of ${UI.hc.total}…`};
 try{recompute()}catch(e){}
 for(let i=0;i<P.length;i++){const s=P[i];route={v:s.v,id:s.id};try{const h=window[s.fn]();if(typeof h!=="string")throw new Error("The page came back empty")}catch(e){bad.push({...s,why:(e&&e.message)||String(e)});errLog("#"+(s.id?s.v+"-"+s.id:s.v),(e&&e.message)||e,e&&e.stack,"Health check")}
  UI.hc.done=i+1;if(i%20===19){prog();await new Promise(r=>setTimeout(r,0))}}
 route=keep;UI.hc={running:false,done:P.length,total:P.length,bad,at:new Date().toISOString(),ms:Date.now()-t0};
 log(`Health check: ${P.length} pages, ${bad.length} problem${bad.length===1?"":"s"}`);render()}
function healthPanel(){const H=UI.hc,can=!isViewer();
 return`<div class="panel" id="set-health" style="display:grid;gap:10px"><h3 style="margin:0">Health check</h3>
 <p style="margin:0">Opens every trainee, faculty member, workshop, exam, task, orientation, observer and rotating trainee, and every page, in the background, and lists any that would not show properly. Takes a few seconds.</p>
 <div class="actions" style="justify-content:flex-start"><button class="btn primary" data-act="hc-run" ${H&&H.running?"disabled":""}>${H&&H.running?"Checking…":"Run health check"}</button><span class="subt" id="hc-prog"></span></div>
 ${H&&!H.running&&H.at?(H.bad.length?`<div class="flag">${H.bad.length} of ${H.total} pages had a problem (checked ${fdt(H.at)}).</div><div class="tblwrap"><table><thead><tr><th>Page</th><th>Problem</th><th></th></tr></thead><tbody>${H.bad.map(b=>`<tr><td>${esc(b.label)}</td><td class="code" style="white-space:normal">${esc(b.why)}</td><td><a class="btn small" href="#${b.id?b.v+"-"+b.id:b.v}">Open</a></td></tr>`).join("")}</tbody></table></div><p class="subt" style="margin:0">Each one is also in the problems list below. Send it to Claude to fix, or open the record and correct it.</p>`
  :`<div class="flag ok" style="background:var(--ok-soft);color:var(--ok)"><b>All ${H.total} pages showed correctly.</b> <span class="subt">${fdt(H.at)} · ${(H.ms/1000).toFixed(1)} s</span></div>`):""}</div>`}

/* ---------- 1. problems list ---------- */
function problemsPanel(){const L=errList().filter(r=>!r.fixed).sort((a,b)=>a.last<b.last?1:-1),can=!isViewer();
 return`<div class="panel" id="set-problems" style="display:grid;gap:10px"><div class="head" style="gap:8px"><h3 style="margin:0">Problems · ${L.length}</h3>${L.length?`<span class="actions"><button class="btn small" data-act="err-copy">Copy for Claude</button>${can?`<button class="btn small" data-act="err-clear">Mark all as fixed</button>`:""}</span>`:""}</div>
 <p style="margin:0" class="subt">Pages that could not be shown, and other errors, saved automatically with the page and reason. When something goes wrong, "Copy for Claude" gives a ready text to send for fixing.</p>
 ${L.length?`<div class="tblwrap"><table><thead><tr><th>Page</th><th>Problem</th><th>Seen</th><th></th></tr></thead><tbody>${L.slice(0,60).map(r=>`<tr><td>${esc(r.page)}<div class="subt">${esc(r.kind||"")}</div></td><td class="code" style="white-space:normal">${esc(r.why)}</td><td>${r.n||1}× · last ${fdt(r.last)}${(r.by||[]).length?`<div class="subt">${esc(r.by.join(", "))}</div>`:""}</td>
  <td style="white-space:nowrap"><a class="btn small" href="${esc(/^#/.test(r.page)?r.page:"#overview")}">Open</a>${can?` <button class="btn small" data-act="err-fixed" data-id="${esc(r.id)}">Fixed</button>`:""}</td></tr>`).join("")}</tbody></table></div>`:`<p class="empty" style="margin:0">No problems recorded.</p>`}</div>`}
function errText(){const L=errList().filter(r=>!r.fixed);return`DME&T Office problems (${L.length}), app build ${typeof APP_BUILD!=="undefined"?APP_BUILD:""}:\n`+L.map((r,i)=>`${i+1}. ${r.page} · ${r.kind} · ${r.n||1}x · last ${r.last}\n   ${r.why}\n   ${String(r.stack||"").split("\n").slice(0,2).join(" | ")}`).join("\n")}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="hc-run"],[data-act="err-copy"],[data-act="err-clear"],[data-act="err-fixed"],[data-act="use-refresh"]');if(!b||!DB)return;const a=b.dataset.act;
 if(a==="hc-run"){healthRun();setTimeout(()=>{const x=document.querySelector('[data-act="hc-run"]');if(x){x.disabled=true;x.textContent="Checking…"}},0);return}
 if(a==="err-copy")return copyText(errText(),b);
 if(a==="use-refresh"){UI.usage=null;usageFetch(true);return}
 if(isViewer())return;
 if(a==="err-fixed"){const r=(DB.errs||[]).find(x=>x.id===b.dataset.id);if(r){r.fixed=new Date().toISOString();persist()}else{lsSet(ERR_LK,lsGet(ERR_LK,[]).filter(x=>x.id!==b.dataset.id))}render();return}
 if(a==="err-clear"){if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again to confirm";return}const t=new Date().toISOString();(DB.errs||[]).forEach(r=>{if(!r.fixed)r.fixed=t});lsSet(ERR_LK,[]);log("Problems list: all marked as fixed");persist();render()}});
if(typeof VIEW_ACTS!=="undefined")["hc-run","err-copy","use-refresh"].forEach(k=>VIEW_ACTS.add(k));

/* ---------- 3. storage usage ---------- */
Object.assign(ST_DEF,{lim_db_mb:500,lim_files_mb:1024});
const MB=b=>b/1048576,fmtMB=b=>b>=1073741824?(b/1073741824).toFixed(2)+" GB":MB(b)>=10?Math.round(MB(b))+" MB":b>=102400?MB(b).toFixed(1)+" MB":Math.max(1,Math.round(b/1024))+" KB";
async function usageFetch(show){if(typeof LIVE==="undefined"||!LIVE||!SYNC||!SYNC.sb){UI.usage={local:true};if(show)render();return}
 try{const{data,error}=await SYNC.sb.rpc("dme_usage");UI.usage=error?{err:/function|does not exist|schema cache/i.test(error.message||"")?"missing":error.message}:data&&data.error?{err:data.error}:{...data,fetched:Date.now()}}catch(e){UI.usage={err:e.message}}
 if(show||route.v==="settings"||route.v==="overview")render()}
function usageRecords(){const out=[];if(!DB)return out;Object.keys(DB).forEach(k=>{try{const n=JSON.stringify(DB[k]||null).length;out.push([k,n,Array.isArray(DB[k])?DB[k].length:null])}catch(e){}});return out.sort((a,b)=>b[1]-a[1])}
const USE_L={pgts:"PGT records",faculty:"Faculty",creds:"Credentials",workshops:"Workshops",exams:"Examinations",audit:"Audit log",visitors:"Observers and rotating trainees",tasks:"Tasks",orients:"Orientations",leaves:"Leave",status:"Training status",rots:"Rotations",sups:"Supervisors",settings:"Settings",staff:"DME&T team",bin:"Removed records",events:"Calendar",accr:"Accreditation",uprefs:"Dashboard layouts",errs:"Problems list",conduct:"Conduct records"};
const USE_F={pgt:"Trainee documents and photos",receipts:"Workshop receipts",rotating:"Rotating trainee documents",obs:"Observership documents",accr:"Accreditation letters",exams:"Answer-sheet scans",leave:"Leave documents",creds:"Faculty certificates"};
function usageBar(used,lim,label){const pc=lim?Math.min(100,Math.round(used/lim*100)):0,warn=pc>=80;
 return`<div style="display:grid;gap:4px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${label}</b><span>${fmtMB(used)} of ${fmtMB(lim)} · ${pc}%</span></div><div class="seatbar"><span style="width:${pc}%;${warn?"background:var(--bad)":""}"></span></div>${warn?`<span class="subt" style="color:var(--bad)">Over 80% of the free-plan limit.</span>`:""}</div>`}
function usagePanel(){const U=UI.usage||(typeof LIVE==="undefined"||!LIVE?{local:true}:null),rec=usageRecords(),tot=rec.reduce((a,x)=>a+x[1],0),limDb=stN("lim_db_mb")*1048576,limF=stN("lim_files_mb")*1048576;
 if(!U&&typeof LIVE!=="undefined"&&LIVE)setTimeout(()=>usageFetch(false),0);
 const top=rec.filter(x=>x[1]>2000).slice(0,8);
 return`<div class="panel" id="set-usage" style="display:grid;gap:12px"><div class="head" style="gap:8px"><h3 style="margin:0">Storage used</h3>${typeof LIVE!=="undefined"&&LIVE?`<button class="btn small" data-act="use-refresh">Refresh</button>`:""}</div>
 ${!U&&typeof LIVE!=="undefined"&&LIVE?`<p class="subt" style="margin:0">Asking Supabase…</p>`:U&&U.err==="missing"?`<div class="flag">Run <span class="code">source/sql/09_usage.sql</span> in the Supabase SQL editor to see the database and file sizes here.</div>`:U&&U.err?`<div class="flag">Could not get the sizes: ${esc(U.err)}</div>`:U&&U.local?`<p class="subt" style="margin:0">Database and file sizes show in the live app.</p>`:
  `${usageBar(U.db_bytes||0,limDb,"Database")}${usageBar(U.files_bytes||0,limF,`Uploaded files · ${(U.files||0).toLocaleString("en-GB")} file${U.files===1?"":"s"}`)}
   ${Object.keys(U.by_folder||{}).length?`<div class="subt">Files: ${Object.entries(U.by_folder).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${esc(USE_F[k]||k)} ${fmtMB(v)}`).join(" · ")}</div>`:""}<span class="subt">Updated ${U.at?fdt(U.at):""}</span>`}
 <div style="display:grid;gap:4px"><b>What the records hold</b><span class="subt">Total about ${fmtMB(tot)} of record data.${(rec.find(x=>x[0]==="audit")||[0,0])[1]>tot*0.4?" The audit log is the largest part; older entries can be archived to a backup file if space gets short.":""}</span>
  <div class="tblwrap"><table class="compact"><tbody>${top.map(([k,n,c])=>`<tr><td>${esc(USE_L[k]||k)}</td><td class="num">${c!=null?c+" records":""}</td><td class="num">${fmtMB(n)}</td></tr>`).join("")}</tbody></table></div></div>
 <div class="grid2">${stNum("lim_db_mb","Database limit, MB","free plan 500")}${stNum("lim_files_mb","File storage limit, MB","free plan 1024")}</div>
 <p class="subt" style="margin:0">Supabase's free plan: 500 MB database, 1 GB files. A paid plan raises both; change the limits here if you upgrade.</p></div>`}
/* dashboard: warn at 80% (Admins: sizes are fetched once after the app opens) */
{const _e=extraAttn;extraAttn=function(){const o=_e();const U=UI.usage;if(U&&!U.err&&!U.local){const pd=(U.db_bytes||0)/(stN("lim_db_mb")*1048576),pf=(U.files_bytes||0)/(stN("lim_files_mb")*1048576);
  if(pd>=.8||pf>=.8)o.unshift([Math.round(Math.max(pd,pf)*100),"bad",`% of the free storage used`,pd>=pf?"Database":"Uploaded files","settings"])}
 const n=errList().filter(r=>!r.fixed).length;if(n&&typeof isAdmin==="function"&&isAdmin())o.push([n,"pause",`problem${n>1?"s":""} recorded in the app`,"Settings → Data and backup → Problems","settings"]);return o}}
setTimeout(()=>{try{if(typeof LIVE!=="undefined"&&LIVE&&typeof isAdmin==="function")setTimeout(function w(){if(document.body.classList.contains("public"))return;if(DB&&DB.pgts){try{if(isAdmin())usageFetch(false)}catch(e){}}else setTimeout(w,3000)},4000)}catch(e){}},0);

/* Settings: the three panels in "Data and backup" */
{const g=ST_GROUPS.find(x=>x[0]==="data");if(g){["set-health","set-problems","set-usage"].forEach(id=>{if(!g[3].includes(id))g[3].push(id)})}}
{const _d=stDevicePanel;stDevicePanel=function(){return _d()+healthPanel()+problemsPanel()+usagePanel()}}
