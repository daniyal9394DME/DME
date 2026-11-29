
/* =====================================================================
   P69 · NOTIFICATIONS
   In the app: a bell in the top bar lists what is new for the signed-in
   person (worked out from the records, so public-form submissions count
   too): a new task for you, an update requested from you, a reply to your
   request, a task due today, new observership / PGT / rotation / workshop
   registrations (if you can see that section), problems (Admins).
   On the phone: the same notices as phone notifications, sent every minute
   by the Supabase function dme-push (source/supabase/functions/dme-push,
   sql/10_push.sql). Each person chooses, per kind, "in the app" and "on my
   phone" (Settings → Notifications); saved with their dashboard layout
   (collection "uprefs"; Viewers: on the device). The Director's set-up
   steps (keys, function, schedule) are on the same page.
   Keep the kinds here and in dme_push_pending() (10_push.sql) the same.
   ===================================================================== */
const NT_KINDS=[["task_new","A new task for you",1,1],["task_ask","An update is requested from you",1,1],["task_reply","A reply to your update request",1,1],["task_due","Your task is due today",1,1],
 ["obs_new","New observership application",1,1],["pgt_new","New PGT registration",1,1],["rot_new","New rotation registration",1,0],["ws_reg","New workshop registration",1,0],["problem","Problem recorded in the app",1,1]];
const NT_ICON={task_new:"T",task_ask:"?",task_reply:"↩",task_due:"!",obs_new:"O",pgt_new:"P",rot_new:"R",ws_reg:"W",problem:"⚠"};
const ntCan=k=>/^task_/.test(k)?true:k==="problem"?isAdmin():k==="pgt_new"?canSee("verify"):k==="ws_reg"?canSee("workshops"):canSee("pgts");
const NT_LK="dme-notif-local";
function ntRec(){const who=typeof dashWho==="function"?dashWho():String(ME||"").toLowerCase();let r=null;try{r=(DB.uprefs||[]).find(x=>x.who===who)}catch(e){}
 if(isViewer()||!r){const loc=lsGet(NT_LK,{})[who];if(isViewer())return loc||{}}return(r&&r.notif)||{}}
function ntSave(n){const who=typeof dashWho==="function"?dashWho():String(ME||"").toLowerCase();
 if(isViewer()){const all=lsGet(NT_LK,{});all[who]=n;lsSet(NT_LK,all);return}
 DB.uprefs=DB.uprefs||[];let r=DB.uprefs.find(x=>x.who===who);if(!r){r={id:uid("UP"),who};DB.uprefs.push(r)}r.notif=n;r.at=new Date().toISOString();persist()}
