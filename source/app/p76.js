
/* =====================================================================
   P76 · MACHINE NUMBERS BY RULES, NAMES ON THE MACHINE, START OVER
   - Numbering rules (Settings → Biometric attendance → Machine numbers):
     reserved numbers (e.g. 1–10 for DME&T staff), the first number, the
     order (6 choices) and either one continuous list or a block per
     specialty (each with its own first number). "Give numbers to PGTs
     without one" never changes a number already given; "Renumber
     everyone" is for before fingerprints are enrolled. Both show the
     numbers in the Machine numbers list first; nothing is saved until
     Save numbers.
   - Names on the machine: name + a short specialty tag ("Ahmed Raza GC",
     up to 24 letters). Tags can be changed per specialty. The bridge
     (1.1) puts them on the machine (sql/13_bio_names.sql, dme_bio_roster).
   - Start over (Admins): deletes the punches received so far (and
     ignores older ones still stored on the machine), excuses and
     holidays, and can renumber everyone by the rules.
   ===================================================================== */
const BIO_NUM_DEF={reserved:"1-10",start:11,order:"spec_name",mode:"cont",block:100,blocks:{}};
const bioNum=()=>({...BIO_NUM_DEF,...((DB.settings&&DB.settings.bio&&DB.settings.bio.num)||{})});
const BIO_ORDERS=[["spec_name","Specialty, then name (A–Z)"],["name","Name (A–Z), all specialties together"],["join","Joining date (earliest first), then name"],["spec_join","Specialty, then joining date"],["prog_spec","Programme (FCPS, MD, MS), then specialty, then name"],["code","PGT ID"]];
function bioReservedSet(txt){const s=new Set();String(txt||"").split(/[,;\s]+/).forEach(part=>{const m=part.match(/^(\d{1,9})(?:-(\d{1,9}))?$/);if(!m)return;const a=+m[1],b=m[2]?+m[2]:a;for(let i=Math.min(a,b);i<=Math.max(a,b)&&i-Math.min(a,b)<100000;i++)s.add(String(i))});return s}
const bioTagDef=s=>{const w=String(s||"").trim().split(/\s+/).filter(Boolean);return w.length>1?w.filter(x=>/^[A-Za-z]/.test(x)).map(x=>x[0].toUpperCase()).join(""):String(s||"").replace(/[^A-Za-z]/g,"").slice(0,4).toUpperCase()};
const bioTag=spec=>{const t=((DB.settings&&DB.settings.bio&&DB.settings.bio.tags)||{})[spec];return String(t!=null?t:bioTagDef(spec)).replace(/[^A-Za-z0-9]/g,"").toUpperCase().slice(0,6)};
/* the same name the database gives the bridge (dme_bio_roster) */
function bioMachineName(p){const nm=String(p.name||"").replace(/^(dr\.?\s*)+/i,"").replace(/[^ -~]/g,"").replace(/\s+/g," ").trim(),tag=bioTag(p.spec);return(tag?nm.slice(0,Math.max(1,23-tag.length))+" "+tag:nm.slice(0,24)).trim()}
function bioSort(L,order){const C=(a,b)=>String(a||"").localeCompare(String(b||"")),PO=p=>["FCPS","UHS (MD)","UHS (MS)"].indexOf(p.program);
 const f={spec_name:(a,b)=>specIdx(a.spec)-specIdx(b.spec)||C(a.name,b.name),name:(a,b)=>C(a.name,b.name),join:(a,b)=>C(a.start||"9999",b.start||"9999")||C(a.name,b.name),
  spec_join:(a,b)=>specIdx(a.spec)-specIdx(b.spec)||C(a.start||"9999",b.start||"9999")||C(a.name,b.name),prog_spec:(a,b)=>PO(a)-PO(b)||specIdx(a.spec)-specIdx(b.spec)||C(a.name,b.name),code:(a,b)=>C(a.code||"~",b.code||"~")||C(a.name,b.name)}[order]||((a,b)=>C(a.name,b.name));
 return L.slice().sort(f)}
