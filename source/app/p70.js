
/* =====================================================================
   P70 · SMOOTHER MOVEMENT
   - Pages rise in gently when you open another page (not when the same
     page is redrawn, e.g. after saving or when others make changes).
   - Side panels slide in and out; pop-ups (QR codes, the bell) fade and
     zoom; one panel replacing another changes without a second slide.
   - Closing: the closed panel is removed at once, as before, and a
     picture of it (in a closed shadow root, so no code or test can find
     it) slides away and is then removed.
   - The phone menu glides and the page behind it dims; section buttons,
     Settings groups and menu groups fade in what they show; buttons give
     a slight press; messages at the bottom fade in and out; light/dark
     changes smoothly.
   - Off when the device asks for less movement, or in My preferences →
     Animations (kept on this device).
   ===================================================================== */
const FX_K="ric-dme-motion";
const FX_OUT="cubic-bezier(.22,1,.36,1)",FX_IN="cubic-bezier(.4,0,1,1)",FX_SHEET="cubic-bezier(.32,.72,0,1)";
function fxPref(){try{return localStorage.getItem(FX_K)||"auto"}catch(e){return"auto"}}
function fxOn(){const p=fxPref();if(p==="off")return false;if(p==="on")return true;try{return!matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){return true}}
function fxApply(){document.documentElement.classList.toggle("fx",fxOn())}
fxApply();try{matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change",fxApply)}catch(e){}
const fxAnim=(el,kf,o)=>{try{if(el&&el.animate&&fxOn())return el.animate(kf,{easing:FX_OUT,fill:"backwards",...o})}catch(e){}return null};
const FX_RISE=[{opacity:0,transform:"translateY(10px)"},{opacity:1,transform:"none"}];
/* a few blocks, one after another */
function fxStagger(L,o={}){L.slice(0,o.max||10).forEach((el,i)=>fxAnim(el,o.kf||FX_RISE,{duration:o.d||420,delay:(o.step==null?35:o.step)*i}))}

/* ---------- 1. pages ---------- */
let FX_PAGE=null;
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{const k=route.v+"-"+(route.id||"");
 if(k!==FX_PAGE){FX_PAGE=k;const m=document.getElementById("main");if(m)fxStagger([...m.children])}}catch(e){}return r}}

/* ---------- 2. side panels and pop-ups ---------- */
const fxKind=el=>!el||el.nodeType!==1?null:el.classList.contains("sheet")?"sheet":el.classList.contains("ntpanel")?"nt":el.classList.contains("qrfull")?"qr":el.classList.contains("scrim")?(el.classList.contains("nt-scrim")?"scrim-nt":"scrim"):"other";
const FX_ENTER={
 sheet:[[{transform:"translateX(100%)"},{transform:"none"}],{duration:420,easing:FX_SHEET}],
 scrim:[[{opacity:0},{opacity:1}],{duration:300,easing:"ease-out"}],
 qr:[[{opacity:0,transform:"scale(.94) translateY(8px)"},{opacity:1,transform:"none"}],{duration:320}],
 nt:[[{opacity:0,transform:"translateY(-8px) scale(.97)"},{opacity:1,transform:"none"}],{duration:240}],
 other:[[{opacity:0,transform:"scale(.97)"},{opacity:1,transform:"none"}],{duration:260}]};
const FX_LEAVE={
 sheet:[[{transform:"none"},{transform:"translateX(100%)"}],{duration:260,easing:FX_IN}],
 scrim:[[{opacity:1},{opacity:0}],{duration:240,easing:"ease-in"}],
 qr:[[{opacity:1,transform:"none"},{opacity:0,transform:"scale(.96) translateY(6px)"}],{duration:200,easing:FX_IN}],
 nt:[[{opacity:1,transform:"none"},{opacity:0,transform:"translateY(-6px) scale(.98)"}],{duration:160,easing:FX_IN}],
 other:[[{opacity:1},{opacity:0}],{duration:180,easing:FX_IN}]};
/* the closing picture: in a closed shadow root with the page's styles, under any new panel */
let FX_HOST=null,FX_ROOT=null,FX_CSS=null,FX_CSSN=-1;
function fxRoot(){if(!FX_HOST||!FX_HOST.isConnected){FX_HOST=document.createElement("div");FX_HOST.id="fx-ghosts";FX_HOST.setAttribute("aria-hidden","true");FX_HOST.inert=true;
  FX_HOST.style.cssText="position:fixed;inset:0;z-index:40;pointer-events:none;contain:strict";
  /* same layer as the top bar and panels: after the top bar, before the panels in the page, so it shows above the bar and under a new panel */
  const ov=document.getElementById("overlay");if(ov)ov.before(FX_HOST);else document.body.append(FX_HOST);FX_ROOT=FX_HOST.attachShadow({mode:"closed"})}
 const st=[...document.querySelectorAll("style")];if(st.length!==FX_CSSN){FX_CSSN=st.length;const s=new CSSStyleSheet();s.replaceSync(st.map(x=>x.textContent).join("\n").replace(/@import[^;]*;/g,"")+"\n*{pointer-events:none!important}");FX_CSS=s}
 FX_ROOT.adoptedStyleSheets=[FX_CSS];return FX_ROOT}