const ntOn=(k,ch)=>{const n=ntRec(),d=NT_KINDS.find(x=>x[0]===k);const v=n.kinds&&n.kinds[k]&&n.kinds[k][ch];return v==null?!!(d&&d[ch==="app"?2:3]):!!v};
/* what is new for me, newest first (last 30 days) */
function ntList(){if(!DB)return[];const out=[],A=a=>Array.isArray(a)?a:[],T=x=>{const t=Date.parse(x||"");return isNaN(t)?0:t},add=(nid,kind,title,body,href,at)=>{if(ntCan(kind)&&ntOn(kind,"app")&&T(at))out.push({nid,kind,title,body,href,at:new Date(T(at)).toISOString()})};
 const today=iso(TODAY);
 A(DB.tasks).forEach(t=>{const notes=A(t.notes),done=t.status==="Done";
  if(t.assignee===ME&&t.by!==ME&&!done)add("task_new:"+t.id,"task_new","New task for you",t.title,"task-"+t.id,(notes[0]||{}).at||t.created);
  const a=typeof taskAsked==="function"?taskAsked(t):null;if(a&&t.assignee===ME)add(`task_ask:${t.id}:${a.at}`,"task_ask","Update requested by "+a.by,t.title,"task-"+t.id,a.at);
  const asker=(t.asked&&t.asked.by)||t.by;if(asker===ME&&t.assignee!==ME)notes.filter(n=>!n.sys&&n.by===t.assignee).forEach(n=>add(`task_reply:${t.id}:${n.at}`,"task_reply","Update from "+n.by,`${t.title}: ${String(n.text||"").slice(0,120)}`,"task-"+t.id,n.at));
  if(t.assignee===ME&&!done&&t.due===today)add(`task_due:${t.id}:${t.due}`,"task_due","Task due today",t.title,"task-"+t.id,today+"T08:00:00+05:00")});
 A(DB.visitors).forEach(v=>{if(!v.regAt)return;if(v.kind==="obs")add("obs_new:"+v.id,"obs_new","New observership application",[v.name,v.unit].filter(Boolean).join(" · "),"obs-"+v.id,v.regAt);
  else if(v.src==="form")add("rot_new:"+v.id,"rot_new","New rotation registration",[v.name,v.inst].filter(Boolean).join(" · "),"rot-"+v.id,v.regAt)});
 A(DB.pgts).forEach(p=>{if(p.reg==="Pending")add("pgt_new:"+p.id,"pgt_new","New PGT registration",["Dr. "+p.name,p.spec].filter(Boolean).join(" · "),"pgt-"+p.id,p.regAt||p.submitted)});
 A(DB.workshops).forEach(w=>A(w.regs).forEach(r=>{if(r.at)add(`ws_reg:${w.id}:${r.id}`,"ws_reg","New workshop registration",`${(r.a&&r.a.name)||"Participant"} · ${w.title}`,"ws-"+w.id,r.at)}));
 A(DB.errs).forEach(e=>{if(!e.fixed&&e.last)add(`problem:${e.id}:${e.last}`,"problem","Problem recorded in the app",String(e.why||"").slice(0,140),"settings",e.last)});
 const cut=Date.now()-30*864e5;return out.filter(x=>T(x.at)>=cut&&T(x.at)<=Date.now()+864e5).sort((a,b)=>a.at<b.at?1:-1).slice(0,60)}
function ntReadAt(){const n=ntRec();return n.readAt||new Date(Date.now()-3*864e5).toISOString()}
const ntUnread=x=>{const n=ntRec();return x.at>ntReadAt()&&!(n.read&&n.read[x.nid])};
function ntMark(nid){const n={...ntRec()};n.read={...(n.read||{})};n.read[nid]=1;const cut=new Date(Date.now()-31*864e5).toISOString();const keep=new Set(ntList().map(x=>x.nid));Object.keys(n.read).forEach(k=>{if(!keep.has(k))delete n.read[k]});ntSave(n)}
function ntMarkAll(){const n={...ntRec(),readAt:new Date().toISOString(),read:{}};ntSave(n)}
const ago=at=>{const s=(Date.now()-Date.parse(at))/1000;return s<60?"just now":s<3600?Math.floor(s/60)+" min ago":s<86400?Math.floor(s/3600)+" h ago":s<7*86400?Math.floor(s/86400)+" d ago":fd(dDay(at))};

/* ---------- the bell ---------- */
const BELL='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8.5 3 8.5H3S6 15 6 8"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
function ntBell(){const ub=document.getElementById("userbox");if(!ub||!DB)return;let b=document.getElementById("bellbtn");
 if(!b){ub.insertAdjacentHTML("beforebegin",`<button id="bellbtn" class="bellbtn" data-act="nt-open" aria-label="Notifications">${BELL}<span class="bellcnt" hidden></span></button>`);b=document.getElementById("bellbtn")}
 const n=ntList().filter(ntUnread).length,c=b.querySelector(".bellcnt");c.hidden=!n;c.textContent=n>99?"99+":String(n);b.setAttribute("aria-label",n?`Notifications, ${n} new`:"Notifications")}
