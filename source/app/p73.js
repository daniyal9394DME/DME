
/* =====================================================================
   P73 · ROTATIONS: RULES, EACH PGT'S OWN DATES, POST-IMM ROTATIONS,
         AND THE ATTENDANCE TIME FOR ROTATING TRAINEES
   1. Pre-IMM rotation (the first two years, before the IMM exam): dates
      come from the specialty's rule, and can be set by hand for each PGT
      (the form opens filled in from the rule). A PGT can also be kept at
      RIC for the whole training (p.noRot), whatever the specialty rule.
   2. Rotation rules: a table in Settings → Specialties and programmes
      (rotates or not; FCPS years outside first; UHS years at RIC first,
      then years outside). Changing a rule moves every PGT whose dates
      were not set by hand. The return date now follows the rule
      (build.py) instead of a fixed two years.
   3. Post-IMM rotations: after they come back to RIC, rotations within
      RIC (another department) or outside (e.g. thoracic surgery at CMH).
      Its own collection, DB.trots. A current rotation outside RIC shows
      the PGT as on rotation there, with the return date.
   4. Rotating trainees (from other institutes): a time in which they can
      mark attendance on the kiosk; the usual time in Settings → Trainees
      (any time unless set), and a time for each trainee. Staff can mark
      at any time, as for observers.
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("trots"))ARR_COLLS.push("trots");
const trList=()=>{if(!DB.trots)DB.trots=[];return DB.trots};
const trOf=pid=>trList().filter(r=>r.pid===pid).sort((a,b)=>a.start<b.start?-1:1);
const trState=r=>{const t=iso(TODAY);return r.start>t?"Upcoming":r.end&&r.end<t?"Done":"Current"};
const trWhere=r=>r.out?[r.place,r.dept].filter(Boolean).join(", "):`RIC${r.dept?", "+r.dept:""}`;
const siteName=s=>((DB.sites||[]).find(x=>x.short===s)||{name:s||"—"}).name;
const preRot=p=>DB.rots.filter(r=>r.pid===p.id).sort((a,b)=>a.start<b.start?1:-1)[0]||null;

/* ---------- 3. a current rotation outside RIC: the PGT is on rotation there ---------- */
{const _c=cur;cur=function(p){const c=_c(p);try{if(!c||c.departed)return c;const now=trOf(p.id).filter(r=>trState(r)==="Current");
 const out=now.find(r=>r.out),inn=now.find(r=>!r.out);if(inn)c.inRot=inn;
 if(out){c.postRot=out;c.preRet=c.ret;c.phase=`On rotation (post-IMM) · ${trWhere(out)}`;c.pk="rot";c.atRic=false;c.rotSite=out.place||"Outside RIC";
  if(out.end){c.ret=out.end;c.toRet=Math.max(days(P(out.end),TODAY),0)}}}catch(e){}return c}}

