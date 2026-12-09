/* =====================================================================
   P100 · NOTIFICATIONS READ ON OPENING; WORKSHOP LINKS END AFTER 2 DAYS;
          WAITING LIST OF 12; SEATS PASS TO THE WAITING LIST BY THEMSELVES
   (sql/24_ws_waitlist_expiry.sql)
   - Bell: opening the list marks everything in it as read (the new ones
     stay highlighted while the list is open).
   - Registration: when every seat is taken the form keeps taking names for
     a waiting list (now the usual choice; "Close the form" still works),
     up to w.waitMax places (default 12), then it closes. The database
     refuses more (error wait_full).
   - "Ask to confirm on WhatsApp" gives each link an end time 2 days later
     (r.wscUntil). After that the link only says it has ended (the database
     refuses answers; someone who said "will attend" can still say they
     cannot come).
   - On staff screens (wscSweep, on every page and every minute): anyone
     holding a seat who said "cannot attend", or who did not say "will
     attend" before their link ended, is moved to Cancelled
     (r.rsvp.auto for no answer); regMove then gives the seats to the
     waiting list in the order people registered (r.wlUp marks them).
     They are then "not asked yet", so "Ask N to confirm" sends them their
     own link.
   ===================================================================== */
const WSC_DAYS=2;

/* ---------- the bell: what you see is read ---------- */
{const _p=ntPanel;ntPanel=function(){const r=_p.apply(this,arguments);try{if(ntList().some(ntUnread)){ntMarkAll();ntBell()}
 const a=document.querySelector('.ntpanel [data-act="nt-all"]');if(a)a.remove()}catch(e){}return r}}

/* ---------- waiting list size ---------- */
const wsWaitMax=w=>{const v=w&&w.waitMax;return v==null||v===""||isNaN(+v)?12:Math.max(0,Math.round(+v))};
const wsWaiting=w=>Array.isArray(w.regs)?regsOf(w).filter(r=>r.status==="Waiting list").length:(+w.waiting||0);
{const _f=wsFormState;wsFormState=function(w){const s=_f(w);if(!s.open||wsWhenFull(w)!=="wait")return s;const seats=+w.seats||0;
 if(seats&&wsHeld(w)>=seats&&wsWaiting(w)>=wsWaitMax(w))return{open:false,why:"wfull"};return s}}
{const _m=wsClosedMsg;wsClosedMsg=function(w,st){return st&&st.why==="wfull"?`All ${w.seats} seats and the ${wsWaitMax(w)} waiting-list places are filled. Registration is closed.`:_m(w,st)}}
{const _b=wsSeatBox;wsSeatBox=function(w){const h=_b(w);if(wsWhenFull(w)!=="wait")return h;const left=Math.max(0,wsWaitMax(w)-wsWaiting(w));
 return h.replace("Full: you can join the waiting list",left?`Full: ${left} waiting-list place${left===1?"":"s"} left`:"Full, waiting list full")}}

/* Seats and payment: how many places on the waiting list */
{const _s=sheetRegSettings;sheetRegSettings=function(w){_s(w);const S=SHEET;if(!S)return;const sel=document.querySelector('#sheetform [name="wf"]'),lab=sel&&sel.closest("label");
 const html=`<label class="f" id="wm-lab">Waiting list places <span class="h">how many more can register after the seats are full; they move up in the order they registered</span><input type="number" min="1" max="200" name="wm" value="${wsWaitMax(w)}"></label>`;
 if(lab)lab.insertAdjacentHTML("afterend",html);else document.getElementById("sheetform").insertAdjacentHTML("beforeend",html);
 const save=S.onSave;S.onSave=function(){const raw=String(fv("wm")||"").trim(),n=raw===""?12:Math.round(+raw);if(isNaN(n)||n<1||n>200)return fail("Enter the waiting list places, from 1 to 200.");
  const o=wsWaitMax(w),r=save.apply(this,arguments);if(r===false)return r;w.waitMax=n;if(n!==o)wlog(w,`Registration: waiting list of ${n}`);return r}}}

/* ---------- confirmation links end after 2 days ---------- */
const wscUntilOf=r=>(r&&(r.wscUntil||r.until))||"";
const wscLate=r=>!!(r&&(r.expired||(wscUntilOf(r)&&wscUntilOf(r)<new Date().toISOString())));
function wscUp(r){return r&&r.wlUp&&holdsSeat(r)?' <span class="pill p-rot">Moved up from the waiting list</span>':""}
{const _a=wscAsk;wscAsk=function(w){const before=new Date(Date.now()-1000).toISOString(),res=_a.apply(this,arguments);let n=0;
 regsOf(w).forEach(r=>{if(r.wscAsk&&r.wscAsk>=before&&holdsSeat(r)&&!wscOf(r)){r.wscUntil=new Date(Date.parse(r.wscAsk)+WSC_DAYS*864e5).toISOString();n++}});if(n)persist();return res}}

