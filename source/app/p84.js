/* =====================================================================
   P84 · LOCKERS
   The cardiology lockers allotted to PGTs: 24 by default (upper row 1–12,
   lower row 1–12), a security deposit of PKR 500 each. Rows, numbers,
   deposit and place are in DB.settings.lockers. Allotments in DB.lockers
   (its own collection; no SQL):
   {id,lk,pid|"",name,mobile,spec,from,keys,dep:{amt,on,rcpt,by}|null,
    end:{on,amt,how,note,by}|null,note,at,by,log}
   A locker is Vacant, Deposit pending (allotted, deposit not yet paid),
   Allotted, or Out of order (DB.settings.lockers.off). Vacating records
   whether the deposit was refunded or kept.
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("lockers"))ARR_COLLS.push("lockers");
const LK_DEF={place:"Cardiology lockers",dep:500,rows:[{k:"U",label:"Upper row",n:12},{k:"L",label:"Lower row",n:12}],off:[]};
const lkCfg=()=>{const c={...LK_DEF,...((DB.settings&&DB.settings.lockers)||{})};c.rows=(c.rows&&c.rows.length?c.rows:LK_DEF.rows);c.off=c.off||[];return c};
const lkAll=()=>{if(!DB.lockers)DB.lockers=[];return DB.lockers};
const lkIds=()=>lkCfg().rows.flatMap(r=>Array.from({length:+r.n||0},(_,i)=>r.k+(i+1)));
const lkLabel=id=>{const r=lkCfg().rows.find(x=>id.startsWith(x.k)&&/^\d+$/.test(id.slice(x.k.length)));return r?`${r.label.replace(/ row$/i,"")} ${id.slice(r.k.length)}`:id};
const lkCur=id=>lkAll().find(a=>a.lk===id&&!a.end);
const lkWho=a=>a?(a.pid?(()=>{const p=DB.pgts.find(x=>x.id===a.pid);return p?"Dr. "+p.name:a.name||"PGT"})():a.name||"—"):"";
const lkPgt=a=>a&&a.pid?DB.pgts.find(x=>x.id===a.pid):null;
const lkMob=a=>{if(!a)return"";const p=lkPgt(a);return a.mobile||(p?p.mobile||p.mobile2||"":"")};
function lkState(id){if(lkCfg().off.includes(id)&&!lkCur(id))return"Out of order";const a=lkCur(id);if(!a)return"Vacant";return a.dep?"Allotted":"Deposit pending"}
const LK_PILL={Vacant:"p-done",Allotted:"p-ric","Deposit pending":"p-pend","Out of order":"p-bad"};
const LK_COL={Vacant:"var(--line)",Allotted:"var(--ok)","Deposit pending":"var(--gold)","Out of order":"var(--bad)"};
const pkr=n=>"PKR "+(+n||0).toLocaleString("en-PK");
/* PGTs who have left training (or paused) but still hold a locker */
const lkGone=a=>{const p=lkPgt(a);if(!p)return false;const c=CUR.get(p.id)||{};return c.active===false||!!c.departed};
function lkLog(a,what){a.log=a.log||[];a.log.unshift({at:new Date().toISOString(),by:ME,what});log(`Locker ${lkLabel(a.lk)}: ${what}`,"lockers")}

