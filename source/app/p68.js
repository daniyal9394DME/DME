
/* =====================================================================
   P68 · TASKS ON WHATSAPP
   - Team members get a WhatsApp number (Settings → Team and logins).
   - A new task for someone else can be sent on WhatsApp as soon as it is
     saved; every task has "Send on WhatsApp" and "Ask for an update".
   - The message carries a link to the task itself (#task-<id>): the app
     opens on that task (after signing in, if needed).
   - An update request shows on the task and on the person's dashboard
     until they post an update; then they can send it back on WhatsApp.
   Sends are noted in the task's updates and the audit log.
   ===================================================================== */
const staffOf=n=>(DB&&DB.staff||[]).find(s=>s.name===n);
const taskLink=t=>(typeof LIVE!=="undefined"&&LIVE?pubBase():"https://dme.ric.example/")+"#task-"+t.id;
const firstName=n=>String(n||"").replace(/^(Prof\.?|Dr\.?|Mr\.?|Ms\.?|Mrs\.?|Miss)\s+/i,"").split(" ")[0]||n;
function taskMsg(kind,t,extra){const due=t.due?fd(t.due):"no due date",d=tDue(t),late=d!=null&&d<0?` (${-d} day${d===-1?"":"s"} overdue)`:"";
 if(kind==="send")return`Assalam o Alaikum ${firstName(t.assignee)},\n\nA task has been assigned to you in the DME&T Office:\n*${t.title}*${t.details?"\n"+t.details:""}\nDue: ${due} · Priority: ${t.priority||"Normal"}${t.check&&t.check.length?`\nSteps: ${t.check.map(c=>c.t).join("; ")}`:""}\n\nOpen the task: ${taskLink(t)}\n\n${ME}`;
 if(kind==="ask")return`Assalam o Alaikum ${firstName(t.assignee)},\n\nPlease share an update on this task:\n*${t.title}*\nDue: ${due}${late} · ${tProg(t)}% done\n\nAdd your update here: ${taskLink(t)}\n\nThank you,\n${ME}`;
 return`Update on *${t.title}*:\n${extra||""}\n\n${taskLink(t)}\n${ME}`}