function ntPanel(){const L=ntList(),u=L.filter(ntUnread).length;
 document.getElementById("overlay").innerHTML=`<div class="scrim nt-scrim" data-act="close"></div><div class="ntpanel" role="dialog" aria-label="Notifications"><div class="nt-h"><b>Notifications</b>${u?`<button class="btn link" data-act="nt-all">Mark all as read</button>`:""}</div>
  <div class="nt-list">${L.length?L.map(x=>`<button class="nt-item ${ntUnread(x)?"unread":""}" data-nt="${esc(x.nid)}" data-href="${esc(x.href)}"><span class="nt-ic k-${x.kind}">${NT_ICON[x.kind]||"•"}</span><span class="nt-tx"><b>${esc(x.title)}</b><span>${esc(x.body||"")}</span><i>${ago(x.at)}</i></span></button>`).join(""):`<p class="empty" style="margin:14px">Nothing new.</p>`}</div>
  <div class="nt-f"><button class="btn small" data-act="nt-settings">Notification settings</button></div></div>`}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="nt-open"],[data-act="nt-all"],[data-act="nt-settings"],.nt-item');if(!b||!DB)return;
 if(b.dataset.act==="nt-open")return ntPanel();
 if(b.dataset.act==="nt-all"){ntMarkAll();ntPanel();ntBell();return}
 if(b.dataset.act==="nt-settings"){document.getElementById("overlay").innerHTML="";return ntSheet()}
 if(b.classList.contains("nt-item")){ntMark(b.dataset.nt);document.getElementById("overlay").innerHTML="";go(b.dataset.href);ntBell()}});
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{ntBell()}catch(e){}return r}}
/* the panel closes on a click or tap anywhere outside it, and on Esc */
const ntShut=()=>{const o=document.getElementById("overlay");if(o&&o.querySelector(".ntpanel"))o.innerHTML=""};
document.addEventListener("click",e=>{if(e.target.closest(".nt-scrim"))ntShut()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")ntShut()});
if(typeof VIEW_ACTS!=="undefined")["nt-open","nt-all","nt-settings","nt-on","nt-off","nt-test"].forEach(k=>VIEW_ACTS.add(k));
/* a tapped phone notification opens the page here when the app is already open */
try{if("serviceWorker" in navigator)navigator.serviceWorker.addEventListener("message",e=>{if(e.data&&e.data.dmeGo)location.hash="#"+e.data.dmeGo})}catch(e){}

/* ---------- phone notifications on this device ---------- */
const PUSH_FN=__PUSHFN__,PUSH_SQL=__PUSHSQL__;
const b64u=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64u=s=>{s=s.replace(/-/g,"+").replace(/_/g,"/");s+="===".slice((s.length+3)%4);return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
const pushPub=()=>(DB.settings.push||{}).pub||"";
const pushKinds=()=>NT_KINDS.filter(([k])=>ntCan(k)&&ntOn(k,"push")).map(([k])=>k);
function pushSupport(){if(typeof LIVE==="undefined"||!LIVE)return"proto";if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window))return isIOS()&&!isStandalone()?"ios":"no";return"yes"}
/* the app's background helper (service worker): start it if it is not running, and never wait more than 8 seconds */
async function swReady(){if(!("serviceWorker" in navigator))throw new Error("nosw");
 let reg=await navigator.serviceWorker.getRegistration().catch(()=>null);if(!reg)reg=await navigator.serviceWorker.register("sw.js").catch(()=>null);if(!reg)throw new Error("nosw");
 if(reg.active)return reg;return await Promise.race([navigator.serviceWorker.ready,new Promise((_,no)=>setTimeout(()=>no(new Error("nosw")),8000))])}
async function pushState(){const s=pushSupport();if(s!=="yes")return s;if(!pushPub())return"notset";if(Notification.permission==="denied")return"denied";
 try{const reg=await swReady();const sub=await reg.pushManager.getSubscription();return sub?"on":"off"}catch(e){return e&&e.message==="nosw"?"nosw":"off"}}
async function pushOn(){const st=pushSupport();if(st!=="yes"){toast(st==="ios"?"On iPhone, add the app to the Home Screen first":"This browser cannot show notifications");return}
 if(!pushPub()){toast("Phone notifications are not set up yet");return}
 const perm=await Notification.requestPermission();if(perm!=="granted"){toast("Notifications were not allowed. Allow them in the browser's site settings.");UI.pushSt=null;render();return}
 try{const reg=await swReady();let sub=await reg.pushManager.getSubscription();
  if(sub){const k=sub.options&&sub.options.applicationServerKey;if(k&&b64u(k)!==pushPub()){await sub.unsubscribe();sub=null}}
  sub=sub||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:unb64u(pushPub())});
  const{data,error}=await SYNC.sb.rpc("dme_push_save",{p_sub:sub.toJSON(),p_kinds:pushKinds(),p_ua:navigator.userAgent.slice(0,200)});
  if(error||(data&&data.error))throw new Error((error&&error.message)||data.error);toast("Phone notifications are on for this device")}catch(e){toast("Could not turn on: "+(e.message||e))}
 UI.pushSt=null;render();ntRefreshPanels()}