function bioBlockStarts(){const R=bioNum(),S=[...new Set(bioPgts().map(p=>p.spec))].sort((a,b)=>specIdx(a)-specIdx(b)),out={};S.forEach((s,i)=>{const v=R.blocks&&R.blocks[s];out[s]=v!=null&&v!==""?+v:(i+1)*(+R.block||100)+1});return out}
/* the numbers the rules give: all = every PGT (renumber), else only those without a number. cur = numbers already typed in the list */
function bioPlan(all,cur,only){const R=bioNum(),res=bioReservedSet(R.reserved),L=bioPgts(),get=p=>cur&&cur.has(p.id)?cur.get(p.id):(p.bioNo!=null?String(p.bioNo):"");
 const used=new Set(res),out=new Map(),notes=[];
 if(!all)L.forEach(p=>{const v=get(p);if(v){used.add(v);out.set(p.id,v)}});
 DB.pgts.filter(p=>!L.includes(p)&&p.bioNo).forEach(p=>used.add(String(p.bioNo)));
 /* numbers already on the machine (sent by the office computer) are never given again */
 if(!all&&typeof BIO!=="undefined")(BIO.users||[]).forEach(u=>{if(/^\d+$/.test(String(u.u)))used.add(String(u.u))});
 /* newcomers continue after the highest number in use: a gap left by a removed number is not reused (its fingerprints may still be on the machine) */
 const inUse=[...out.values()].map(Number).concat(DB.pgts.filter(p=>!L.includes(p)&&p.bioNo).map(p=>+p.bioNo)).filter(n=>!res.has(String(n)));
 const hiFrom=(a,b)=>{const L2=inUse.filter(n=>n>=a&&(b==null||n<b));return L2.length?Math.max(...L2)+1:a};
 const todo=bioSort(L.filter(p=>(all||!get(p))&&(!only||only.has(p.id))),R.order==="spec_name"&&R.mode==="block"?"name":R.order);
 const next=n=>{while(used.has(String(n)))n++;return n};
 if(R.mode==="block"){const B=bioBlockStarts(),pos={},size=+R.block||100;todo.forEach(p=>{const st=B[p.spec]||1;let n=next(Math.max(st,pos[p.spec]||(all?st:hiFrom(st,st+size))));pos[p.spec]=n+1;used.add(String(n));out.set(p.id,String(n));if(n>=st+size)notes.push(`${p.spec} has more PGTs than its block of ${size}`)})}
 else{let n=Math.max(1,+R.start||1);if(!all)n=Math.max(n,hiFrom(n));todo.forEach(p=>{n=next(n);used.add(String(n));out.set(p.id,String(n));n++})}
 return{map:out,notes:[...new Set(notes)]}}

/* ---------- the Machine numbers list: rules, machine names, reserved numbers ---------- */
{const _s=sheetBioNos;sheetBioNos=function(){_s();const f=document.getElementById("sheetform");if(!f)return;const R=bioNum();
 const fill=f.querySelector('[data-act="bion-fill"]');if(fill){fill.textContent="Give numbers to PGTs without one (by the rules)";fill.insertAdjacentHTML("afterend",`<button type="button" class="btn small" data-act="bion-all">Renumber everyone (before enrolment only)</button>`)}
 const first=f.querySelector("p.subt");if(first)first.insertAdjacentHTML("afterend",`<div class="flag info" style="margin:0">Rules: ${R.mode==="block"?"a block of numbers for each specialty":`from ${esc(R.start)}`}, ${esc((BIO_ORDERS.find(o=>o[0]===R.order)||BIO_ORDERS[0])[1].toLowerCase())}${R.reserved?`; kept free: ${esc(R.reserved)}`:""}. <a href="#settings" data-bio-set="1" data-act="close">Change the rules</a></div>`);
 f.querySelectorAll("[data-bion]").forEach(i=>{const p=DB.pgts.find(x=>x.id===i.dataset.bion);const s=i.closest("tr").querySelector(".subt");if(p&&s)s.insertAdjacentHTML("beforeend",` · on the machine: <span class="code">${esc(bioMachineName(p))}</span>`)});
 const S=SHEET;if(!S)return;const save=S.onSave;S.onSave=function(){const res=bioReservedSet(bioNum().reserved);for(const i of document.querySelectorAll("#sheetform [data-bion]")){const v=i.value.trim();if(v&&res.has(v))return fail(`Number ${v} is kept free for staff (Settings → Biometric attendance).`)}return save.apply(this,arguments)}}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="bion-fill"],[data-act="bion-all"]');if(!b)return;e.stopImmediatePropagation();
 const ins=[...document.querySelectorAll("#sheetform [data-bion]")],all=b.dataset.act==="bion-all";
 if(all&&b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again: every PGT gets a new number";return}
 const cur=new Map(ins.map(i=>[i.dataset.bion,i.value.trim()])),{map,notes}=bioPlan(all,cur);let n=0;
 ins.forEach(i=>{const v=map.get(i.dataset.bion);if(v!=null&&i.value.trim()!==v){i.value=v;n++}});
 toast(`${n} number${n===1?"":"s"} filled in${notes.length?" · "+notes.join("; "):""}. Check them, then press Save numbers.`)},true);

