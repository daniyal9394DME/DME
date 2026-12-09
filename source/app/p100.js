/* =====================================================================
   P100 · NOTIFICATIONS READ ON OPENING; WORKSHOP LINKS END AFTER A CHOSEN
          TIME; WAITING LIST OF 12; THE OFFICE CHOOSES WHO MOVES UP
   (sql/24_ws_waitlist_expiry.sql)
   - Bell: opening the list marks everything in it as read (the new ones
     stay highlighted while the list is open).
   - Registration: when every seat is taken the form keeps taking names for
     a waiting list (now the usual choice; "Close the form" still works),
     up to w.waitMax places (default 12), then it closes. The database
     refuses more (error wait_full).
   - "Ask to confirm on WhatsApp" gives each link an end time (r.wscUntil):
     w.wscHrs hours after sending (48 unless changed; "Links end after" on
     the registration panel, which also moves the end of running links).
     After that the link only says it has ended (the database refuses
     answers; someone who said "will attend" can still say they cannot come).
   - On staff screens (wscSweep, on every page and every minute): anyone
     holding a seat who had not said "will attend" when their link ended
     (no answer, not sure, cannot attend) is moved to Cancelled
     (r.rsvp.auto, r.wscOut).
   - Nobody moves up from the waiting list by themselves any more (promote
     returns nothing): the panel shows "N seats free: who moves up?" with the
     first to register ticked; the office can tick someone else and presses
     "Move up the ticked" (r.wlUp). Until then free seats are kept for the
     waiting list (placeNew, and the database: a new person gets a seat only
     while seats > held + waiting). Those moved up are "not asked yet", so
     "Ask N to confirm" sends them their own link.
   ===================================================================== */

/* ---------- the bell: what you see is read ---------- */
{const _p=ntPanel;ntPanel=function(){const r=_p.apply(this,arguments);try{if(ntList().some(ntUnread)){ntMarkAll();ntBell()}
 const a=document.querySelector('.ntpanel [data-act="nt-all"]');if(a)a.remove()}catch(e){}return r}}

/* ---------- waiting list size ---------- */
const wsWaitMax=w=>{const v=w&&w.waitMax;return v==null||v===""||isNaN(+v)?12:Math.max(0,Math.round(+v))};
const wsWaiting=w=>Array.isArray(w.regs)?regsOf(w).filter(r=>r.status==="Waiting list").length:(+w.waiting||0);
{const _f=wsFormState;wsFormState=function(w){const s=_f(w);if(!s.open||wsWhenFull(w)!=="wait")return s;const seats=+w.seats||0;
 if(seats&&wsHeld(w)+wsWaiting(w)>=seats&&wsWaiting(w)>=wsWaitMax(w))return{open:false,why:"wfull"};return s}}
{const _m=wsClosedMsg;wsClosedMsg=function(w,st){return st&&st.why==="wfull"?`All ${w.seats} seats and the ${wsWaitMax(w)} waiting-list places are filled. Registration is closed.`:_m(w,st)}}
{const _b=wsSeatBox;wsSeatBox=function(w){const seats=+w.seats||0,held=wsHeld(w),wt=wsWaiting(w);
 /* free seats kept for the waiting list count as filled */
 const h=wt&&seats&&held<seats&&held+wt>=seats?_b({...w,regs:undefined,held:seats,waiting:wt}):_b(w);if(wsWhenFull(w)!=="wait")return h;const left=Math.max(0,wsWaitMax(w)-wsWaiting(w));
 return h.replace("Full: you can join the waiting list",left?`Full: ${left} waiting-list place${left===1?"":"s"} left`:"Full, waiting list full")}}

/* Seats and payment: how many places on the waiting list */
{const _s=sheetRegSettings;sheetRegSettings=function(w){_s(w);const S=SHEET;if(!S)return;const sel=document.querySelector('#sheetform [name="wf"]'),lab=sel&&sel.closest("label");
 const html=`<label class="f" id="wm-lab">Waiting list places <span class="h">how many more can register after the seats are full; they move up in the order they registered</span><input type="number" min="1" max="200" name="wm" value="${wsWaitMax(w)}"></label>`;
 if(lab)lab.insertAdjacentHTML("afterend",html);else document.getElementById("sheetform").insertAdjacentHTML("beforeend",html);
 const save=S.onSave;S.onSave=function(){const raw=String(fv("wm")||"").trim(),n=raw===""?12:Math.round(+raw);if(isNaN(n)||n<1||n>200)return fail("Enter the waiting list places, from 1 to 200.");
  const o=wsWaitMax(w),r=save.apply(this,arguments);if(r===false)return r;w.waitMax=n;if(n!==o)wlog(w,`Registration: waiting list of ${n}`);return r}}}