async function pushOff(){try{const reg=await swReady();const sub=await reg.pushManager.getSubscription();if(sub){await SYNC.sb.rpc("dme_push_remove",{p_endpoint:sub.endpoint});await sub.unsubscribe()}toast("Phone notifications are off for this device")}catch(e){toast("Could not turn off: "+(e.message||e))}UI.pushSt=null;render();ntRefreshPanels()}
async function pushTest(btn){try{const{data,error}=await SYNC.sb.rpc("dme_push_test");if(error||(data&&data.error))throw new Error(data&&data.error==="no_device"?"turn on notifications on this device first":(error&&error.message)||data.error);
  /* send it now; if the browser cannot read the function's answer (older function code), the schedule sends it within a minute */
  let r=null,j={};try{r=await fetch(SUPA.url+"/functions/v1/dme-push",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});j=await r.json().catch(()=>({}))}catch(x){try{await fetch(SUPA.url+"/functions/v1/dme-push",{method:"POST",mode:"no-cors",body:"{}"})}catch(y){}toast("Test queued: it should arrive within a minute");return}
  toast(r.ok?(j.sent?"Test sent: it should arrive in a few seconds":"Queued; it will arrive within a minute"):"Test queued, but the sending function answered: "+(j.error||r.status))}catch(e){toast("Test failed: "+(e.message||e))}}
async function pushKindsSync(){if(pushSupport()!=="yes"||!SYNC||!SYNC.sb)return;try{await SYNC.sb.rpc("dme_push_kinds",{p_kinds:pushKinds()})}catch(e){}}

