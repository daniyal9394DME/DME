
/* =====================================================================
   P65 · A PAGE NEVER FAILS SILENTLY
   If showing a page stops on an unexpected record (an old or partly
   filled record), the page still opens: a short note says so, the
   trainee's or faculty member's basic details are shown with Edit, and
   the technical reason is kept for the DME&T office to pass on.
   ===================================================================== */
/* ---------- older or partly filled records: fill in what is missing ----------
   Run before every page is drawn. Only fields that are missing (null or absent) get the same empty value
   the app gives a new record, so nothing that is already there changes. */
function shapeFix(){if(!DB)return;const S=(o,k,v)=>{if(o&&(o[k]===undefined||o[k]===null))o[k]=typeof v==="function"?v():v};const A=a=>Array.isArray(a)?a:[];
 A(DB.pgts).forEach(p=>{S(p,"name","");S(p,"code","");if(typeof p.name!=="string")p.name=String(p.name);if(typeof p.code!=="string")p.code=String(p.code)});
 A(DB.faculty).forEach(f=>{S(f,"name","")});A(DB.visitors).forEach(v=>{S(v,"name","")});
 A(DB.workshops).forEach(w=>{S(w,"title","");S(w,"fbq",()=>typeof defFbQ==="function"?defFbQ():[]);S(w,"expenses",[]);S(w,"log",[]);S(w,"reg",{registered:0,paid:0,attended:0})});
 A(DB.exams).forEach(x=>{S(x,"marks",{});S(x,"absent",{})});
 A(DB.tasks).forEach(t=>{S(t,"check",[]);S(t,"notes",[])});
 A(DB.orients).forEach(o=>{S(o,"agenda",()=>typeof OR_AGENDA!=="undefined"?OR_AGENDA.slice():[]);S(o,"check",()=>typeof OR_CHECK!=="undefined"?OR_CHECK.map(t=>({t,done:false})):[]);S(o,"att",{});S(o,"added",[]);S(o,"removed",[]);S(o,"log",[])})}
{const _rc=recompute;recompute=function(){try{shapeFix()}catch(e){}return _rc.apply(this,arguments)}}
/* attendance needs a start and an end date */
{const _s=rotStats;rotStats=function(v){if(!v||!v.start||!(v.left||v.end))return{work:0,P:0,L:0,A:0,H:0,total:0,pct:null};return _s.apply(this,arguments)}}

const PAGE_ERRS=[];
function pageSafe(err){const v=route.v,id=route.id,why=(err&&err.message)||String(err);PAGE_ERRS.unshift({at:new Date().toISOString(),page:location.hash,why,stack:String(err&&err.stack||"").split("\n").slice(0,4).join(" | ")});PAGE_ERRS.length=Math.min(PAGE_ERRS.length,20);
 try{console.error("Page could not be shown:",location.hash,err)}catch(e){}
 const p=v==="pgt"&&DB&&DB.pgts.find(x=>x.id===id),f=v==="fac"&&DB&&DB.faculty.find(x=>x.id===id);
 const kv=(o,keys)=>`<dl class="kv">${keys.filter(([k])=>o[k]!=null&&o[k]!=="").map(([k,l])=>`<dt>${l}</dt><dd>${esc(typeof o[k]==="object"?JSON.stringify(o[k]):String(o[k]))}</dd>`).join("")}</dl>`;
 const basic=p?`<div class="panel" style="display:grid;gap:10px"><h2 style="margin:0">Dr. ${esc(String(p.name||"(no name)"))}</h2>${kv(p,[["code","PGT ID"],["spec","Specialty"],["program","Programme"],["start","Training start"],["dur","Duration (years)"],["reg","Registration"],["mobile","Mobile"],["email","Email"]])}<div class="actions" style="justify-content:flex-start">${isViewer()?"":`<button class="btn primary" data-act="safe-edit-pgt" data-id="${esc(p.id)}">Edit details</button>`}<a class="btn" href="#pgts">Back to the register</a></div></div>`
  :f?`<div class="panel" style="display:grid;gap:10px"><h2 style="margin:0">${esc(String(f.name||"(no name)"))}</h2>${kv(f,[["desig","Designation"],["spec","Specialty"],["unit","Unit"],["mobile","Mobile"],["email","Email"]])}<a class="btn" href="#faculty" style="justify-self:start">Back to the directory</a></div>`:"";
 document.getElementById("main").innerHTML=`<div class="flag" style="display:grid;gap:6px"><b>Part of this page could not be shown.</b><span>Something in this record is not in the shape the app expects (often an old or partly filled entry). ${basic?"The basic details are below; editing and saving them often fixes it.":""} If it keeps happening, tell the DME&T office the page and this note: <span class="code">${esc(why)}</span></span></div>${basic}`}
{const _r=render;render=function(){try{return _r.apply(this,arguments)}catch(e){pageSafe(e)}}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="safe-edit-pgt"]');if(!b)return;const p=DB.pgts.find(x=>x.id===b.dataset.id);if(!p)return;
 try{if(typeof sheetPgt==="function")return sheetPgt(p);if(typeof sheetEditPgt==="function")return sheetEditPgt(p)}catch(x){toast("The edit form could not open for this record")}});