/* ---------- 1 and 3: the Rotations panel on the PGT's profile ---------- */
function rotPanelHtml(p){const c=CUR.get(p.id)||cur(p),sp=specOf(p.spec)||{},can=!isViewer()&&p.reg!=="Pending",r=preRot(p),T=trOf(p.id);
 let pre;
 if(!sp.rotational)pre=`<p style="margin:0">None: ${esc(p.spec)} trains entirely at RIC <span class="subt">(rule in Settings → Specialties and programmes)</span>.</p>`;
 else if(p.noRot)pre=`<p style="margin:0">None: kept at RIC for the whole training (set for this PGT).</p>${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small" data-act="rr-norot" data-id="${p.id}" data-v="0">Follow the rotation rule again</button></div>`:""}`;
 else{const hand=!!(r&&(r.start||r.ret)),st=!c.rotStart?"":TODAY<P(c.rotStart)?"Not started":c.ret&&TODAY>=P(c.ret)?"Back at RIC":"On rotation";
  pre=`<dl class="kv"><dt>Where</dt><dd>${esc(r&&r.site?siteName(r.site):"Not recorded")}</dd><dt>Dates</dt><dd>${fd(c.rotStart)} – ${fd(c.preRet||c.ret)} ${hand?'<span class="pill p-pause">Set by hand</span>':'<span class="pill p-done">From the rule</span>'}</dd>${st?`<dt>Now</dt><dd>${st}</dd>`:""}</dl>
  ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small" data-act="rot" data-id="${p.id}">Edit dates</button><button class="btn small" data-act="rr-norot" data-id="${p.id}" data-v="1">Not rotating: keep at RIC</button></div>`:""}`}
 const rows=T.map(x=>{const s=trState(x);return`<tr><td>${esc(trWhere(x))}<div class="subt">${x.out?"Outside RIC":"Within RIC"}${x.notes?" · "+esc(x.notes):""}</div></td><td>${fd(x.start)} – ${fd(x.end)}</td><td><span class="pill ${s==="Current"?"p-rot":s==="Upcoming"?"p-pend":"p-done"}">${s}</span></td><td>${can?`<button class="btn small" data-act="tr-edit" data-id="${x.id}">Edit</button>`:""}</td></tr>`}).join("");
 return`<div class="panel" id="pgt-rots" style="display:grid;gap:12px"><h3 style="margin:0">Rotations</h3>
  <div style="display:grid;gap:6px"><b>Pre-IMM rotation</b><span class="subt" style="margin-top:-4px">The first years of training, before the IMM exam</span>${pre}</div>
  <div style="display:grid;gap:6px"><b>Post-IMM rotations</b><span class="subt" style="margin-top:-4px">After coming back to RIC: other departments within RIC, or outside (e.g. thoracic surgery at CMH)</span>
   ${T.length?`<div class="tblwrap"><table><thead><tr><th>Where</th><th>Dates</th><th>Now</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`:`<p class="subt" style="margin:0">None recorded.</p>`}
   ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="tr-add" data-id="${p.id}">Add post-IMM rotation</button></div>`:""}</div></div>`}
{const _v=vPgt;vPgt=function(){let h=_v();const p=DB.pgts.find(x=>x.id===route.id);if(!p||h.includes('id="pgt-rots"'))return h;
 h=h.replace("<dt>Rotation</dt>","<dt>Pre-IMM rotation</dt>").replace('data-act="rot" data-id="'+p.id+'">Add rotation</button>','data-act="rot" data-id="'+p.id+'">Rotation dates</button>');
 const c=CUR.get(p.id);if(c&&c.postRot&&c.preRet)h=h.replace(`<dd>${fd(c.rotStart)} – ${fd(c.ret)}</dd>`,`<dd>${fd(c.rotStart)} – ${fd(c.preRet)}</dd>`);
 if(c&&c.inRot)h=h.replace("<dt>Supervisor</dt>",`<dt>Now rotating in</dt><dd>${esc(trWhere(c.inRot))} until ${fd(c.inRot.end)}</dd><dt>Supervisor</dt>`);
 const i=h.indexOf("<h3>Training</h3>");if(i<0)return h+rotPanelHtml(p);const j=h.indexOf("</dl></div>",i);if(j<0)return h;const k=j+"</dl></div>".length;return h.slice(0,k)+rotPanelHtml(p)+h.slice(k)}}

/* pre-IMM dates: "Rotation dates" edits the PGT's rotation, filled in from the rule the first time */
{const _s=sheetRot;sheetRot=function(p,r){if(!r){const ex=preRot(p);if(ex)return _s(p,ex)}_s(p,r);const f=document.getElementById("sheetform");if(!f)return;
 const h=document.querySelector(".sheet header h2");if(h)h.textContent=`Pre-IMM rotation · Dr. ${p.name}`;
 if(!r){const c=CUR.get(p.id)||cur(p),s=f.querySelector('[name="start"]'),e=f.querySelector('[name="ret"]');if(s&&!s.value&&c.rotStart)s.value=c.rotStart;if(e&&!e.value&&c.ret)e.value=c.preRet||c.ret}
 const fl=f.querySelector(".flag.info");if(fl)fl.textContent="Filled in from the rotation rule for this specialty. Change the dates if the supervisor and HOD decided otherwise, e.g. a CPSP trainee kept at RIC first and sent out later. These dates are used for this PGT instead of the rule."}}

/* post-IMM rotation: add / edit / remove */
function sheetTrot(p,x){const n=!x;x=x||{out:true,place:"",dept:"",start:iso(TODAY),end:"",notes:""};
 const sites=[...new Set([...(DB.sites||[]).map(s=>s.name),...trList().filter(r=>r.out&&r.place).map(r=>r.place)])],units=[...new Set([...(typeof ROT_UNITS!=="undefined"?ROT_UNITS:[]),...trList().map(r=>r.dept).filter(Boolean)])];
 openSheet(n?`Add post-IMM rotation · Dr. ${p.name}`:`Post-IMM rotation · Dr. ${p.name}`,`
 <label class="f">Where<select name="out">${opt([["1","Outside RIC"],["0","Within RIC (another department)"]],x.out?"1":"0")}</select></label>
 <label class="f" data-tr-out>Hospital<input name="place" list="tr-sites" value="${esc(x.place||"")}" placeholder="e.g. CMH Rawalpindi"></label><datalist id="tr-sites">${sites.map(s=>`<option value="${esc(s)}">`).join("")}</datalist>
 <label class="f">Department / unit<input name="dept" list="tr-units" value="${esc(x.dept||"")}" placeholder="e.g. Thoracic Surgery"></label><datalist id="tr-units">${units.map(s=>`<option value="${esc(s)}">`).join("")}</datalist>
 <div class="grid2"><label class="f">From<input type="date" name="start" value="${esc(x.start||"")}"></label><label class="f">Until<input type="date" name="end" value="${esc(x.end||"")}"></label></div>
 <div class="chips">${[1,2,3,6].map(m=>`<button type="button" class="chip" data-trlen="${m}">${m} month${m>1?"s":""}</button>`).join("")}</div>
 <label class="f">Notes <span class="h">optional: office order no., reason</span><textarea name="notes">${esc(x.notes||"")}</textarea></label>
 ${n?"":`<button type="button" class="btn small danger" data-act="tr-del" data-id="${x.id}" style="justify-self:start">Remove this rotation</button>`}`,()=>{
  const out=fv("out")==="1",place=fv("place"),dept=fv("dept"),s=fv("start"),e=fv("end");
  if(out&&!place)return fail("Enter the hospital.");if(!out&&!dept)return fail("Enter the department.");if(!s||!e)return fail("Enter both dates.");if(e<s)return fail("“Until” is before “From”.");
  const rec={pid:p.id,out,place:out?place:"",dept,start:s,end:e,notes:fv("notes")};
  if(n){trList().push({id:uid("TR"),...rec,by:ME,at:new Date().toISOString()});log(`Post-IMM rotation added for Dr. ${p.name}: ${trWhere(rec)}, ${fd(s)} – ${fd(e)}`,"pgt-"+p.id)}
  else{Object.assign(x,rec,{upd:{at:new Date().toISOString(),by:ME}});log(`Post-IMM rotation changed for Dr. ${p.name}: ${trWhere(rec)}, ${fd(s)} – ${fd(e)}`,"pgt-"+p.id)}
  toast("Rotation saved");return true},n?"Add":"Save");
 const sync=()=>{const o=document.querySelector('#sheetform [name="out"]');const l=document.querySelector("#sheetform [data-tr-out]");if(o&&l)l.hidden=o.value!=="1"};sync();document.querySelector('#sheetform [name="out"]')?.addEventListener("change",sync)}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="tr-add"],[data-act="tr-edit"],[data-act="tr-del"],[data-act="rr-norot"],[data-trlen]');if(!b||!DB)return;
 if(b.dataset.trlen){const f=document.getElementById("sheetform"),s=f&&f.querySelector('[name="start"]').value;if(!s){fail("Choose the start date first.");return}const d=P(s);d.setMonth(d.getMonth()+ +b.dataset.trlen);d.setDate(d.getDate()-1);f.querySelector('[name="end"]').value=iso(d);return}
 if(isViewer())return;const a=b.dataset.act;
 if(a==="tr-add"){const p=DB.pgts.find(x=>x.id===b.dataset.id);if(p)sheetTrot(p);return}
 if(a==="tr-edit"){const x=trList().find(r=>r.id===b.dataset.id),p=x&&DB.pgts.find(q=>q.id===x.pid);if(p)sheetTrot(p,x);return}
 if(a==="tr-del"){if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again to remove";return}const x=trList().find(r=>r.id===b.dataset.id);if(!x)return;const p=DB.pgts.find(q=>q.id===x.pid);
  DB.trots=trList().filter(r=>r!==x);log(`Post-IMM rotation removed for Dr. ${p?p.name:"?"}: ${trWhere(x)}`,"pgt-"+x.pid);persist();closeSheet();toast("Removed");render();return}
 if(a==="rr-norot"){const p=DB.pgts.find(x=>x.id===b.dataset.id);if(!p)return;if(b.dataset.v==="1")p.noRot=true;else delete p.noRot;
  log(`Dr. ${p.name}: ${p.noRot?"kept at RIC for the whole training (no pre-IMM rotation)":"follows the rotation rule again"}`,"pgt-"+p.id);persist();render();toast("Saved")}});
/* ---------- 2. rotation rules in Settings ---------- */
const RR_F=[[0,"FCPS: years outside RIC first","then the rest of the training at RIC"],[2,"UHS: years at RIC first",""],[3,"UHS: then years outside RIC","then the rest at RIC"]];
function rotRulesPanel(){const S=DB.specs.filter(s=>s.active&&s.teaching),can=isAdmin();
 return`<div class="panel" id="set-rotrules" style="display:grid;gap:10px"><h3 style="margin:0">Rotation rules (pre-IMM)</h3>
 <p class="subt" style="margin:0">Where PGTs spend their first years, before the IMM exam. The dates on each PGT's profile are worked out from these, unless set by hand for that PGT. Changing a rule moves the dates of every PGT that follows it.</p>
 <div class="tblwrap"><table class="rr-tbl"><thead><tr><th>Specialty</th><th>Rotates</th>${RR_F.map(([i,l,h])=>`<th>${esc(l)}${h?`<div class="subt">${esc(h)}</div>`:""}</th>`).join("")}</tr></thead><tbody>
 ${S.map(s=>{const r=s.rule||[2,3,.5,1.5,3],hasF=s.dur&&s.dur.FCPS,hasU=s.dur&&(s.dur["UHS (MS)"]||s.dur["UHS (MD)"]);
  return`<tr><td><b>${esc(s.name)}</b></td><td><input type="checkbox" data-rrspec="${esc(s.name)}" data-rr="rot" ${s.rotational?"checked":""} ${can?"":"disabled"} aria-label="${esc(s.name)} rotates"></td>
   ${RR_F.map(([i,l])=>{const off=!s.rotational||(i===0?!hasF:!hasU);return`<td><input type="number" min="0" max="5" step="0.5" style="width:76px" data-rrspec="${esc(s.name)}" data-rr="${i}" value="${r[i]??""}" ${can&&!off?"":"disabled"} aria-label="${esc(s.name)}: ${esc(l)}">${off?`<div class="subt">${!s.rotational?"at RIC":"not offered"}</div>`:""}</td>`}).join("")}</tr>`}).join("")}</tbody></table></div>
 ${can?"":`<p class="subt" style="margin:0">Only an Admin can change the rules.</p>`}</div>`}
document.addEventListener("change",e=>{const t=e.target;if(!t.dataset||!t.dataset.rr||!DB||!isAdmin())return;const s=specOf(t.dataset.rrspec);if(!s)return;
 if(t.dataset.rr==="rot"){s.rotational=t.checked;log(`Rotation rule: ${s.name} ${s.rotational?"rotates":"trains entirely at RIC"}`)}
 else{const v=+t.value,i=+t.dataset.rr;if(t.value===""||isNaN(v)||v<0||v>5){toast("Enter years from 0 to 5");render();return}s.rule=(s.rule||[2,3,.5,1.5,3]).slice();const old=s.rule[i];s.rule[i]=v;log(`Rotation rule: ${s.name}, ${RR_F.find(f=>f[0]===i)[1]}: ${old} → ${v} years`)}
 persist();render();toast("Rule saved")});

/* ---------- 4. rotating trainees: the time to mark attendance on the kiosk ---------- */
const rotWinDef=()=>{const w=DB.settings&&DB.settings.rotWin;return w&&w.from&&w.to?w:null};
const rotWinOf=v=>{if(!v||v.kind==="obs")return null;const w=v.attWin;if(w&&w.any)return null;if(w&&w.from&&w.to)return w;return rotWinDef()};
const rotWinOpen=(v,now)=>{const w=rotWinOf(v);if(!w)return true;const t=(now||new Date()).toTimeString().slice(0,5);return t>=w.from&&t<=w.to};
const rotWinTxt=v=>{const w=rotWinOf(v);return w?`${w.from}–${w.to}`:"any time"};
function rotAttPanel(){const w=rotWinDef(),can=!isViewer();
 return`<div class="panel" id="set-rotatt" style="display:grid;gap:8px"><h3 style="margin:0">Rotating trainees: attendance time</h3>
 <p style="margin:0">The usual time when rotating trainees can mark attendance on the kiosk: <b>${w?`${w.from}–${w.to}`:"any time"}</b>. A different time can be set for each trainee on their profile. Staff can mark attendance at any time.</p>
 ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small" data-act="rw-def">Change</button></div>`:""}</div>`}
