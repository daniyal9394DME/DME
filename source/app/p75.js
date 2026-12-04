
/* =====================================================================
   P75 · REMOVE WHAT WAS ENTERED BY MISTAKE (and put it back)
   1. Files: next to every "View / Open / Letter" button of an uploaded
      file, staff get "Remove". It takes the file off its record (e.g. a
      wrong letter in Accreditation), so the right one can be uploaded.
      Works by the file's stored path, wherever it is kept.
   2. Exams: "Delete exam" (Admins).
   3. Workshop registrations: "Remove (entered by mistake)" in the move list.
   4. Task updates: the person who posted one (or an Admin) can delete it.
   5. Accreditation: a programme from the specialty settings can have all
      its entries cleared.
   Everything removed goes to Settings → Data and backup → Removed records
   (DB.bin), with Restore. Files stay in storage; only the link is removed.
   ===================================================================== */
const RM_ARM=(b,txt)=>{if(b.dataset.armed==="1")return true;b.dataset.armed="1";b.dataset.was=b.textContent;b.textContent=txt||"Tap again to remove";setTimeout(()=>{if(b.isConnected&&b.dataset.armed==="1"){b.dataset.armed="";b.textContent=b.dataset.was}},4000);return false};
const recLabel=(coll,r)=>{if(!r)return coll;const n=r.title||(r.name?((coll==="pgts"||coll==="visitors"&&r.kind!=="obs")?"Dr. ":"")+r.name:"")||"";
 const p=r.pid&&DB.pgts.find(x=>x.id===r.pid);return[{pgts:"PGT",faculty:"Faculty",leaves:"Leave",status:"Status",creds:"Credential",accr:"Accreditation",visitors:r.kind==="obs"?"Observer":"Rotating trainee",workshops:"Workshop",exams:"Exam",tasks:"Task",rots:"Rotation",conduct:"Conduct record"}[coll]||coll,n||(p?"Dr. "+p.name:""),r.spec&&coll==="accr"?`${r.spec} ${typeof acProgL==="function"?acProgL(r.prog):r.prog}`:""].filter(Boolean).join(" · ")};

/* ---------- 1. files ---------- */
/* every place a stored path is referred to: [{coll, rec, trail:[keys], parent, key, value}] */
function fileRefs(path){const out=[],colls=[...new Set([...(typeof ARR_COLLS!=="undefined"?ARR_COLLS:[]),"accr","trots","bioex"])].filter(c=>c!=="audit"&&c!=="bin"&&Array.isArray(DB[c]));
 const walk=(coll,rec,o,trail,depth)=>{if(!o||typeof o!=="object"||depth>6)return;for(const k of Object.keys(o)){const v=o[k];
  if(v===path)out.push({coll,rec,trail:[...trail,k],parent:o,key:k,value:v});
  else if(v&&typeof v==="object"){if(v.path===path)out.push({coll,rec,trail:[...trail,k],parent:o,key:k,value:v});else walk(coll,rec,v,[...trail,k],depth+1)}}};
 colls.forEach(c=>DB[c].forEach(r=>walk(c,r,r,[],0)));return out}
const fileName=(ref,path)=>(ref&&ref.value&&ref.value.name)||String(path).split("/").pop();
function fileRemove(path){const R=fileRefs(path);if(!R.length){toast("This file is not on any record");return false}
 R.forEach(ref=>{const label=recLabel(ref.coll,ref.rec),name=fileName(ref,path);
  binList().unshift({id:uid("B"),kind:"file",at:new Date().toISOString(),by:ME,why:"Wrong file",label:`File "${name}" · ${label}`,rec:{coll:ref.coll,id:ref.rec.id,trail:ref.trail,value:ref.value}});
  if(Array.isArray(ref.parent))ref.parent.splice(+ref.key,1);else delete ref.parent[ref.key];
  /* a credential's file is kept on the record itself */
  if(ref.coll==="creds"&&ref.key==="path")delete ref.rec.file;
  log(`File removed: "${name}" from ${label}`,ref.coll==="pgts"?"pgt-"+ref.rec.id:ref.rec.pid?"pgt-"+ref.rec.pid:"")});
 persist();return true}