/* the update request waiting on the assignee: asked, and no update from them since */
function taskAsked(t){const a=t.asked;if(!a||t.status==="Done")return null;const answered=(t.notes||[]).some(n=>!n.sys&&n.by===t.assignee&&n.at>a.at);return answered?null:a}
function sheetTaskWa(t,kind){const to=kind==="reply"?(t.asked&&t.asked.by)||t.by:t.assignee,st=staffOf(to),num=st&&st.mobile||"",title=kind==="send"?"Send the task on WhatsApp":kind==="ask"?"Ask for an update on WhatsApp":"Send your update on WhatsApp";
 const last=kind==="reply"&&!isViewer()?((t.notes||[]).filter(n=>!n.sys&&n.by===ME).slice(-1)[0]||{}).text:"";
 openSheet(title,`<p class="subt" style="margin:0">To <b>${esc(to)}</b>. Check the message, then WhatsApp opens with it ready to send.</p>
  <label class="f">WhatsApp number${num?"":` <span class="h">not saved for ${esc(to)}</span>`}<input name="wa" value="${esc(num)}" placeholder="03xx-xxxxxxx" inputmode="tel"></label>
  ${!num&&isAdmin()?`<label class="check2"><input type="checkbox" name="wasave" checked> Save this number for ${esc(to)}</label>`:""}
  <label class="f">Message<textarea name="msg" rows="10">${esc(taskMsg(kind,t,last))}</textarea></label>`,()=>{
  const n=waNum(fv("wa"));if(!n)return fail("Enter a mobile number like 03xx-xxxxxxx.");const msg=document.querySelector('#sheetform [name="msg"]').value.trim();if(!msg)return fail("Write the message.");
  const sv=document.querySelector('#sheetform [name="wasave"]');if(sv&&sv.checked&&st&&isAdmin()){st.mobile=fv("wa");log(`WhatsApp number saved for ${to}`)}
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(msg)}`,"_blank","noopener");
  if(isViewer()){toast("WhatsApp opened");return true}
  const now=new Date().toISOString();
  if(kind==="send"){t.waSent={at:now,by:ME};tlog(t,`Sent to ${to} on WhatsApp`)}
  else if(kind==="ask"){t.asked={at:now,by:ME};tlog(t,`Update requested from ${to} on WhatsApp`)}
  else tlog(t,`Update sent to ${to} on WhatsApp`);
  log(`Task "${t.title}": ${kind==="send"?"sent":kind==="ask"?"update requested":"update sent"} on WhatsApp (${to})`,"task-"+t.id);toast("WhatsApp opened");return true},"Open WhatsApp")}

/* task page: the buttons, and the update-request banner */
{const _v=vTask;vTask=function(){let h=_v();const t=visibleTasks().find(x=>x.id===route.id);if(!t)return h;
 /* a Viewer cannot save updates in the app: they can see the request and reply on WhatsApp */
 if(isViewer()){const a=taskAsked(t);return a&&t.assignee===ME?h.replace('<div class="panel" style="display:grid;gap:12px"><div class="prof">',`<div class="flag" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>${esc(a.by)} asked for an update</b> on ${fdt(a.at)}.</span><button class="btn small primary" data-act="tw-reply">Reply on WhatsApp</button></div><div class="panel" style="display:grid;gap:12px"><div class="prof">`):h}
 const other=t.assignee!==ME,a=taskAsked(t);
 const btns=`${other?`<button class="btn" data-act="tw-send">${t.waSent?"Send again on WhatsApp":"Send on WhatsApp"}</button><button class="btn" data-act="tw-ask">Ask for an update</button>`:""}`;
 h=h.replace('<div class="actions"><button class="btn" data-act="t-edit">Edit</button>',`<div class="actions">${btns}<button class="btn" data-act="t-edit">Edit</button>`);
 let ban="";
 if(a&&t.assignee===ME)ban=`<div class="flag" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>${esc(a.by)} asked for an update</b> on ${fdt(a.at)}. Write it under Updates and press Post update.</span><button class="btn small primary" data-act="tw-focus">Write my update</button></div>`;
 else if(a)ban=`<div class="flag info">Update requested from ${esc(t.assignee)} on ${fdt(a.at)}; no reply yet.</div>`;
 else if(t.asked&&t.assignee===ME&&(t.notes||[]).some(n=>!n.sys&&n.by===ME&&n.at>t.asked.at)&&!(t.notes||[]).some(n=>n.sys&&/^Update sent to/.test(n.text)&&n.at>t.asked.at))
  ban=`<div class="flag ok" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:var(--ok-soft);color:var(--ok)"><span>Update posted. Let ${esc(t.asked.by)} know?</span><button class="btn small" data-act="tw-reply">Send this update to ${esc(firstName(t.asked.by))} on WhatsApp</button></div>`;
 const meta=t.waSent?`<span class="subt">Sent on WhatsApp ${fdt(t.waSent.at)}</span>`:"";
 return h.replace('<div class="panel" style="display:grid;gap:12px"><div class="prof">',ban+'<div class="panel" style="display:grid;gap:12px"><div class="prof">').replace(`<span>${dueTxt(t)}</span></div></div>`,`<span>${dueTxt(t)}</span>${meta?" "+meta:""}</div></div>`)}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act^="tw-"]');if(!b||!DB||(isViewer()&&b.dataset.act!=="tw-reply"))return;const t=visibleTasks().find(x=>x.id===route.id);if(!t)return;const a=b.dataset.act;
 if(a==="tw-send")return sheetTaskWa(t,"send");if(a==="tw-ask")return sheetTaskWa(t,"ask");if(a==="tw-reply"){if(!isViewer())return sheetTaskWa(t,"reply");
  /* a Viewer cannot use forms: WhatsApp opens straight away, addressed to whoever asked */
  const to=(t.asked&&t.asked.by)||t.by,n=waNum((staffOf(to)||{}).mobile);if(!n){toast(`No WhatsApp number saved for ${to}`);return}
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(`Update on *${t.title}*:\n`)}`,"_blank","noopener");return}
 if(a==="tw-focus"){const n=document.getElementById("tnote");if(n){n.scrollIntoView({block:"center",behavior:"smooth"});n.focus()}}});

/* new task: send it on WhatsApp straight after saving */
{const _s=sheetTask;sheetTask=function(t,pre){_s(t,pre);if(t)return;const S=SHEET;if(!S)return;const f=document.getElementById("sheetform");
 f.insertAdjacentHTML("beforeend",`<label class="check2" id="tw-after-l"><input type="checkbox" name="twafter" checked> Send it on WhatsApp after saving</label>`);
 const sync=()=>{const as=f.querySelector('[name="assignee"]'),l=document.getElementById("tw-after-l");if(l&&as)l.hidden=as.value===ME};sync();f.querySelector('[name="assignee"]')?.addEventListener("change",sync);
 const save=S.onSave;S.onSave=function(){const want=f.querySelector('[name="twafter"]')?.checked,as=fv("assignee"),n0=DB.tasks.length;const r=save.apply(this,arguments);
  if(r!==false&&want&&as!==ME&&DB.tasks.length>n0){const nt=DB.tasks[DB.tasks.length-1];setTimeout(()=>{go("task-"+nt.id);setTimeout(()=>sheetTaskWa(nt,"send"),60)},60)}return r}}}

/* team: a WhatsApp number for each person */
{const _t=sheetTeam;sheetTeam=function(st){_t(st);const S=SHEET;if(!S)return;const e=document.querySelector('#sheetform [name="e"]'),lab=e&&e.closest("label");
 if(lab)lab.insertAdjacentHTML("afterend",`<label class="f">WhatsApp number <span class="h">for task messages</span><input name="wa" value="${esc(st&&st.mobile||"")}" placeholder="03xx-xxxxxxx" inputmode="tel"></label>`);
 const save=S.onSave;S.onSave=function(){const v=fv("wa");if(v&&!waNum(v))return fail("Enter the WhatsApp number like 03xx-xxxxxxx, or leave it empty.");const n0=DB.staff.length;const r=save.apply(this,arguments);
  if(r!==false){const rec=st||DB.staff[DB.staff.length>n0?DB.staff.length-1:-1];if(rec){if(v)rec.mobile=v;else delete rec.mobile}}return r}}}

/* the assignee's dashboard: update requests waiting on them */
{const _e=extraAttn;extraAttn=function(){const o=_e();const L=(DB.tasks||[]).filter(t=>t.assignee===ME&&taskAsked(t));
 if(L.length)o.unshift([L.length,"bad",`task update${L.length>1?"s":""} requested from you`,L.slice(0,2).map(t=>t.title).join(" · "),"tasks","mine"]);return o}}

if(typeof VIEW_ACTS!=="undefined")VIEW_ACTS.add("tw-reply");