function sheetRotWin(v){const def=rotWinDef(),cur0=v?(v.attWin||null):def,mode=v?(cur0&&cur0.any?"any":cur0&&cur0.from?"own":"usual"):(def?"own":"any"),w=(cur0&&cur0.from?cur0:def)||{from:"08:00",to:"10:00"};
 const modes=v?[["usual",`The usual time (${def?`${def.from}–${def.to}`:"any time"})`],["own","A time for this trainee"],["any","Any time"]]:[["any","Any time"],["own","Only between these times"]];
 openSheet(v?`Attendance time · Dr. ${v.name}`:"Rotating trainees: usual attendance time",`<p class="subt" style="margin:0">${v?"When this trainee can mark attendance on the kiosk.":"When rotating trainees can mark attendance on the kiosk, unless a different time is set for a trainee."} After the time, the kiosk says to ask the DME&T office; staff can still mark it.</p>
 <div style="display:grid;gap:6px">${modes.map(([k,l])=>`<label class="check2"><input type="radio" name="rwmode" value="${k}" ${k===mode?"checked":""}> ${esc(l)}</label>`).join("")}</div>
 <div class="grid2" id="rw-times"><label class="f">From<input type="time" name="rwfrom" value="${esc(w.from)}"></label><label class="f">Until<input type="time" name="rwto" value="${esc(w.to)}"></label></div>`,()=>{
  const m=(document.querySelector('#sheetform [name="rwmode"]:checked')||{}).value,a=fv("rwfrom"),b=fv("rwto");
  if(m==="own"){if(!a||!b)return fail("Set both times.");if(b<=a)return fail("“Until” must be after “From”.")}
  if(v){if(m==="usual")delete v.attWin;else if(m==="any")v.attWin={any:true};else v.attWin={from:a,to:b};log(`Attendance time for rotating trainee Dr. ${v.name}: ${rotWinTxt(v)}`,"rot-"+v.id)}
  else{DB.settings.rotWin=m==="own"?{from:a,to:b}:null;log(`Rotating trainees: usual attendance time ${m==="own"?a+"–"+b:"any time"}`)}
  toast("Attendance time saved");return true});
 const sync=()=>{const m=(document.querySelector('#sheetform [name="rwmode"]:checked')||{}).value,t=document.getElementById("rw-times");if(t)t.hidden=m!=="own"};sync();
 document.querySelectorAll('#sheetform [name="rwmode"]').forEach(r=>r.addEventListener("change",sync))}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="rw-def"],[data-act="rw-one"]');if(!b||!DB||isViewer())return;
 if(b.dataset.act==="rw-def")return sheetRotWin(null);const v=visList().find(x=>x.id===b.dataset.id);if(v)sheetRotWin(v)});
