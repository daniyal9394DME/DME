
/* =====================================================================
   P66 · PGTs CHANGED BY THE WRONG ROTATION FORM
   Until this fix, "Add rotation" / editing a rotation on a PGT's profile
   opened the rotating-trainee form (two functions shared the name
   sheetRot). Saving it wrote that form's fields (training start and end,
   specialty, supervisor, contact details) onto the PGT. Each such save
   was logged as "Rotating trainee edited" with the PGT's id. Data checks
   lists those PGTs so their details can be checked and corrected.
   ===================================================================== */
function rotFixList(){if(!DB||!Array.isArray(DB.audit))return[];const done=(DB.settings&&DB.settings.rotFixChecked)||{},by={};
 DB.audit.forEach(a=>{const m=/^rot-(\w+)$/.exec(a.ref||"");if(!m||!/^Rotating trainee edited/.test(a.what||""))return;const p=DB.pgts.find(x=>x.id===m[1]);if(!p||done[p.id])return;(by[p.id]=by[p.id]||{p,at:[]}).at.push(a)});
 return Object.values(by)}
function rotFixPanel(){const L=rotFixList();if(!L.length)return"";const can=!isViewer();
 return`<div class="panel" style="display:grid;gap:10px;border-color:var(--bad)"><h3 style="margin:0">Check these trainees' details · ${L.length}</h3>
 <p style="margin:0">A fault in an earlier version opened the wrong form from "Add rotation" on these profiles, and saving it may have changed their <b>training start and end, specialty, programme, supervisor and contact details</b>. Please compare each with the trainee's file and correct it with Edit details. The fault is fixed.</p>
 <div class="tblwrap"><table><thead><tr><th>Trainee</th><th>Changed on</th><th></th></tr></thead><tbody>${L.map(({p,at})=>`<tr><td>${pgtName(p)}<div class="subt">${esc(p.code||"no ID")} · ${esc(p.spec||"")} · start ${p.start?fd(p.start):"—"}</div></td><td>${at.map(a=>`${fdt(a.at)}${a.by?` <span class="subt">by ${esc(a.by)}</span>`:""}`).join("<br>")}</td>
  <td style="white-space:nowrap"><a class="btn small" href="#pgt-${p.id}">Open</a>${can?` <button class="btn small" data-act="rotfix-ok" data-id="${p.id}">Checked</button>`:""}</td></tr>`).join("")}</tbody></table></div></div>`}
{const _v=vDataCheck;vDataCheck=function(){const h=_v(),pn=rotFixPanel();if(!pn)return h;const i=h.indexOf('<div class="panel"');return i<0?pn+h:h.slice(0,i)+pn+h.slice(i)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="rotfix-ok"]');if(!b||!DB||isViewer())return;const p=DB.pgts.find(x=>x.id===b.dataset.id);if(!p)return;
 DB.settings.rotFixChecked=DB.settings.rotFixChecked||{};DB.settings.rotFixChecked[p.id]={at:new Date().toISOString(),by:ME};log(`Details checked after the rotation-form fault: Dr. ${p.name}`,"pgt-"+p.id);persist();toast("Marked as checked");render()});
/* the dashboard asks for it too */
{const _e=extraAttn;extraAttn=function(){const o=_e();const L=rotFixList();if(L.length)o.unshift([L.length,"bad",`trainee record${L.length>1?"s":""} to check (rotation form fault)`,L.slice(0,3).map(x=>"Dr. "+x.p.name).join(", "),"datacheck"]);return o}}