/* ---------- confirmation links end after the time the office chooses (2 days unless changed) ---------- */
const WSC_HRS=[6,12,24,36,48,72,96,120,168];
const wscHrs=w=>{const v=+(w&&w.wscHrs);return v>0&&v<=720?Math.round(v):48};
const wscSpan=w=>{const h=wscHrs(w);return h%24===0?`${h/24} day${h===24?"":"s"}`:`${h} hours`};
const wscUntilOf=r=>(r&&(r.wscUntil||r.until))||"";
const wscLate=r=>!!(r&&(r.expired||(wscUntilOf(r)&&wscUntilOf(r)<new Date().toISOString())));
function wscUp(r){return r&&r.wlUp&&holdsSeat(r)?' <span class="pill p-rot">Moved up from the waiting list</span>':""}
{const _a=wscAsk;wscAsk=function(w){const before=new Date(Date.now()-1000).toISOString(),res=_a.apply(this,arguments);let n=0;
 regsOf(w).forEach(r=>{if(r.wscAsk&&r.wscAsk>=before&&holdsSeat(r)&&!wscOf(r)){r.wscUntil=new Date(Date.parse(r.wscAsk)+wscHrs(w)*3600e3).toISOString();n++}});if(n)persist();return res}}
/* a new time also moves the end of links still running */
function wscSetHrs(w,h){const o=wscHrs(w);w.wscHrs=h;const now=new Date().toISOString();let n=0;
 regsOf(w).forEach(r=>{if(holdsSeat(r)&&r.wscAsk&&r.wscUntil&&r.wscUntil>now){r.wscUntil=new Date(Date.parse(r.wscAsk)+h*3600e3).toISOString();n++}});
 if(h!==o)wlog(w,`Attendance links end after ${wscSpan(w)}${n?` (${n} running link${n===1?"":"s"} changed)`:""}`);persist();return n}