/* staff screens: seats given up go to the waiting list */
function wscSweep(w){if(!w||!Array.isArray(w.regs)||(+w.stage||0)>=6||(w.date&&w.date<iso(TODAY)))return null;const now=new Date().toISOString();
 const out=regsOf(w).filter(r=>{if(!holdsSeat(r))return false;const a=wscOf(r);if(a&&a.v==="no")return true;return!!(r.wscUntil&&r.wscUntil<now&&!(a&&a.v==="yes"))});
 if(!out.length)return null;const wl0=new Set(regsOf(w).filter(r=>r.status==="Waiting list").map(r=>r.id)),gone=[];
 out.forEach(r=>{const a=wscOf(r);if(!a||a.v!=="no")r.rsvp={v:"no",at:now,n:(a&&a.n)||"",auto:true,was:a?a.v:""};
  const why=r.rsvp.auto?`Did not confirm within ${WSC_DAYS} days of the link`:"Said through the link that they cannot attend";
  if(regMove(w,r,"Cancelled")){r.note=[r.note,why].filter(Boolean).join("; ");r.wscOut=now;gone.push(r)}});
 const up=regsOf(w).filter(r=>wl0.has(r.id)&&holdsSeat(r));up.forEach(r=>{r.wlUp=now;delete r.wscAsk;delete r.wscUntil;delete r.rsvp});
 if(!gone.length)return null;
 wlog(w,`Attendance links: ${gone.length} seat${gone.length===1?"":"s"} given up; ${up.length?`${up.length} moved up from the waiting list in the order they registered`:"nobody on the waiting list"}`);
 return{gone,up}}
const wscStaff=()=>{try{return!!(DB&&Array.isArray(DB.workshops)&&!PUB&&!WSCP.x&&!document.body.classList.contains("public")&&!isViewer()&&(!LIVE||(SYNC&&SYNC.on)))}catch(e){return false}};
function wscSweepAll(){if(!wscStaff())return[];const res=[];DB.workshops.forEach(w=>{const x=wscSweep(w);if(x)res.push({w,...x})});
 if(res.length){persist();const g=res.reduce((s,x)=>s+x.gone.length,0),u=res.reduce((s,x)=>s+x.up.length,0);
  setTimeout(()=>toast(`${g} workshop seat${g===1?"":"s"} given up${u?`; ${u} moved up from the waiting list`:""}`),0)}return res}
{const _r=render;render=function(){try{wscSweepAll()}catch(e){console.warn(e)}return _r.apply(this,arguments)}}
setInterval(()=>{try{if(wscStaff()&&wscSweepAll().length&&route.v==="ws")render()}catch(e){}},60000);

/* workshop page: the waiting list size, the end of the links, who moved up */
{const _p=regPanel;regPanel=function(w){let h=_p(w);if(!h)return h;const st=wsFormState(w);
 if(st.why==="wfull")h=h.replace("Closed: workshop date passed","Closed: seats and waiting list full");
 if(wsWhenFull(w)==="wait")h=h.replace("when full: waiting list",`when full: waiting list of ${wsWaitMax(w)} (${wsWaiting(w)} on it)`);
 const up=regsOf(w).filter(r=>r.wlUp&&holdsSeat(r)&&!r.wscAsk&&!wscOf(r)).length,gone=regsOf(w).filter(r=>r.wscOut&&r.status==="Cancelled").length;
 h=h.replace('<span class="subt">Each person gets their own link on WhatsApp and answers themselves; the answer appears here.</span>',
  `<span class="subt">Each person gets their own link on WhatsApp and answers themselves; the answer appears here. A link ends ${WSC_DAYS} days after it is sent. Anyone who says they cannot attend, or has not said they will attend by then, is moved to Cancelled by itself and the seat goes to the next person on the waiting list.</span>`+
  (gone?`<span id="wsc-gone">${gone} seat${gone===1?"":"s"} given up so far.</span>`:"")+
  (up?`<span id="wsc-up"><b>${up}</b> moved up from the waiting list and not asked yet: send them their link.</span>`:""));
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
 if(r.status==="Cancelled"&&a&&a.auto)return wscShell(`<div class="panel fbform" id="wsc-exp">${head}${dear}<div class="flag">We did not receive your confirmation within ${WSC_DAYS} days, so your seat was given to the next person on the waiting list.</div><p>Contact the DME&T office if you still wish to attend.</p></div>`);
 if(r.status!=="Cancelled"&&!w.past&&wscLate(r)&&!(a&&a.v==="yes"))return wscShell(`<div class="panel fbform" id="wsc-exp">${head}${dear}<div class="flag">This link ended on <b>${fdt(wscUntilOf(r))}</b>. We did not receive your confirmation, so you are marked as not attending and your seat goes to the next person on the waiting list.</div><p>Contact the DME&T office if you still wish to attend.</p></div>`);
 const res=_r.apply(this,arguments);if(r.status==="Cancelled"||w.past||!wscUntilOf(r))return res;
 const f=document.getElementById("wsc-form");if(!f)return res;const p=f.querySelector("p");
 if(wscLate(r)){f.querySelectorAll('[data-wscv="yes"],[data-wscv="maybe"]').forEach(b=>b.remove());if(p)p.insertAdjacentHTML("afterend",`<div class="flag info" id="wsc-by" style="margin:0">You said you will attend. If you can no longer come, tell us below so that the seat can go to someone on the waiting list.</div>`)}
 else if(p)p.insertAdjacentHTML("afterend",`<div class="flag" id="wsc-by" style="margin:0">Please answer by <b>${fdt(wscUntilOf(r))}</b>. If you have not said you will attend by then, your seat goes to the next person on the waiting list.</div>`);
 return res}}