function fxGhost(el,kind){try{if(!("adoptedStyleSheets" in Document.prototype))return;const c=el.cloneNode(true);
 /* keep what was typed, so the panel looks the same as it slides away */
 const a=el.querySelectorAll("input,textarea,select"),b=c.querySelectorAll("input,textarea,select");a.forEach((x,i)=>{const y=b[i];if(!y)return;if(x.type==="checkbox"||x.type==="radio")y.checked=x.checked;else if(x.type!=="file")y.value=x.value});
 const sc=el.querySelector(".body"),root=fxRoot();root.append(c);if(sc){const cb=c.querySelector(".body");if(cb)cb.scrollTop=FX_SCROLL.get(el)||0}
 const [kf,o]=FX_LEAVE[kind]||FX_LEAVE.other;const an=c.animate(kf,{fill:"forwards",...o});const done=()=>c.remove();an.onfinish=done;an.oncancel=done;setTimeout(done,(o.duration||250)+200)}catch(e){}}
/* scroll position inside a panel is lost when it is removed: note it as it changes */
const FX_SCROLL=new WeakMap();document.addEventListener("scroll",e=>{const t=e.target;if(t&&t.classList&&t.classList.contains("body")){const s=t.closest(".sheet");if(s)FX_SCROLL.set(s,t.scrollTop)}},true);
function fxOverlay(){const ov=document.getElementById("overlay");if(!ov||ov.dataset.fx)return;ov.dataset.fx="1";
 new MutationObserver(ms=>{if(!fxOn())return;const add=[],rem=[];ms.forEach(m=>{m.addedNodes.forEach(n=>n.nodeType===1&&n.isConnected&&add.push(n));m.removedNodes.forEach(n=>n.nodeType===1&&!n.isConnected&&rem.push(n))});
  const ak=new Set(add.map(fxKind)),rk=new Set(rem.map(fxKind));
  /* one panel replacing another of the same kind (a form redrawn, the bell list after "Mark all as read"): no new slide */
  add.forEach(n=>{const k=fxKind(n);if(rk.has(k))return;const [kf,o]=FX_ENTER[k==="scrim-nt"?"scrim":k]||FX_ENTER.other;if(k==="scrim-nt")return;fxAnim(n,kf,o)});
  rem.forEach(n=>{const k=fxKind(n);if(ak.has(k)||k==="scrim-nt")return;fxGhost(n,k==="scrim-nt"?"scrim":k)})}).observe(ov,{childList:true})}
fxOverlay();

/* ---------- 3. section buttons, Settings groups, menu groups, folds ---------- */
document.addEventListener("click",e=>{if(!fxOn())return;
 if(e.target.closest(".secbar [data-sec]")){setTimeout(()=>fxStagger([...document.querySelectorAll("#main .panel[data-sec]:not(.sechide)")],{max:6,d:340}),0);return}
 const st=e.target.closest("main .st-tab");if(st){setTimeout(()=>{const g=document.querySelector(`main .st-grp[data-stgrp="${st.dataset.sttab}"]`);if(g)fxStagger([...g.querySelectorAll(":scope > .panel:not([hidden])")],{max:6,d:340})},0);return}
 const ng=e.target.closest("#nav .ngb");if(ng){const g=ng.dataset.ng;setTimeout(()=>{const b=document.querySelector(`#nav .ngb[data-ng="${CSS.escape(g)}"]`);if(!b||b.getAttribute("aria-expanded")!=="true")return;const L=[];let n=b.nextElementSibling;
  while(n&&!n.classList.contains("ng")&&!n.classList.contains("navprefs")){if(n.matches("a:not(.nvh)"))L.push(n);n=n.nextElementSibling}
  fxStagger(L,{kf:[{opacity:0,transform:"translateX(-8px)"},{opacity:1,transform:"none"}],d:280,step:22,max:20})},0)}});
document.addEventListener("toggle",e=>{const d=e.target;if(!fxOn()||!d||d.tagName!=="DETAILS"||!d.open)return;fxStagger([...d.children].filter(c=>c.tagName!=="SUMMARY"),{d:300,step:25,max:6,kf:[{opacity:0,transform:"translateY(-4px)"},{opacity:1,transform:"none"}]})},true);