/* ---------- Settings → Notifications ---------- */
function notifPanel(){const can=k=>ntCan(k),K=NT_KINDS.filter(([k])=>can(k)),st=UI.pushSt;
 if(st==null&&typeof LIVE!=="undefined"&&LIVE&&!UI.pushChecking){UI.pushChecking=1;pushState().then(s=>{UI.pushSt=s}).catch(()=>{UI.pushSt="off"}).finally(()=>{UI.pushChecking=0;ntRefreshPanels()})}
 const S=st||(typeof LIVE==="undefined"||!LIVE?"proto":"...");
 const msg={nosw:"The app's background helper is not running on this device. Close the app fully and open it again (or pull down to reload), then come back here.",proto:"Phone notifications work in the live app.",ios:"On iPhone: open the app in Safari, tap Share → Add to Home Screen, open it from there, then turn notifications on here.",no:"This browser cannot show notifications. Use Chrome on Android, or the app added to the Home Screen on iPhone.",
  notset:"Not set up yet. The Director turns them on once, with the steps below.",denied:"Notifications are blocked for this site. Allow them in the browser's site settings, then come back here.",off:"Off on this device.",on:"On for this device.","...":"Checking…"}[S]||"";
 return`<div class="panel" id="set-notif" style="display:grid;gap:12px"><h3 style="margin:0">What to notify me about</h3>
 <p class="subt" style="margin:0">Your own choice; it follows you to any phone or computer. "In the app" shows under the bell at the top; "On my phone" also sends a phone notification.</p>
 <div class="tblwrap"><table class="nt-tbl"><thead><tr><th>Notice</th><th>In the app</th><th>On phone</th></tr></thead><tbody>${K.map(([k,l])=>`<tr><td>${esc(l)}</td><td><input type="checkbox" data-ntk="${k}" data-ntc="app" ${ntOn(k,"app")?"checked":""} aria-label="${esc(l)} in the app"></td><td><input type="checkbox" data-ntk="${k}" data-ntc="push" ${ntOn(k,"push")?"checked":""} aria-label="${esc(l)} on my phone"></td></tr>`).join("")}</tbody></table></div>
 <div style="display:grid;gap:8px"><b>Phone notifications on this device</b><span class="${S==="on"?"d-ok":""}">${msg}</span>
  <div class="actions" style="justify-content:flex-start">${S==="off"||S==="denied"||S==="nosw"?`<button class="btn primary" data-act="nt-on">Turn on for this device</button>`:""}${S==="on"?`<button class="btn" data-act="nt-test">Send me a test</button><button class="btn" data-act="nt-off">Turn off</button>`:""}</div></div></div>`}
function pushSetupPanel(){if(!isAdmin())return"";const P=DB.settings.push||{},url=(typeof SUPA!=="undefined"&&SUPA&&SUPA.url)||"https://YOUR-PROJECT.supabase.co",K=UI.pushKeys;
 const cron=`create extension if not exists pg_cron;\ncreate extension if not exists pg_net;\nselect cron.unschedule('dme-push') where exists (select 1 from cron.job where jobname = 'dme-push');\nselect cron.schedule('dme-push', '* * * * *', $$ select net.http_post(url := '${url}/functions/v1/dme-push', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb) $$);`;
 UI.pushCron=cron;
 const step=(n,t,body)=>`<li><b>${t}</b><div style="display:grid;gap:6px;margin-top:4px">${body}</div></li>`;
 return`<div class="panel" id="set-pushsetup" style="display:grid;gap:10px"><h3 style="margin:0">Set up phone notifications (once)</h3>
 <p class="subt" style="margin:0">Done once by the Director, about 30 minutes. Everything runs on your Supabase project, within the free plan. Each step has a copy button; in Supabase, paste and press the button named.</p>
 <ol class="nt-steps">
 ${step(1,"Run the database script",`<span>Supabase → SQL Editor → New query → paste → Run.</span><span><button class="btn small" data-act="ps-copy" data-k="sql">Copy the script (10_push.sql)</button></span>`)}
 ${step(2,"Make the keys",P.pub?`<span class="d-ok">Keys made ${P.at?fdt(P.at):""}.</span>${K?`<span>Copy both now; the private key is shown only this once.</span><label class="f">VAPID_PUBLIC_KEY<input readonly value="${esc(K.pub)}" onclick="this.select()"></label><label class="f">VAPID_PRIVATE_KEY <span class="h">keep it secret; only in Supabase</span><input readonly value="${esc(K.priv)}" onclick="this.select()"></label>`:`<span class="subt">Lost the private key? Make new keys; everyone then turns notifications on again.</span><span><button class="btn small" data-act="ps-keys">Make new keys</button></span>`}`
   :`<span>Makes the pair of keys that signs your notifications.</span><span><button class="btn small primary" data-act="ps-keys">Make the keys</button></span>`)}
 ${step(3,"Create the sending function",`<span>Supabase → Edge Functions → Deploy a new function → Via editor. Name it <span class="code">dme-push</span>, replace the sample code with this, and press Deploy.</span><span><button class="btn small" data-act="ps-copy" data-k="fn">Copy the function code</button></span>
   <span>Then in the function's settings, turn <b>off</b> "Enforce JWT verification" (or "Verify JWT") and save.</span>
   <span>Edge Functions → Secrets: add <span class="code">VAPID_PUBLIC_KEY</span> and <span class="code">VAPID_PRIVATE_KEY</span> (from step 2), and <span class="code">VAPID_SUBJECT</span> = <span class="code">mailto:${esc((SYNC&&SYNC.email)||"your-email")}</span>.</span>
   <span><button class="btn small" data-act="ps-check">Check the function</button> <span class="subt" id="ps-check-out"></span></span>`)}
 ${step(4,"Run it every minute",`<span>SQL Editor → New query → paste → Run. (Needs the pg_cron and pg_net extensions, which the script turns on.)</span><span><button class="btn small" data-act="ps-copy" data-k="cron">Copy the schedule</button></span>`)}
 ${step(5,"Turn it on and test",`<span>Above, under "Phone notifications on this device": Turn on, then Send me a test. Then ask the team to turn it on, each on their own phone.</span>`)}
 </ol></div>`}