/* ---------- the page ---------- */
UI.lkF=UI.lkF||"All";
function vLockers(){const C=lkCfg(),ids=lkIds(),can=!isViewer(),S=ids.map(id=>({id,st:lkState(id),a:lkCur(id)}));
 const n=k=>S.filter(x=>x.st===k).length,held=lkAll().filter(a=>a.dep&&!a.end).reduce((s,a)=>s+(+a.dep.amt||0),0),gone=lkAll().filter(a=>!a.end&&lkGone(a));
 const tile=x=>`<button type="button" class="lk-tile" data-lk="${x.id}" title="${esc(lkLabel(x.id))}: ${esc(x.st)}${x.a?" · "+esc(lkWho(x.a)):""}" style="border-top:5px solid ${LK_COL[x.st]}"><b>${esc(x.id)}</b><span>${x.a?esc(lkWho(x.a).replace(/^Dr\. /,"")):esc(x.st)}</span>${x.a&&!x.a.dep?'<i>deposit due</i>':""}</button>`;
 const F=UI.lkF,list=S.filter(x=>x.a).filter(x=>F==="All"||x.st===F);
 return`<div class="head"><div><h2>Lockers</h2><p>${esc(C.place)}: ${ids.length} lockers. Security deposit ${pkr(C.dep)} each, returned when the locker is given back.</p></div>
 <div class="actions">${xbtn("lockers")}${can?`<button class="btn" data-act="lk-set">Locker settings</button>`:""}</div></div>
 <div class="kpis small"><div class="kpi"><span class="n" id="lk-n-all">${n("Allotted")}</span><span class="l">Allotted</span></div><div class="kpi"><span class="n" id="lk-n-pend">${n("Deposit pending")}</span><span class="l">Deposit pending</span></div><div class="kpi"><span class="n" id="lk-n-vac">${n("Vacant")}</span><span class="l">Vacant</span></div><div class="kpi"><span class="n" id="lk-held">${pkr(held)}</span><span class="l">Deposits held</span></div></div>
 ${gone.length?`<div class="flag warn" id="lk-gone"><b>${gone.length} locker${gone.length===1?"":"s"} still with PGTs who have left training or paused:</b> ${gone.map(a=>`<a href="#" data-lk="${a.lk}">${esc(lkLabel(a.lk))} (${esc(lkWho(a))})</a>`).join(", ")}. Get the key back and settle the deposit.</div>`:""}
 <div class="panel" style="display:grid;gap:12px;min-width:0"><div class="toolbar" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h3 style="margin:0">Tap a locker</h3><span class="legend">${Object.entries(LK_COL).map(([k,c])=>`<span><i style="background:${c}"></i>${k}</span>`).join("")}</span></div>
  ${C.rows.map(r=>`<div style="display:grid;gap:6px;min-width:0"><b style="font-size:13px">${esc(r.label)}</b><div class="lk-row" id="lk-row-${esc(r.k)}">${S.filter(x=>x.id.startsWith(r.k)&&/^\d+$/.test(x.id.slice(r.k.length))).map(tile).join("")}</div></div>`).join("")}</div>
 <div class="panel flush"><div class="head" style="padding:14px 16px 0;flex-wrap:wrap;gap:8px"><h3 style="margin:0">Allotted lockers</h3><div class="chips">${["All","Allotted","Deposit pending"].map(k=>`<button class="chip" data-lkf="${k}" aria-pressed="${F===k}">${k}</button>`).join("")}</div></div>
 <div class="tblwrap"><table id="lk-list"><thead><tr><th>Locker</th><th>Allotted to</th><th>Since</th><th>Deposit</th><th>Keys</th></tr></thead><tbody>
 ${list.map(x=>{const a=x.a,p=lkPgt(a);return`<tr class="click" data-lk="${x.id}"><td><b>${esc(lkLabel(x.id))}</b></td><td>${p?`<a href="#pgt-${p.id}">Dr. ${esc(p.name)}</a><div class="subt">${esc(p.spec)}</div>`:`${esc(a.name||"")}<div class="subt">${esc(a.spec||"")}</div>`}${lkGone(a)?'<span class="pill p-bad">Left training</span>':""}</td><td>${fd(a.from)}</td>
  <td>${a.dep?`${pkr(a.dep.amt)}<div class="subt">${fd(a.dep.on)}${a.dep.rcpt?" · receipt "+esc(a.dep.rcpt):""}</div>`:'<span class="pill p-pend">Not paid</span>'}</td><td>${a.keys||1}</td></tr>`}).join("")||`<tr><td colspan="5" class="subt">None.</td></tr>`}</tbody></table></div></div>
 ${lkPastHtml()}`}
function lkPastHtml(){const L=lkAll().filter(a=>a.end).sort((a,b)=>String(b.end.on).localeCompare(String(a.end.on)));if(!L.length)return"";
 return`<details class="panel"><summary><b>Past allotments (${L.length})</b></summary><div class="tblwrap"><table id="lk-past"><thead><tr><th>Locker</th><th>Allotted to</th><th>From</th><th>Given back</th><th>Deposit</th></tr></thead><tbody>
 ${L.map(a=>`<tr><td>${esc(lkLabel(a.lk))}</td><td>${esc(lkWho(a))}</td><td>${fd(a.from)}</td><td>${fd(a.end.on)}</td><td>${a.dep?`${esc(a.end.how||"")}${+a.end.amt?" "+pkr(a.end.amt):""}${a.end.note?`<div class="subt">${esc(a.end.note)}</div>`:""}`:"none paid"}</td></tr>`).join("")}</tbody></table></div></details>`}