/* ---------- Settings: numbering rules and specialty tags ---------- */
function bioNumPanel(){const R=bioNum(),can=!isViewer(),B=bioBlockStarts(),specs=[...new Set(bioPgts().map(p=>p.spec))].sort((a,b)=>specIdx(a)-specIdx(b));
 const ex=bioPgts().slice(0,1)[0],{map}=bioPlan(false),pv=bioSort(bioPgts().filter(p=>!p.bioNo),R.order).slice(0,5).map(p=>`${esc(map.get(p.id)||"?")} · Dr. ${esc(p.name)}`);
 return`<div class="panel" id="set-bionum" style="display:grid;gap:12px"><h3 style="margin:0">Machine numbers</h3>
 <p class="subt" style="margin:0">How PGTs get their number on the fingerprint machine (their User ID). A number already given is never changed by "Give numbers"; "Renumber everyone" is only for before fingerprints are enrolled.</p>
 <div class="formgrid3"><label class="f">Keep these numbers free <span class="h">e.g. 1-10 for DME&amp;T staff</span><input data-bionum="reserved" value="${esc(R.reserved)}" placeholder="1-10, 99" ${can?"":"disabled"}></label>
  <label class="f">Order<select data-bionum="order" ${can?"":"disabled"}>${opt(BIO_ORDERS,R.order)}</select></label>
  <label class="f">Numbering<select data-bionum="mode" ${can?"":"disabled"}>${opt([["cont","One list for everyone"],["block","A block of numbers for each specialty"]],R.mode)}</select></label></div>
 ${R.mode==="block"?`<div class="formgrid3"><label class="f">Numbers in each block<input type="number" min="10" max="10000" data-bionum="block" value="${esc(R.block)}" ${can?"":"disabled"}></label></div>
  <div class="tblwrap"><table><thead><tr><th>Specialty</th><th>First number</th><th class="num">PGTs</th></tr></thead><tbody>${specs.map(s=>`<tr><td>${esc(s)}</td><td><input type="number" min="1" style="width:100px" data-bioblock="${esc(s)}" value="${esc(B[s])}" ${can?"":"disabled"}></td><td class="num">${bioPgts().filter(p=>p.spec===s).length}</td></tr>`).join("")}</tbody></table></div>`
 :`<div class="formgrid3"><label class="f">First number<input type="number" min="1" data-bionum="start" value="${esc(R.start)}" ${can?"":"disabled"}></label></div>`}
 ${pv.length?`<p class="subt" style="margin:0">Next numbers by these rules: ${pv.join(" · ")}${bioPgts().filter(p=>!p.bioNo).length>5?" …":""}</p>`:""}
 ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="bio-nos">Open the Machine numbers list</button></div>`:""}
 <h3 style="margin:6px 0 0">Names on the machine</h3>
 <p class="subt" style="margin:0">The office computer puts each PGT's number and name on the machine, with a short specialty tag${ex?`, e.g. <span class="code">${esc(bioMachineName(ex))}</span>`:""}. Staff then only register the fingerprints there. Up to 24 letters.</p>
 <div class="tblwrap"><table><thead><tr><th>Specialty</th><th>Tag</th></tr></thead><tbody>${specs.map(s=>`<tr><td>${esc(s)}</td><td><input style="width:90px" maxlength="6" data-biotag="${esc(s)}" value="${esc(bioTag(s))}" ${can?"":"disabled"}></td></tr>`).join("")}</tbody></table></div>
 ${isAdmin()?`<h3 style="margin:6px 0 0">Start over</h3><p class="subt" style="margin:0">Before attendance starts counting: deletes the punches received so far, excuses and holidays, and can renumber everyone by the rules.</p><div class="actions" style="justify-content:flex-start"><button class="btn small danger" data-act="bio-reset">Start over</button></div>`:""}</div>`}
document.addEventListener("change",e=>{const t=e.target;if(!DB||isViewer()||!t.dataset)return;
 if(t.dataset.bionum||t.dataset.bioblock!=null||t.dataset.biotag!=null){const c={...((DB.settings&&DB.settings.bio)||{})},R={...bioNum(),blocks:{...(bioNum().blocks||{})}};c.tags={...(c.tags||{})};let what="";
  if(t.dataset.bionum){const k=t.dataset.bionum;let v=t.value.trim();if(k==="start"||k==="block"){v=+v;if(!(v>0)){toast("Enter a number");return}}if(k==="reserved"&&v&&!bioReservedSet(v).size){toast("Write numbers like 1-10, 99");return}R[k]=v;what=`machine numbers: ${k} ${v}`}
  else if(t.dataset.bioblock!=null){const v=+t.value;if(!(v>0)){toast("Enter a number");return}R.blocks[t.dataset.bioblock]=v;what=`machine numbers: ${t.dataset.bioblock} block from ${v}`}
  else{const v=t.value.replace(/[^A-Za-z0-9]/g,"").toUpperCase().slice(0,6);c.tags[t.dataset.biotag]=v;what=`machine tag for ${t.dataset.biotag}: ${v||"none"}`}
  c.num=R;DB.settings.bio=c;log("Attendance rule: "+what,"bio");persist();toast("Saved");render()}});

/* ---------- start over ---------- */
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="bio-reset"]');if(!b||!DB||!isAdmin())return;
 openSheet("Start over",`<p style="margin:0">Use this once, before attendance starts counting. Choose what to clear:</p>
 <label class="check2"><input type="checkbox" name="punch" checked> Delete all punches received so far${LIVE?" (punches older than now still stored on the machine are ignored too)":""}</label>
 <label class="check2"><input type="checkbox" name="ex" checked> Delete excuses and holidays marked</label>
 <label class="check2"><input type="checkbox" name="renum" checked> Give every PGT a new machine number by the rules</label>
 <p class="subt" style="margin:0">People already on the machine stay there; with new numbers, the office computer adds the new numbers and names. Delete old test entries on the machine itself if needed (Menu → User Mgt).</p>`,()=>{
  const want=n=>document.querySelector(`#sheetform [name="${n}"]`).checked,done=[];
  const finish=()=>{if(want("ex")){DB.bioex=[];DB.settings.bioHol=[];done.push("excuses and holidays deleted")}
   if(want("renum")){const{map}=bioPlan(true);let n=0;bioPgts().forEach(p=>{const v=map.get(p.id);if(v&&String(p.bioNo||"")!==v){p.bioNo=v;n++}});done.push(`${n} PGTs renumbered`)}
   log(`Attendance: started over (${done.join("; ")||"nothing chosen"})`,"bio");BIO.key="";BIO.at=0;BIO.st=null;persist();toast("Started over");render()};
  if(want("punch")){if(LIVE&&SYNC&&SYNC.sb){SYNC.sb.rpc("dme_bio_reset").then(({data,error})=>{if(error||!data||data.error){const m=error?error.message:data?data.error:"no answer";toast("Nothing was cleared: "+m+(/could not find|does not exist/i.test(m)?". Run 13_bio_names.sql in Supabase first.":/WHERE clause/i.test(m)?". Run 15_bio_reset_fix.sql in Supabase, then try again.":""));return}done.push(`${data.deleted} punches deleted`);finish()});return true}
   DB.bioLocal=[];done.push("punches deleted")}
  finish();return true},"Start over")});