async function pushMakeKeys(){if(P_KEYGEN)return;P_KEYGEN=1;try{const kp=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const pub=b64u(await crypto.subtle.exportKey("raw",kp.publicKey)),jwk=await crypto.subtle.exportKey("jwk",kp.privateKey);
  DB.settings.push={pub,at:new Date().toISOString(),by:ME};UI.pushKeys={pub,priv:jwk.d};log("Phone notification keys made");persist();UI.pushSt=null;render();ntRefreshPanels()}catch(e){toast("Could not make the keys: "+(e.message||e))}finally{P_KEYGEN=0}}
let P_KEYGEN=0;
document.addEventListener("click",e=>{const b=e.target.closest('[data-act^="ps-"],[data-act="nt-on"],[data-act="nt-off"],[data-act="nt-test"]');if(!b||!DB)return;const a=b.dataset.act;
 if(a==="nt-on")return pushOn();if(a==="nt-off")return pushOff();if(a==="nt-test")return pushTest(b);
 if(!isAdmin())return;
 if(a==="ps-keys"){if(DB.settings.push&&DB.settings.push.pub&&b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again: everyone will need to turn notifications on again";return}return pushMakeKeys()}
 if(a==="ps-copy")return copyText(b.dataset.k==="sql"?PUSH_SQL:b.dataset.k==="fn"?PUSH_FN:UI.pushCron||"",b);
 if(a==="ps-check"){const o=document.getElementById("ps-check-out");if(o)o.textContent="Checking…";
  fetch(((typeof SUPA!=="undefined"&&SUPA&&SUPA.url)||"")+"/functions/v1/dme-push",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).then(async r=>{const j=await r.json().catch(()=>({}));if(o)o.textContent=r.ok?`Working (sent ${j.sent||0}, failed ${j.failed||0}).`:r.status===401?"It asks for a login: turn off \"Enforce JWT verification\" in the function's settings.":r.status===404?"Not found: deploy the function named dme-push.":"Answered: "+(j.error||j.message||r.status)}).catch(()=>{/* the browser could not read an answer: try once more without needing one */
   fetch(((typeof SUPA!=="undefined"&&SUPA&&SUPA.url)||"")+"/functions/v1/dme-push",{method:"POST",mode:"no-cors",body:"{}"}).then(()=>{if(o)o.innerHTML="It answered, but the browser cannot read the answer. Most likely the function has <b>older code</b>: copy the function code again (above), paste it over the old code and press Deploy. Also check the name is exactly <span class=\"code\">dme-push</span>."}).catch(()=>{if(o)o.textContent="Could not reach it. Check the function is deployed and named exactly dme-push."})})}});
document.addEventListener("change",e=>{const c=e.target.closest("[data-ntk]");if(!c||!DB)return;const n={...ntRec()};n.kinds={...(n.kinds||{})};n.kinds[c.dataset.ntk]={...(n.kinds[c.dataset.ntk]||{}),[c.dataset.ntc]:c.checked};ntSave(n);if(c.dataset.ntc==="push")pushKindsSync();ntBell();toast("Saved")});

function ntRefreshPanels(){document.querySelectorAll("#set-notif").forEach(el=>{const inSheet=!!el.closest(".sheet");let h=notifPanel();if(inSheet)h=h.replace('<div class="panel" id="set-notif"','<div id="set-notif"').replace('<h3 style="margin:0">What to notify me about</h3>',"");const t=document.createElement("div");t.innerHTML=h;el.replaceWith(t.firstElementChild)})}
/* everyone's own choices, from the bell (not everyone can open Settings) */
function ntSheet(){openSheet("Notification settings",notifPanel().replace('<div class="panel" id="set-notif"','<div id="set-notif"').replace('<h3 style="margin:0">What to notify me about</h3>',""),()=>true,"Done")}
/* re-draw the open sheet when the device state is known */
{const _rd=render;render=function(){const r=_rd.apply(this,arguments);const s=document.querySelector(".sheet #set-notif");if(s){const h=notifPanel().replace('<div class="panel" id="set-notif"','<div id="set-notif"').replace('<h3 style="margin:0">What to notify me about</h3>',"");const t=document.createElement("div");t.innerHTML=h;s.replaceWith(t.firstElementChild)}return r}}
/* the Notifications group in Settings */
{if(!ST_GROUPS.some(g=>g[0]==="notif")){const i=ST_GROUPS.findIndex(g=>g[0]==="device");ST_GROUPS.splice(i<0?ST_GROUPS.length:i,0,["notif","Notifications","What you are told about, in the app and on your phone.",["set-notif","set-pushsetup"]])}}
{const _d=stDevicePanel;stDevicePanel=function(){return _d()+notifPanel()+pushSetupPanel()}}

if(!document.getElementById("nt-css"))document.head.insertAdjacentHTML("beforeend",`<style id="nt-css">
.bellbtn{position:relative;display:grid;place-items:center;width:42px;height:42px;border-radius:10px;border:1px solid var(--line2);background:var(--surface);color:var(--ink);cursor:pointer;flex:none}
.bellbtn:hover{background:var(--sunk)}.bellcnt{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:var(--bad);color:#fff;font:700 11.5px/20px var(--f-body);text-align:center;box-shadow:0 0 0 2px var(--surface)}
.ntpanel{position:fixed;z-index:45;top:calc(var(--abh,64px) + 6px);right:12px;width:min(400px,calc(100vw - 24px));max-height:min(70vh,560px);display:grid;grid-template-rows:auto 1fr auto;background:var(--surface);border:1px solid var(--line);border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.18);overflow:hidden}
.nt-scrim{background:transparent!important}.nt-h,.nt-f{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line)}.nt-f{border-bottom:0;border-top:1px solid var(--line)}
.nt-list{overflow:auto}.nt-item{all:unset;box-sizing:border-box;width:100%;display:flex;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line);cursor:pointer}.nt-item:hover{background:var(--sunk)}.nt-item:focus-visible{outline:2px solid var(--brand)}
.nt-item.unread{background:var(--brand-soft)}.nt-ic{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:13px;background:var(--sunk);color:var(--brand)}
.nt-tx{display:grid;gap:1px;min-width:0}.nt-tx span{color:var(--muted);font-size:13.5px;overflow-wrap:anywhere}.nt-tx i{font-style:normal;color:var(--muted);font-size:12px}
.nt-tbl td:not(:first-child),.nt-tbl th:not(:first-child){text-align:center;width:90px;white-space:normal}@media(max-width:640px){.nt-tbl th:not(:first-child),.nt-tbl td:not(:first-child){width:62px;padding-inline:4px}.nt-tbl th{font-size:11.5px}}.nt-steps{margin:0;padding-left:20px;display:grid;gap:12px}
@media(max-width:640px){.ntpanel{right:8px;left:8px;width:auto}}
</style>`);