EXPORTS.lockers=()=>({file:`Lockers ${iso(TODAY)}`,sheets:[
 sheetFrom("Lockers",lkIds().map(id=>{const a=lkCur(id),p=lkPgt(a);return{"Locker":lkLabel(id),"Status":lkState(id),"Allotted to":a?lkWho(a):"","Specialty":a?a.spec||(p?p.spec:""):"","Mobile":a?lkMob(a):"","Since":a?a.from||"":"","Deposit (PKR)":a&&a.dep?+a.dep.amt:"","Deposit date":a&&a.dep?a.dep.on:"","Receipt":a&&a.dep?a.dep.rcpt||"":"","Keys":a?a.keys||1:""}})),
 sheetFrom("Past allotments",lkAll().filter(a=>a.end).map(a=>({"Locker":lkLabel(a.lk),"Allotted to":lkWho(a),"From":a.from,"Given back":a.end.on,"Deposit (PKR)":a.dep?+a.dep.amt:"","Deposit":a.dep?a.end.how||"":"","Refunded (PKR)":+a.end.amt||"","Note":a.end.note||""})))]});

/* ---------- one locker ---------- */
function sheetLocker(id){const a=lkCur(id),st=lkState(id),can=!isViewer(),hist=lkAll().filter(x=>x.lk===id&&x.end).sort((x,y)=>String(y.end.on).localeCompare(String(x.end.on)));
 const H=hist.length?`<details><summary>Earlier (${hist.length})</summary><ul class="cm">${hist.map(x=>`<li>${esc(lkWho(x))}: ${fd(x.from)} to ${fd(x.end.on)}${x.dep?` · deposit ${esc((x.end.how||"").toLowerCase())}`:""}</li>`).join("")}</ul></details>`:"";
 if(!a){if(!can)return openSheet(`Locker ${lkLabel(id)}`,`<p>${esc(st)}.</p>${H}`,()=>true,"Close");
  const C=lkCfg(),P=surPop().slice().sort((x,y)=>x.name.localeCompare(y.name)),has=new Set(lkAll().filter(x=>!x.end&&x.pid).map(x=>x.pid));
  return openSheet(`Allot locker ${lkLabel(id)}`,`${st==="Out of order"?`<div class="flag warn">This locker is marked out of order. <button type="button" class="btn small" data-act="lk-fix" data-lk="${id}">Mark as working</button></div>`:""}
  <label class="f"><span class="req">Allot to</span><select name="pid" id="lk-pid"><option value="">Choose a PGT…</option>${P.map(p=>`<option value="${p.id}">Dr. ${esc(p.name)} · ${esc(p.spec)}${has.has(p.id)?" (has a locker)":""}</option>`).join("")}<option value="__other">Someone else (not on the PGT list)</option></select></label>
  <div id="lk-who" style="display:grid;gap:10px"><label class="f"><span class="req">Name</span><input name="name" id="lk-name" readonly placeholder="Filled in when you choose a PGT"></label><div class="grid2"><label class="f">Mobile<input name="mobile" id="lk-mob" inputmode="tel"></label><label class="f">Department<input name="spec" id="lk-spec"></label></div><p class="subt" id="lk-whonote" style="margin:0">Filled in from the PGT's record; correct them here if needed.</p></div>
  <div class="grid2"><label class="f">Allotted on<input type="date" name="from" value="${iso(TODAY)}"></label><label class="f">Keys given<input type="number" name="keys" min="0" max="5" value="1"></label></div>
  <fieldset class="pfsec" style="min-width:0"><legend>Security deposit</legend><label class="check2"><input type="checkbox" name="paid" id="lk-paid" checked> Deposit received now</label>
   <div class="grid2" id="lk-depf"><label class="f">Amount (PKR)<input type="number" name="amt" min="0" step="50" value="${C.dep}"></label><label class="f">Receipt no. <span class="h">optional</span><input name="rcpt"></label></div></fieldset>
  <label class="f">Note <span class="h">optional</span><input name="note"></label>${H}
  ${st!=="Out of order"?`<p style="margin:0"><button type="button" class="btn link" data-act="lk-broken" data-lk="${id}" style="padding:0">Mark this locker as out of order</button></p>`:""}`,()=>{
   const g=fv,er=t=>{document.getElementById("sheeterr").textContent=t;return false},pid=g("pid");
   if(!pid)return er("Choose who gets the locker.");if(pid==="__other"&&g("name").length<3)return er("Write the name.");const pp=pid==="__other"?null:DB.pgts.find(x=>x.id===pid);
   const paid=document.getElementById("lk-paid").checked,amt=+g("amt");if(paid&&!(amt>=0))return er("Write the deposit amount.");
   const n={id:uid("LK"),lk:id,pid:pid==="__other"?"":pid,name:pid==="__other"?g("name"):"",mobile:g("mobile")||(pp?pp.mobile||pp.mobile2||"":""),spec:g("spec")||(pp?pp.spec||"":""),from:g("from")||iso(TODAY),keys:+g("keys")||0,
    dep:paid?{amt,on:g("from")||iso(TODAY),rcpt:g("rcpt"),by:ME}:null,end:null,note:g("note"),at:new Date().toISOString(),by:ME,log:[]};
   lkAll().push(n);lkLog(n,`allotted to ${lkWho(n)}${paid?`, deposit ${pkr(amt)} received`:", deposit not yet paid"}`);toast(`Locker ${lkLabel(id)} allotted`)},"Allot")}
 const p=lkPgt(a);
 openSheet(`Locker ${lkLabel(id)}`,`<div class="flag" style="display:grid;gap:2px"><b>${p?`<a href="#pgt-${p.id}">Dr. ${esc(p.name)}</a>`:esc(a.name||"")}</b><span class="subt">${esc(a.spec||(p?p.spec:""))}${lkMob(a)?" · "+esc(lkMob(a)):""}</span><span>Since ${fd(a.from)} · ${a.keys||0} key${a.keys===1?"":"s"}${a.note?` · ${esc(a.note)}`:""}</span></div>
  ${lkGone(a)?`<div class="flag warn">This PGT has left training or paused. Get the key back and settle the deposit.</div>`:""}
  <fieldset class="pfsec" style="min-width:0"><legend>Security deposit</legend>${a.dep?`<p style="margin:0">${pkr(a.dep.amt)} received on ${fd(a.dep.on)}${a.dep.rcpt?`, receipt ${esc(a.dep.rcpt)}`:""}.</p>`
   :can?`<p style="margin:0" class="d-amber">Not paid yet.</p><div class="grid2"><label class="f">Amount (PKR)<input type="number" name="amt" min="0" step="50" value="${lkCfg().dep}"></label><label class="f">Received on<input type="date" name="on" value="${iso(TODAY)}"></label></div><label class="f">Receipt no. <span class="h">optional</span><input name="rcpt"></label><button type="button" class="btn small primary" data-act="lk-dep" data-id="${a.id}" style="justify-self:start">Deposit received</button>`:`<p style="margin:0">Not paid yet.</p>`}</fieldset>
  ${can?`<fieldset class="pfsec" style="min-width:0"><legend>Locker given back</legend><div class="grid2"><label class="f">Given back on<input type="date" name="eon" value="${iso(TODAY)}"></label>
   ${a.dep?`<label class="f">Deposit<select name="how" id="lk-how">${opt(["Refunded","Kept (key lost or damage)","Kept (not collected)"],"Refunded")}</select></label>`:""}</div>
   ${a.dep?`<label class="f">Amount refunded (PKR)<input type="number" name="ramt" min="0" step="50" value="${a.dep.amt}"></label>`:""}<label class="f">Note <span class="h">optional</span><input name="enote"></label>
   <button type="button" class="btn small" data-act="lk-end" data-id="${a.id}" style="justify-self:start">Mark the locker as vacated</button></fieldset>`:""}${H}`,()=>true,"Close")}
