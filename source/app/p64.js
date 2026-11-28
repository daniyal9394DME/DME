
/* =====================================================================
   P64 · START-UP SCREEN
   The animated DME&T screen (build/splash.html) shows as soon as the page
   starts to open: the emblem beats, a gold ring turns, a heartbeat line
   draws. "Connecting…" and "Loading the DME&T records…" (after signing in)
   show on it. It fades out as soon as the first page (sign-in, dashboard
   or a form) appears, after at least a moment so it does not flicker.
   ===================================================================== */
const SPLASH_HTML=(document.getElementById("splash")||{}).outerHTML||"",SPLASH_MIN=900;
{const s=document.getElementById("splash");if(s)s.dataset.at=Date.now()}
function splashMsg(t){let s=document.getElementById("splash");
 if(!s&&SPLASH_HTML){document.body.insertAdjacentHTML("afterbegin",SPLASH_HTML);s=document.getElementById("splash");s.dataset.at=Date.now()}
 if(!s)return;delete s.dataset.going;s.classList.remove("out");
 const m=document.getElementById("splash-msg");if(m)m.innerHTML=`${esc(String(t).replace(/…$/,""))}<span>.</span><span>.</span><span>.</span>`}
function splashHide(){const s=document.getElementById("splash");if(!s||s.dataset.going)return;s.dataset.going="1";const wait=Math.max(0,SPLASH_MIN-(Date.now()-(+s.dataset.at||0)));
 setTimeout(()=>{if(!s.dataset.going)return;s.classList.add("out");setTimeout(()=>{if(s.dataset.going)s.remove()},500)},wait)}
/* the first page appearing (anything written into the main area) ends the start-up screen */
{const m=document.getElementById("main");if(m)new MutationObserver(()=>{if(m.childElementCount)splashHide()}).observe(m,{childList:true})}
