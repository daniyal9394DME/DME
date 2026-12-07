/* =====================================================================
   P87 · OPENING ON SLOW OR BLOCKING NETWORKS
   - The database library comes from this site (lib-supabase.js, published
     from source/hosting/) and only if that fails from the CDN; each try has
     a time limit (loadSupa). The QR and Excel libraries are also on the
     site, with the CDN as a fall-back (build.py, live page only).
   - If the app is still connecting after 15 s, a notice offers: try again,
     use the second address (the Cloudflare forwarder) at once, and test
     the connection (check.html).
   - A start that took more than 15 s, or needed the CDN or the forwarder,
     is noted under Settings → Data and backup → Problems (kind
     "Start-up"), so the office can see how often it happens.
   ===================================================================== */
const SUPA_LOCAL="lib-supabase.js";
const START={lib:"",slow:false};
function supaTry(src,ms){return new Promise((ok,no)=>{if(window.supabase&&window.supabase.createClient)return ok();const s=document.createElement("script");s.src=src;
 const t=setTimeout(()=>no(new Error("timeout")),ms);s.onload=()=>{clearTimeout(t);window.supabase&&window.supabase.createClient?ok():no(new Error("empty"))};s.onerror=()=>{clearTimeout(t);no(new Error("not found"))};document.head.append(s)})}
function loadSupa(){return supaTry(SUPA_LOCAL,10000).then(()=>{START.lib=START.lib||"this site"}).catch(()=>supaTry(SUPA_JS,15000).then(()=>{START.lib="the CDN"}))
 .catch(()=>{if(window.supabase&&window.supabase.createClient){START.lib="this site (late)";return}throw new Error("The app could not load its database library from this site or from cdn.jsdelivr.net. The network may be slow or blocking them.")})}
/* still connecting after 15 s: say so, and offer what can help */
const startWaiting=()=>document.body.classList.contains("live")&&!DB&&!document.querySelector("#main form, #main input, #main h2");
function startNotice(){if(document.getElementById("netslow")||!startWaiting())return;START.slow=true;const px=String(window.DME_PROXY||"").trim();
 const d=document.createElement("div");d.id="netslow";d.setAttribute("role","status");
 d.style.cssText="position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;max-width:560px;margin:0 auto;background:var(--surface,#fff);color:var(--ink,#111);border:1px solid var(--line,#ddd);border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.18);padding:14px 16px;display:grid;gap:10px";
 d.innerHTML=`<b>Still connecting…</b><span style="font-size:14px">The network is slow or may be blocking the app. You can wait, or:</span><div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn primary" type="button" data-netslow="again">Try again</button>${px?`<button class="btn" type="button" data-netslow="proxy">Use the second address</button>`:""}<a class="btn" href="check.html">Test the connection</a></div>`;
 document.body.append(d)}
function startDone(){const d=document.getElementById("netslow");if(d)d.remove()}
document.addEventListener("click",e=>{const b=e.target.closest("[data-netslow]");if(!b)return;e.preventDefault();
 if(b.dataset.netslow==="proxy"){try{localStorage.setItem("dme-net-proxy",String(Date.now()))}catch(x){}}location.reload()});
if(typeof LIVE!=="undefined"&&LIVE){setTimeout(startNotice,15000);const iv=setInterval(()=>{if(document.getElementById("netslow")&&!startWaiting())startDone()},1000);setTimeout(()=>clearInterval(iv),180000)}
/* note a slow start in Problems */
function startReport(){try{if(!DB||typeof errLog!=="function")return;const s=Math.round(performance.now()/1000),via=typeof NET!=="undefined"?NET.via:"direct";
 const bits=[];if(s>15)bits.push(`took ${s} s`);if(START.lib&&START.lib!=="this site")bits.push(`library from ${START.lib}`);if(via==="proxy")bits.push("database through the second address");
 if(!bits.length)return;errLog("#start",s>15?"Slow start (over 15 seconds)":via==="proxy"?"Started through the second address":"Database library came from the CDN",`${bits.join("; ")} · ${navigator.connection&&navigator.connection.effectiveType?"network "+navigator.connection.effectiveType+" · ":""}${new Date().toLocaleString("en-GB")}`,"Start-up")}catch(e){}}
{const _a=afterLogin;afterLogin=async function(){const r=await _a.apply(this,arguments);startDone();setTimeout(startReport,4000);return r}}