document.addEventListener("click",e=>{const t=e.target.closest("[data-lk],[data-lkf],[data-act^='lk-']");if(!t||!DB||document.body.classList.contains("public"))return;
 if(t.dataset.lkf){UI.lkF=t.dataset.lkf;return render()}
 const a=t.dataset.act;if(!a&&t.dataset.lk){if(e.target.closest("a[href^='#pgt-']"))return;e.preventDefault();return sheetLocker(t.dataset.lk)}
 e.preventDefault();e.stopImmediatePropagation();if(isViewer())return;
 if(a==="lk-set")return sheetLkSet();
 const er=s=>{const x=document.getElementById("sheeterr");if(x)x.textContent=s};
 if(a==="lk-broken"||a==="lk-fix"){const C=lkCfg(),off=C.off.filter(x=>x!==t.dataset.lk);if(a==="lk-broken")off.push(t.dataset.lk);DB.settings.lockers={...C,off};log(`Locker ${lkLabel(t.dataset.lk)} ${a==="lk-broken"?"marked out of order":"marked as working"}`,"lockers");persist();closeSheet();return render()}
 const L=lkAll().find(x=>x.id===t.dataset.id);if(!L)return;
 if(a==="lk-dep"){const amt=+fv("amt");if(!(amt>=0)||fv("amt")==="")return er("Write the amount.");L.dep={amt,on:fv("on")||iso(TODAY),rcpt:fv("rcpt"),by:ME};lkLog(L,`deposit ${pkr(amt)} received from ${lkWho(L)}`);persist();toast("Deposit recorded");closeSheet();return render()}
 if(a==="lk-end"){const on=fv("eon")||iso(TODAY);if(on<L.from)return er("The date is before the locker was allotted.");
  const how=L.dep?fv("how"):"",ramt=L.dep?(how==="Refunded"?+fv("ramt"):0):0;if(L.dep&&how==="Refunded"&&!(ramt>=0))return er("Write the amount refunded.");
  L.end={on,how:how.replace(/ \(.*\)$/,""),amt:ramt,note:[how.match(/\((.*)\)/)?.[1],fv("enote")].filter(Boolean).join("; "),by:ME};
  lkLog(L,`given back by ${lkWho(L)}${L.dep?`; deposit ${how.toLowerCase()}${ramt?" "+pkr(ramt):""}`:""}`);persist();toast(`Locker ${lkLabel(L.lk)} is vacant`);closeSheet();return render()}},true);