/* ---------- the waiting list moves up only when the office chooses ---------- */
{const _p=promote;promote=function(w){return[]}}
/* a free seat is kept for the waiting list: someone new registers on the waiting list while it has people */
{const _p=placeNew;placeNew=function(w,r){if(r.status!=="Waiting list"&&wsWaiting(w)>0&&seatsLeft(w)<=wsWaiting(w)){r.status="Waiting list";delete r.holdUntil;return}return _p.apply(this,arguments)}}
const wlFree=w=>Math.max(0,seatsLeft(w));
const wlList=w=>regsOf(w).filter(r=>r.status==="Waiting list").sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0);
const wlNeed=w=>w&&Array.isArray(w.regs)&&(+w.stage||0)<6&&!(w.date&&w.date<iso(TODAY))?Math.min(wlFree(w),wlList(w).length):0;
{const _f=wsFlags;wsFlags=function(w){const f=_f(w);try{const n=wlNeed(w);if(n)f.push(`${wlFree(w)} seat${wlFree(w)===1?"":"s"} free: choose who moves up from the waiting list`)}catch(e){}return f}}
function wlPickBox(w){const free=wlFree(w),L=wlList(w);if(!wlNeed(w))return"";const can=!isViewer();
 return`<div class="flag" id="wl-pick" style="display:grid;gap:8px;margin:0"><b>${free} seat${free===1?"":"s"} free: who moves up from the waiting list?</b>
  <span class="subt">The first to register are ticked. Change the ticks to choose someone else, then press the button. Until then the seat${free===1?" is":"s are"} kept for the waiting list.</span>
  <div style="display:grid;gap:4px">${L.map((r,i)=>`<label class="check2"><input type="checkbox" data-wlp="${esc(r.id)}" ${i<free?"checked":""} ${can?"":"disabled"}> <b>${esc(stripOther(r.a.name)||"—")}</b> <span class="subt">registered ${fdt(r.at)}${r.a.mobile?` · ${esc(r.a.mobile)}`:""}</span></label>`).join("")}</div>
  ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="wl-up">Move up the ticked</button></div>`:""}</div>`}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="wl-up"]');if(!b||!DB||isViewer())return;const w=DB.workshops.find(x=>x.id===route.id);if(!w)return;e.preventDefault();
 const ids=[...document.querySelectorAll("[data-wlp]:checked")].map(x=>x.dataset.wlp),free=wlFree(w);
 if(!ids.length)return toast("Tick who should move up");if(ids.length>free)return toast(`Only ${free} seat${free===1?" is":"s are"} free: untick ${ids.length-free}`);
 const now=new Date().toISOString(),up=[];ids.forEach(id=>{const r=regsOf(w).find(x=>x.id===id);if(!r||r.status!=="Waiting list")return;placeNew(w,r);if(holdsSeat(r)){r.wlUp=now;delete r.wscAsk;delete r.wscUntil;delete r.rsvp;up.push(r)}});
 if(up.length)wlog(w,`Moved up from the waiting list (chosen by the DME&T office): ${up.map(r=>stripOther(r.a.name)).join(", ")}`);regSync(w);persist();
 toast(up.length?`${up.length} moved up. Now send them their link.`:"Nobody moved up");render()});
if(typeof VIEW_ACTS!=="undefined")["wl-up"].forEach(k=>VIEW_ACTS.add(k));
document.addEventListener("change",e=>{const s=e.target.closest("[data-wsch]");if(!s||!DB||isViewer())return;const w=DB.workshops.find(x=>x.id===route.id);if(!w)return;
 const n=wscSetHrs(w,+s.value);toast(`Links now end after ${wscSpan(w)}${n?`; ${n} running link${n===1?"":"s"} changed`:""}`);render()});

/* staff screens: when a link ends without "will attend", the seat is given up (the office then chooses who moves up) */
function wscSweep(w){if(!w||!Array.isArray(w.regs)||(+w.stage||0)>=6||(w.date&&w.date<iso(TODAY)))return null;const now=new Date().toISOString();
 const out=regsOf(w).filter(r=>{if(!holdsSeat(r))return false;const a=wscOf(r);return!!(r.wscUntil&&r.wscUntil<now&&!(a&&a.v==="yes"))});
 if(!out.length)return null;
 out.forEach(r=>{const a=wscOf(r),from=r.status;if(!a)r.rsvp={v:"no",at:now,n:"",auto:true,was:""};else r.rsvp={...a,auto:true,was:a.v};
  const why=!a?"No answer before the link ended":a.v==="maybe"?"Not sure when the link ended":"Cannot attend (said through the link)";
  r.status="Cancelled";delete r.holdUntil;r.note=[r.note,why].filter(Boolean).join("; ");r.wscOut=now;wlog(w,`${stripOther(r.a.name)}: ${from} → Cancelled (${why.toLowerCase()})`)});
 regSync(w);return{gone:out}}
const wscStaff=()=>{try{return!!(DB&&Array.isArray(DB.workshops)&&!PUB&&!WSCP.x&&!document.body.classList.contains("public")&&!isViewer()&&(!LIVE||(SYNC&&SYNC.on)))}catch(e){return false}};
function wscSweepAll(){if(!wscStaff())return[];const res=[];DB.workshops.forEach(w=>{const x=wscSweep(w);if(x)res.push({w,...x})});
 if(res.length){persist();const g=res.reduce((s,x)=>s+x.gone.length,0);
  setTimeout(()=>toast(`${g} workshop seat${g===1?"":"s"} given up: links ended without "will attend". Choose who moves up from the waiting list.`),0)}return res}
{const _r=render;render=function(){try{wscSweepAll()}catch(e){console.warn(e)}return _r.apply(this,arguments)}}
setInterval(()=>{try{if(wscStaff()&&wscSweepAll().length&&route.v==="ws")render()}catch(e){}},60000);

/* workshop page: the waiting list size, how long links last, who moved up, who moves up next */
{const _p=regPanel;regPanel=function(w){let h=_p(w);if(!h)return h;const st=wsFormState(w);
 if(st.why==="wfull")h=h.replace("Closed: workshop date passed","Closed: seats and waiting list full");
 if(wsWhenFull(w)==="wait")h=h.replace("when full: waiting list",`when full: waiting list of ${wsWaitMax(w)} (${wsWaiting(w)} on it)`);
 const up=regsOf(w).filter(r=>r.wlUp&&holdsSeat(r)&&!r.wscAsk&&!wscOf(r)).length,gone=regsOf(w).filter(r=>r.wscOut&&r.status==="Cancelled").length,hr=wscHrs(w);
 const opts=[...new Set([...WSC_HRS,hr])].sort((a,b)=>a-b).map(x=>`<option value="${x}" ${x===hr?"selected":""}>${wscSpan({wscHrs:x})}</option>`).join("");
 h=h.replace('<span class="subt">Each person gets their own link on WhatsApp and answers themselves; the answer appears here.</span>',
  `<span class="subt">Each person gets their own link on WhatsApp and answers themselves; the answer appears here. Anyone who has not said they will attend when their link ends (no answer, not sure or cannot attend) is moved to Cancelled by itself; you then choose who moves up from the waiting list.</span>
  <label class="f" style="max-width:260px;margin:0">Links end after<select data-wsch aria-label="Links end after" ${isViewer()?"disabled":""}>${opts}</select></label>`+
  (gone?`<span id="wsc-gone">${gone} seat${gone===1?"":"s"} given up when the link ended.</span>`:"")+
  (up?`<span id="wsc-up"><b>${up}</b> moved up from the waiting list and not asked yet: send them their link.</span>`:""));
 const pick=wlPickBox(w);if(pick)h=h.replace('<div class="chips">',pick+'<div class="chips">');
 return h}}

/* the page the registrant opens */
{const _a=wscApi;wscApi=async function(fn,args){
 if(!LIVE&&fn==="dme_wsc_set"){const w=DB.workshops.find(z=>z.id===args.p_wid),r=w&&regsOf(w).find(z=>z.id===args.p_rid);
  if(r&&args.p_key&&r.ck===args.p_key&&r.status!=="Cancelled"&&wscLate(r)&&!(wscOf(r)&&wscOf(r).v==="yes"&&args.p_v==="no")){if(WSCP.x)WSCP.x.r.expired=true;return{error:"expired"}}}
 const x=await _a(fn,args);
 if(!LIVE&&fn==="dme_wsc_get"&&x&&x.ok){const w=DB.workshops.find(z=>z.id===args.p_wid),r=w&&regsOf(w).find(z=>z.id===args.p_rid);if(r){x.r.until=r.wscUntil||null;x.r.expired=wscLate(r)}}
 if(x&&x.error==="expired"&&WSCP.x)WSCP.x.r.expired=true;return x}}
{const _r=wscRender;wscRender=function(){const X=WSCP.x;if(!X||WSCP.done)return _r.apply(this,arguments);const w=X.w,r=X.r,a=r.rsvp&&WSC_V[r.rsvp.v]?r.rsvp:null;
 const head=formHead(null,"Will you attend?",esc(w.title||"")),dear=`<p style="margin:0">Dear <b>${esc(r.name||"participant")}</b>, you were registered for <b>${esc(w.title||"")}</b>${w.date?` on <b>${fd(w.date)}</b>`:""}.</p>`;
 if(r.status==="Cancelled"&&a&&a.auto)return wscShell(`<div class="panel fbform" id="wsc-exp">${head}${dear}<div class="flag">We did not receive your confirmation before your link ended, so your seat was given up for the waiting list.</div><p>Contact the DME&T office if you still wish to attend.</p></div>`);
 if(r.status!=="Cancelled"&&!w.past&&wscLate(r)&&!(a&&a.v==="yes"))return wscShell(`<div class="panel fbform" id="wsc-exp">${head}${dear}<div class="flag">This link ended on <b>${fdt(wscUntilOf(r))}</b>. We did not receive your confirmation, so you are marked as not attending and your seat goes to the waiting list.</div><p>Contact the DME&T office if you still wish to attend.</p></div>`);
 const res=_r.apply(this,arguments);if(r.status==="Cancelled"||w.past||!wscUntilOf(r))return res;
 const f=document.getElementById("wsc-form");if(!f)return res;const p=f.querySelector("p");
 if(wscLate(r)){f.querySelectorAll('[data-wscv="yes"],[data-wscv="maybe"]').forEach(b=>b.remove());if(p)p.insertAdjacentHTML("afterend",`<div class="flag info" id="wsc-by" style="margin:0">You said you will attend. If you can no longer come, tell us below so that the seat can go to someone on the waiting list.</div>`)}
 else if(p)p.insertAdjacentHTML("afterend",`<div class="flag" id="wsc-by" style="margin:0">Please answer by <b>${fdt(wscUntilOf(r))}</b>. If you have not said you will attend by then, your seat goes to the waiting list.</div>`);
 return res}}
