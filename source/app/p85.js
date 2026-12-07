/* =====================================================================
   P85 · ASK FOR A TASK UPDATE BY NOTIFICATION
   "Ask for an update" on a task now offers a notification (the bell in
   the app, and the phone if the person has turned phone notifications
   on), WhatsApp, or both. It sets t.asked as the WhatsApp request does,
   so the existing "task_ask" notification (p69.js, and dme_push_pending
   in 10_push.sql) goes out; the reply comes back as "task_reply".
   t.asked.via: "app" or "app+wa" (older requests have none: WhatsApp).
   The Tasks page also asks everyone with late tasks at once.
   ===================================================================== */
const tnLate=()=>visibleTasks().filter(t=>t.status!=="Done"&&t.assignee&&t.assignee!==ME&&tOverdue(t)&&!taskAsked(t));
function tnAsk(t,via){t.asked={at:new Date().toISOString(),by:ME,via};tlog(t,`Update requested from ${t.assignee} by notification`);log(`Task "${t.title}": update requested from ${t.assignee} by notification`,"task-"+t.id)}
function sheetTaskAsk(t){const st=staffOf(t.assignee),num=st&&st.mobile;
 openSheet("Ask for an update",`<p class="subt" style="margin:0">From <b>${esc(t.assignee)}</b> on “${esc(t.title)}”.</p>
  <div class="f"><span>How</span><div class="chips srad" style="display:grid;gap:6px">
   <label class="chip"><input type="radio" name="how" value="app" checked> Notification: in the app, and on their phone</label>
   <label class="chip"><input type="radio" name="how" value="app+wa"> Notification and WhatsApp</label>
   <label class="chip"><input type="radio" name="how" value="wa"> WhatsApp only</label></div></div>
  <p class="subt" style="margin:0">The notification shows under the bell when ${esc(firstName(t.assignee))} opens the app. It reaches their phone if they have turned on phone notifications (bell → “On my phone”).${num?"":` No WhatsApp number is saved for ${esc(t.assignee)}.`}</p>`,()=>{
  const how=(document.querySelector('#sheetform [name="how"]:checked')||{}).value||"app";
  if(how==="wa"){setTimeout(()=>sheetTaskWa(t,"ask"),0);return true}
  tnAsk(t,how);toast(`${firstName(t.assignee)} will get a notification`);
  if(how==="app+wa")setTimeout(()=>{sheetTaskWa(t,"ask");/* the WhatsApp form sets t.asked again; keep that it also went as a notification */
   const S=SHEET;if(S){const f=S.onSave;S.onSave=()=>{const r=f();if(r!==false&&t.asked)t.asked.via="app+wa";return r}}},0);return true},"Ask")}
/* the button on the task page asks how; the WhatsApp form stays for "WhatsApp only" */
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="tw-ask"]');if(!b||!DB||isViewer())return;const t=visibleTasks().find(x=>x.id===route.id);if(!t)return;
 e.preventDefault();e.stopImmediatePropagation();sheetTaskAsk(t)},true);
/* say how the request went */
{const _v=vTask;vTask=function(){let h=_v();const t=visibleTasks().find(x=>x.id===route.id);const a=t&&taskAsked(t);if(!a||t.assignee===ME)return h;
 const how=a.via==="app"?" by notification":a.via==="app+wa"?" by notification and WhatsApp":" on WhatsApp";
 return h.replace(`<div class="flag info">Update requested from ${esc(t.assignee)} on ${fdt(a.at)}; no reply yet.</div>`,`<div class="flag info" id="tn-asked">Update requested from ${esc(t.assignee)}${how} on ${fdt(a.at)}; no reply yet.</div>`)}}
/* tasks page: ask everyone with late tasks */
{const _v=vTasks;vTasks=function(){const h=_v();if(isViewer())return h;const L=tnLate();if(!L.length)return h;
 return h.replace('<button class="btn primary" data-act="t-new">New task</button>',`<button class="btn" data-act="tn-late">Ask for updates on ${L.length} late task${L.length===1?"":"s"}</button><button class="btn primary" data-act="t-new">New task</button>`)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="tn-late"]');if(!b||!DB||isViewer())return;e.preventDefault();e.stopImmediatePropagation();const L=tnLate();if(!L.length)return;
 openSheet("Ask for updates on late tasks",`<p class="subt" style="margin:0">Each person gets a notification for each of their late tasks (in the app, and on their phone if turned on).</p>
  <div style="display:grid;gap:6px">${L.map(t=>`<label class="check2"><input type="checkbox" name="tn" value="${esc(t.id)}" checked> <span><b>${esc(t.assignee)}</b>: ${esc(t.title)} <span class="subt">· due ${fd(t.due)}</span></span></label>`).join("")}</div>`,()=>{
  const ids=[...document.querySelectorAll('#sheetform [name="tn"]:checked')].map(x=>x.value);if(!ids.length){document.getElementById("sheeterr").textContent="Tick at least one task.";return false}
  ids.forEach(id=>{const t=DB.tasks.find(x=>x.id===id);if(t)tnAsk(t,"app")});toast(`${ids.length} update request${ids.length===1?"":"s"} sent as notifications`);return true},"Send notifications")});