function fileRmMark(root){if(!DB||isViewer()||document.body.classList.contains("public")||(typeof kioskOn==="function"&&kioskOn()))return;
 (root||document).querySelectorAll('[data-act="doc-open"]').forEach(b=>{if(b.dataset.rmk)return;b.dataset.rmk="1";const p=b.dataset.path;if(!p||!fileRefs(p).length)return;
  b.insertAdjacentHTML("afterend",` <button type="button" class="btn link fd-rm" data-act="file-rm" data-path="${esc(p)}" title="Take this file off the record (e.g. the wrong file was uploaded)">Remove</button>`)})}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{fileRmMark(document.getElementById("main"))}catch(e){}return r}}
{const _o=openSheet;openSheet=function(){const r=_o.apply(this,arguments);try{fileRmMark(document.getElementById("overlay"))}catch(e){}return r}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="file-rm"]');if(!b||!DB||isViewer())return;e.preventDefault();
 if(!RM_ARM(b,"Tap again to remove the file"))return;const p=b.dataset.path;if(!fileRemove(p))return;
 const open=b.previousElementSibling&&b.previousElementSibling.matches('[data-act="doc-open"]')?b.previousElementSibling:null;
 const note=document.createElement("span");note.className="subt";note.textContent="removed";if(open)open.replaceWith(note);b.remove();
 toast("File removed. Upload the correct one. (Admins can restore it in Settings → Removed records.)");if(!document.querySelector("#overlay .sheet"))render()});

/* ---------- 2. exams ---------- */
{const _v=vExam;vExam=function(){const h=_v(),x=DB.exams.find(e=>e.id===route.id);if(!x||x.practice||!isAdmin())return h;
 return h.replace('<button class="btn" data-act="ex-edit">Edit details</button>','<button class="btn" data-act="ex-edit">Edit details</button><button class="btn danger" data-act="ex-delete">Delete exam</button>')}}
function sheetExamDelete(x){const n=typeof exCands==="function"?exCands(x).length:0;
 openSheet(`Delete exam · ${x.title}`,`<p style="margin:0">This deletes <b>${esc(x.title)} ${esc(x.session||"")}</b>${n?` with its ${n} candidates, papers and marks`:""}. It goes to <b>Settings → Removed records</b>, where an Admin can restore it.</p>
 <label class="f">Why<select name="why">${opt(REM_WHY)}</select></label><label class="f">Details <span class="h">optional</span><input name="d"></label>`,()=>{
  const why=fv("why")+(fv("d")?`: ${fv("d")}`:"");DB.exams=DB.exams.filter(e=>e!==x);
  binList().unshift({id:uid("B"),kind:"exam",at:new Date().toISOString(),by:ME,why,label:`Exam · ${x.title} ${x.session||""}`.trim(),rec:x});
  log(`Exam deleted: ${x.title} ${x.session||""} (${why})`);toast("Exam deleted");setTimeout(()=>go("exams"),0);return true},"Delete exam")}

/* ---------- 3. workshop registrations ---------- */
{const _p=regPanel;regPanel=function(w){const h=_p(w);if(isViewer())return h;
 return h.replace(/(<select data-rgmove="[^"]+"[^>]*>[\s\S]*?)<\/select>/g,'$1<option value="__rm">Remove (entered by mistake)</option></select>')}}
document.addEventListener("change",e=>{const t=e.target;if(!t.dataset||!t.dataset.rgmove||t.value!=="__rm")return;e.stopImmediatePropagation();
 const w=DB.workshops.find(x=>x.id===route.id),r=w&&regsOf(w).find(x=>x.id===t.dataset.rgmove);t.value="";if(!w||!r||isViewer())return;const nm=stripOther((r.a&&r.a.name)||"Participant");
 openSheet(`Remove registration · ${nm}`,`<p style="margin:0">This takes <b>${esc(nm)}</b> off the registration list of <b>${esc(w.title)}</b>. Use it for a test, duplicate or wrong entry; for someone who is not coming, move them to Cancelled instead. An Admin can restore it in Settings → Removed records.</p>
 <label class="f">Why<select name="why">${opt(REM_WHY)}</select></label>`,()=>{w.regs=regsOf(w).filter(x=>x!==r);
  binList().unshift({id:uid("B"),kind:"reg",at:new Date().toISOString(),by:ME,why:fv("why"),label:`Registration · ${nm} · ${w.title}`,rec:{wid:w.id,reg:r}});
  if(typeof wlog==="function")wlog(w,`${nm} removed from the registration list (${fv("why")})`);regSync(w);log(`Workshop registration removed: ${nm}, ${w.title}`,"ws-"+w.id);toast("Removed");return true},"Remove")},true);

/* ---------- 4. task updates ---------- */
function taskNoteMark(){if(route.v!=="task"||!DB)return;const t=visibleTasks().find(x=>x.id===route.id);if(!t)return;const L=t.notes||[];
 const lis=[...document.querySelectorAll("main ul.tl > li")];if(lis.length!==L.length)return;
 lis.forEach((li,i)=>{const n=L[L.length-1-i];if(!n||n.sys||li.dataset.nk||isViewer()||(n.by!==ME&&!isAdmin()))return;li.dataset.nk="1";
  const d=li.querySelector(".d");if(d)d.insertAdjacentHTML("beforeend",` <button type="button" class="btn link fd-rm" data-act="tn-del" data-at="${esc(n.at)}">Delete</button>`)})}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{taskNoteMark()}catch(e){}return r}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="tn-del"]');if(!b||!DB||isViewer())return;const t=visibleTasks().find(x=>x.id===route.id);if(!t)return;
 const n=(t.notes||[]).find(x=>x.at===b.dataset.at&&!x.sys);if(!n||(n.by!==ME&&!isAdmin()))return;if(!RM_ARM(b,"Tap again to delete"))return;
 t.notes=t.notes.filter(x=>x!==n);binList().unshift({id:uid("B"),kind:"note",at:new Date().toISOString(),by:ME,why:"Deleted update",label:`Task update · "${String(n.text).slice(0,60)}" · ${t.title}`,rec:{tid:t.id,note:n}});
 log(`Update deleted on "${t.title}"`,"task-"+t.id);toast("Update deleted");render()});