document.addEventListener("change",e=>{if(e.target.id==="lk-pid"){const v=e.target.value,p=v&&v!=="__other"?DB.pgts.find(x=>x.id===v):null,$=i=>document.getElementById(i);
  if($("lk-name")){$("lk-name").value=p?"Dr. "+p.name:"";$("lk-name").readOnly=v!=="__other";$("lk-mob").value=p?p.mobile||p.mobile2||"":"";$("lk-spec").value=p?p.spec||"":"";
   $("lk-name").placeholder=v==="__other"?"Full name":"Filled in when you choose a PGT";$("lk-whonote").textContent=v==="__other"?"Someone not on the PGT list: write their details.":p&&!(p.mobile||p.mobile2)?"No mobile number in this PGT's record: write it here.":"Filled in from the PGT's record; correct them here if needed.";if(v==="__other")$("lk-name").focus()}}
 if(e.target.id==="lk-paid"){const d=document.getElementById("lk-depf");if(d)d.hidden=!e.target.checked}});
function sheetLkSet(){const C=lkCfg();
 openSheet("Locker settings",`<label class="f">Place<input name="place" value="${esc(C.place)}"></label><label class="f">Security deposit (PKR)<input type="number" name="dep" min="0" step="50" value="${C.dep}"></label>
  ${C.rows.map((r,i)=>`<div class="grid2"><label class="f">Row ${i+1} name<input name="rl${i}" value="${esc(r.label)}"></label><label class="f">Lockers in this row<input type="number" name="rn${i}" min="0" max="60" value="${r.n}"></label></div>`).join("")}
  <p class="subt" style="margin:0">Lockers are numbered ${C.rows.map(r=>`${r.k}1, ${r.k}2…`).join(" and ")}. Lowering a number does not remove a locker that is allotted.</p>`,()=>{
  const rows=C.rows.map((r,i)=>{const used=Math.max(0,...lkAll().filter(a=>!a.end&&a.lk.startsWith(r.k)).map(a=>+a.lk.slice(r.k.length)||0));return{...r,label:fv("rl"+i)||r.label,n:Math.max(used,Math.min(60,+fv("rn"+i)||0))}});
  DB.settings.lockers={...C,place:fv("place")||C.place,dep:+fv("dep")||0,rows};log("Locker settings changed","lockers");toast("Saved")})}

/* ---------- on the PGT's profile ---------- */
{const _v=vPgt;vPgt=function(){const h=_v(),p=DB.pgts.find(x=>x.id===route.id);if(!p||h.includes('id="pgt-locker"'))return h;const a=lkAll().find(x=>x.pid===p.id&&!x.end);if(!a)return h;
 const s=`<div class="panel" id="pgt-locker" style="display:grid;gap:4px"><h3 style="margin:0">Locker</h3><p style="margin:0"><a href="#lockers">${esc(lkLabel(a.lk))}</a> since ${fd(a.from)} · ${a.dep?`deposit ${pkr(a.dep.amt)} paid`:'<span class="d-amber">deposit not paid</span>'}</p></div>`;
 const k='<div class="panel"><h3>Personal</h3>';return h.includes(k)?h.replace(k,s+k):h+s}}

/* ---------- menu ---------- */
{const i=NAVG.findIndex(n=>n[1]==="rotating");if(i>=0&&!NAVG.some(n=>n[1]==="lockers"))NAVG.splice(i+1,0,[NAVG[i][0],"lockers","Lockers"])}
if(typeof NAV_ICON==="object"&&NAV_ICON)NAV_ICON.lockers=NAV_ICON.credentials||NAV_ICON.status||"";
if(typeof HC_LIST==="object"&&HC_LIST)HC_LIST.lockers="vLockers";