/* ---------- Settings: the panel, and the bridge's state ---------- */
{const _p=bioSetPanel;bioSetPanel=function(){let h=_p();const s=BIO.st,keys=s&&!s.error?(s.keys||[]).filter(k=>!k.off):[];
 const old=keys.filter(k=>k.info&&k.info.version&&k.info.version<"1.1"),base=(typeof pubBase==="function"?pubBase():location.origin+location.pathname).replace(/[^/]*$/,"");
 const note=old.length?`<div class="flag">The office computer runs an older bridge (${esc(old[0].info.version)}), which does not put names on the machine. Download the new <a href="${esc(base)}dme-bridge.py" download>bridge program</a> and replace the old file in its folder (the settings file stays). Then close and reopen the bridge window.</div>`
  :keys.some(k=>k.info&&k.info.named!=null)?`<p class="subt" style="margin:0">Names on the machine: ${keys.map(k=>k.info&&k.info.named!=null?`${k.info.pending?`${k.info.pending} waiting`:"up to date"}${k.info.namelen===8?" (this machine keeps 8 letters of a name)":""}`:"").filter(Boolean).join(", ")}.</p>`:"";
 if(s&&s.cut)h=h.replace('<h3 style="margin:6px 0 0">The office computer that sends punches</h3>',`<p class="subt" style="margin:0">Started over on ${esc(s.cut.slice(0,16))}: punches before then are not counted.</p><h3 style="margin:6px 0 0">The office computer that sends punches</h3>`);
 return note?h.replace('<h3 style="margin:6px 0 0">The office computer that sends punches</h3>','<h3 style="margin:6px 0 0">The office computer that sends punches</h3>'+note):h}}
{const _p=stRotOffPanel;stRotOffPanel=function(){return _p()+bioNumPanel()}}
{const g=ST_GROUPS.find(x=>x[0]==="bio");if(g&&!g[3].includes("set-bionum"))g[3].push("set-bionum")}