/* ---------- 5. accreditation: clear a programme's entries ---------- */
{const _s=sheetAccr;sheetAccr=function(spec,prog){_s(spec,prog);const a=acFind(spec,prog),f=document.getElementById("sheetform");if(!a||!f||f.querySelector('[data-act="ac-del"]'))return;
 f.insertAdjacentHTML("beforeend",`<button type="button" class="btn small" data-act="ac-del" data-spec="${esc(spec)}" data-prog="${esc(prog)}" style="justify-self:start">Clear all entries for this programme</button>`)}}
/* keep a copy in the bin before Accreditation's own remove runs */
document.addEventListener("click",e=>{const r=e.target.closest('[data-act="ac-del"]');if(!r||r.dataset.armed!=="1"||!DB)return;const x=acFind(r.dataset.spec,r.dataset.prog);if(!x)return;
 binList().unshift({id:uid("B"),kind:"accr",at:new Date().toISOString(),by:ME,why:"Removed in Accreditation",label:`Accreditation · ${x.spec} ${acProgL(x.prog)}`,rec:JSON.parse(JSON.stringify(x))})},true);

/* ---------- the bin: restore these too ---------- */
{const _b=binRestore;binRestore=function(id){const B=binList(),b=B.find(x=>x.id===id);if(!b||["pgt","fac"].includes(b.kind)||!["file","exam","reg","note","accr"].includes(b.kind))return _b(id);
 const done=()=>{DB.bin=binList().filter(x=>x!==b);log(`Restored ${b.label}`);persist();toast("Restored");render()};
 if(b.kind==="file"){const{coll,id:rid,trail,value}=b.rec,rec=(DB[coll]||[]).find(x=>x.id===rid);if(!rec){toast("The record this file belonged to is no longer there");return}
  let o=rec;for(const k of trail.slice(0,-1)){if(o[k]==null||typeof o[k]!=="object")o[k]={};o=o[k]}const last=trail[trail.length-1];
  if(o[last]!=null&&o[last]!==value){toast("Another file is on the record now. Remove it first to restore this one.");return}o[last]=value;return done()}
 if(b.kind==="exam"){if(DB.exams.some(x=>x.id===b.rec.id)){toast("An exam with the same ID already exists");return}DB.exams.push(b.rec);return done()}
 if(b.kind==="reg"){const w=DB.workshops.find(x=>x.id===b.rec.wid);if(!w){toast("The workshop is no longer there");return}if(regsOf(w).some(x=>x.id===b.rec.reg.id)){toast("Already on the list");return}w.regs=[...regsOf(w),b.rec.reg];regSync(w);return done()}
 if(b.kind==="note"){const t=DB.tasks.find(x=>x.id===b.rec.tid);if(!t){toast("The task is no longer there");return}t.notes=[...(t.notes||[]),b.rec.note].sort((p,q)=>p.at<q.at?-1:1);return done()}
 if(b.kind==="accr"){const L=acList();const i=L.findIndex(x=>x.spec===b.rec.spec&&x.prog===b.rec.prog);if(i>=0)L[i]=b.rec;else L.push(b.rec);return done()}}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="ex-delete"]');if(!b||!isAdmin())return;const x=DB.exams.find(v=>v.id===route.id);if(x)sheetExamDelete(x)});

if(!document.getElementById("p75-css"))document.head.insertAdjacentHTML("beforeend",`<style id="p75-css">
.btn.link.fd-rm{color:var(--bad);font-weight:500}
</style>`);