/* ---------- 4. messages at the bottom ---------- */
{const _t=toast;toast=function(m){const had=document.querySelector(".toast");_t(m);const t=document.querySelector(".toast");if(!t||!fxOn())return;
 t.classList.remove("fx-out");if(!had)fxAnim(t,[{opacity:0,transform:"translate(-50%,14px) scale(.98)"},{opacity:1,transform:"translate(-50%,0)"}],{duration:340});
 else fxAnim(t,[{transform:"translate(-50%,0) scale(1.03)"},{transform:"translate(-50%,0)"}],{duration:220});
 clearTimeout(toastT);toastT=setTimeout(()=>{t.classList.add("fx-out");setTimeout(()=>{if(t.classList.contains("fx-out"))t.remove()},240)},2600)}}

/* ---------- 5. light / dark: colours change smoothly ---------- */
let FX_THT;function fxTheme(){if(!fxOn())return;const r=document.documentElement;r.classList.add("fx-theme");clearTimeout(FX_THT);FX_THT=setTimeout(()=>r.classList.remove("fx-theme"),450)}
document.addEventListener("click",e=>{if(e.target.closest("[data-theme-set]"))fxTheme()},true);
document.addEventListener("change",e=>{if(e.target.closest&&e.target.closest("#sheetform")&&e.target.name==="theme")fxTheme()},true);

/* ---------- 6. My preferences → Animations ---------- */
{const _p=prefsSheet;prefsSheet=function(){_p();const f=document.getElementById("sheetform");if(!f)return;const lay=[...f.querySelectorAll(".f")].find(x=>/^Layout/.test((x.querySelector(".lbl")||{}).textContent||""));
 const p=fxPref(),os=(()=>{try{return matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){return false}})();
 const h=`<div class="f" id="fx-pref"><span class="lbl" style="font-weight:600">Animations</span><div class="seg3 wide" role="radiogroup">${[["auto","Smooth"],["off","Off"]].map(([v,l])=>`<label><input type="radio" name="fxmotion" value="${v}" ${(p==="off"?"off":"auto")===v?"checked":""}><span>${l}</span></label>`).join("")}</div>
  <span class="subt">${os?"This device asks for less movement, so animations stay off unless you choose Smooth here.":"Pages, panels and menus move smoothly. Choose Off for instant changes."}</span></div>`;
 if(lay)lay.insertAdjacentHTML("afterend",h);else f.insertAdjacentHTML("afterbegin",h);
 if(os&&p==="auto"){const r=f.querySelector('[name="fxmotion"][value="off"]');if(r)r.checked=true}}}
document.addEventListener("change",e=>{const t=e.target;if(t.name!=="fxmotion")return;const os=(()=>{try{return matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){return false}})();
 try{if(t.value==="off")localStorage.setItem(FX_K,"off");else if(os)localStorage.setItem(FX_K,"on");else localStorage.removeItem(FX_K)}catch(e){}fxApply();toast(t.value==="off"?"Animations off":"Animations on")});
document.addEventListener("click",e=>{if(e.target.closest('[data-act="prefs-reset"]')){try{localStorage.removeItem(FX_K)}catch(e){}fxApply()}},true);

if(!document.getElementById("fx-css"))document.head.insertAdjacentHTML("beforeend",`<style id="fx-css">
/* the old quick slide is replaced by the movement above */
.sheet{animation:none!important}
html.fx .btn,html.fx .chip,html.fx .st-tab,html.fx .sidenav a,html.fx .kpi,html.fx .seg3 label span,html.fx .seg3 button,html.fx .nt-item,html.fx .bellbtn,html.fx .avbtn,html.fx .secbar .chip{transition:background-color .2s ease,color .2s ease,border-color .2s ease,box-shadow .25s ease,transform .18s ${FX_OUT}}
html.fx .btn:active:not(:disabled),html.fx .chip:active,html.fx .bellbtn:active,html.fx .avbtn:active,html.fx .st-tab:active{transform:scale(.97)}
html.fx a.kpi:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(60,20,25,.10)}
html.fx a.kpi:active{transform:translateY(0) scale(.99)}
/* phone menu: glides, and the page behind dims gradually */
@media(max-width:1099px){
 html.fx .sidenav{transition:transform .38s ${FX_SHEET},box-shadow .38s ease}
 html.fx .navscrim{display:block;position:fixed;inset:0;z-index:44;background:rgba(20,10,8,.4);opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s}
 html.fx body.navopen .navscrim{opacity:1;visibility:visible;transition:opacity .3s ease,visibility 0s}
}
html.fx #userbox.open .whobox{animation:fxPop .2s ${FX_OUT};transform-origin:top right}
@keyframes fxPop{from{opacity:0;transform:translateY(-6px) scale(.97)}}
html.fx .toast.fx-out{opacity:0;transform:translate(-50%,10px);transition:opacity .22s ease,transform .22s ${FX_IN}}
html.fx.fx-theme,html.fx.fx-theme *{transition:background-color .35s ease,color .35s ease,border-color .35s ease,fill .35s ease!important}
html:not(.fx) .sidenav{transition:none!important}
</style>`);