/* the profile: the time, with a button to change it */
{const _v=vRot;vRot=function(){const h=_v(),v=visList().find(x=>x.id===route.id);if(!v||v.kind==="obs")return h;const can=!isViewer(),w=rotWinOf(v);
 const pnl=`<div class="panel" id="rot-att-time"><h3>Attendance time</h3><p style="margin:0">Kiosk: <b>${esc(rotWinTxt(v))}</b>${v.attWin?(v.attWin.any?" (set for this trainee)":" (set for this trainee)"):w?" (the usual time)":""}.</p>${can?`<div style="margin-top:8px"><button class="btn small" data-act="rw-one" data-id="${v.id}">Change</button></div>`:""}</div>`;
 const a='<div class="panel"><h3>Attendance PIN</h3>';return h.includes(a)?h.replace(a,pnl+a):h.replace("</dl></div>","</dl></div>"+pnl)}}
/* the kiosk: show each trainee's time, refuse outside it */
function rotKioskMarks(){if(route.v!=="kiosk")return;const now=new Date();
 document.querySelectorAll("[data-kio-sel]").forEach(b=>{const v=visList().find(x=>x.id===b.dataset.kioSel);if(!v||v.kind==="obs"||b.dataset.rwin||!rotWinOf(v))return;b.dataset.rwin="1";const open=rotWinOpen(v,now),sp=b.querySelector("span");
  if(sp)sp.insertAdjacentHTML("beforeend",` · ${open?"":"closed now · "}${rotWinTxt(v)}`);if(!open)b.classList.add("kio-closed")})}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{rotKioskMarks()}catch(e){}return r}}
document.addEventListener("click",e=>{if(route.v!=="kiosk")return;let v=null;const s=e.target.closest("[data-kio-sel]");
 if(s)v=visList().find(x=>x.id===s.dataset.kioSel);
 else{const b=e.target.closest("[data-kio]");if(b&&/^\d$/.test(b.dataset.kio)&&UI.kio&&UI.kio.sel&&UI.kio.pin.length===3)v=visList().find(x=>x.id===UI.kio.sel)}
 if(v&&v.kind!=="obs"&&!rotWinOpen(v)){e.stopImmediatePropagation();e.preventDefault();const w=rotWinOf(v);kioMsg(false,`Attendance time: ${w.from}–${w.to}`,`Dr. ${v.name}, you can mark your attendance only between ${w.from} and ${w.to}. Please ask the DME&T office.`)}},true);

/* ---------- Settings: where the two new panels go ---------- */
{const _p=stRotOffPanel;stRotOffPanel=function(){return _p()+rotRulesPanel()+rotAttPanel()}}
{const g=ST_GROUPS.find(x=>x[0]==="specs");if(g&&!g[3].includes("set-rotrules"))g[3].push("set-rotrules");const t=ST_GROUPS.find(x=>x[0]==="trainees");if(t&&!t[3].includes("set-rotatt"))t[3].splice(t[3].indexOf("set-rotoff")+1,0,"set-rotatt")}
