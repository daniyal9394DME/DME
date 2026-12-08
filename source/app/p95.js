/* ---------- Easier to use on phones and long lists (p95; no SQL) ----------
   1. Filters fold on phones (700 px or narrower): on a list page whose filter panel starts with a search box
      (PGT register, faculty, supervisors, leave, ...), the search box stays and the other filters fold under
      "Filters · N on". Opened stays opened on that page (UF.open).
   2. "More" menu on phones: a page heading with 4 or more buttons keeps the main button and one other; the rest
      go under "More" (closes on a tap outside).
   3. Date arrows kept together (‹ date › Today) on PGT attendance: day, week, in and out, month (build.py reps);
      the month view gets ‹ › and "This month".
   4. Back to top: a round button after scrolling down a long page. Long tables (more than 30 rows) scroll inside
      their own box so the column headings stay in view. */
const UF={open:new Set()};
const ufPhone=()=>matchMedia("(max-width:700px)").matches;
function ufFilters(){const M=document.getElementById("main");if(!M||!ufPhone())return;
 [...M.children].forEach(p=>{if(!p.classList.contains("panel")||p.classList.contains("flush")||p.dataset.uf)return;
  const tb=p.firstElementChild;if(!tb||!tb.classList.contains("toolbar"))return;
  const q=[...tb.children].find(c=>c.tagName==="INPUT"&&c.type!=="date"&&c.type!=="month");if(!q)return;
  const rest=[...tb.children].filter(c=>c!==q),more=[...p.children].filter(c=>c!==tb);
  if(!rest.length&&!more.length)return;
  if(!rest.some(c=>c.matches("select,.chips,.seg,input,button"))&&!more.some(c=>c.matches(".chips,.toolbar,.seg")||c.querySelector("select,.chip")))return;
  let on=0;p.querySelectorAll("select").forEach(s=>{if(s.selectedIndex>0)on++});
  p.querySelectorAll(".chips,.seg").forEach(g=>{const b=[...g.querySelectorAll(".chip")];const i=b.findIndex(x=>x.getAttribute("aria-pressed")==="true");if(i>0)on++});
  const det=document.createElement("details");det.className="uf-fold";const sum=document.createElement("summary");
  sum.innerHTML=`Filters${on?` · <b>${on} on</b>`:""}`;det.append(sum);
  if(rest.length){const t2=document.createElement("div");t2.className="toolbar";t2.append(...rest);det.append(t2)}
  det.append(...more);p.append(det);p.dataset.uf="1";
  const key=location.hash.split("?")[0]||"#";if(UF.open.has(key))det.open=true;
  det.addEventListener("toggle",()=>{det.open?UF.open.add(key):UF.open.delete(key)})})}
function ufMore(){const M=document.getElementById("main");if(!M||!ufPhone())return;
 M.querySelectorAll(":scope > .head > .actions, :scope > .head .actions").forEach(a=>{if(a.dataset.uf)return;
  const bs=[...a.children].filter(c=>c.matches("button,a.btn,label.btn")&&!c.hidden&&c.style.display!=="none");if(bs.length<4)return;
  const keep=[];const pri=bs.find(b=>b.classList.contains("primary"));if(pri)keep.push(pri);
  for(const b of bs){if(keep.length>=2)break;if(!keep.includes(b)&&!b.classList.contains("danger"))keep.push(b)}
  const move=bs.filter(b=>!keep.includes(b));if(move.length<2)return;
  const det=document.createElement("details");det.className="more-acts";
  det.innerHTML=`<summary class="btn small" aria-label="More actions">More ▾</summary><div class="more-pop"></div>`;
  det.lastElementChild.append(...move);a.append(det);a.dataset.uf="1";
  det.addEventListener("toggle",()=>{if(!det.open)return;det.classList.remove("toright");const r=det.getBoundingClientRect();if(r.left+Math.min(260,innerWidth-32)>innerWidth-12)det.classList.add("toright")})})}
function ufTall(){const M=document.getElementById("main");if(!M)return;
 M.querySelectorAll(".tblwrap:not(.tall)").forEach(w=>{const t=w.querySelector(":scope > table");if(!t||!t.tHead)return;
  if(t.tBodies[0]&&t.tBodies[0].rows.length>30)w.classList.add("tall")})}
function ufRun(){try{ufFilters();ufMore();ufTall()}catch(e){}}
{const st=()=>{const M=document.getElementById("main");if(!M)return;new MutationObserver(ufRun).observe(M,{childList:true,subtree:true});ufRun();
  const b=document.createElement("button");b.id="totop";b.type="button";b.className="totop";b.setAttribute("aria-label","Back to top");b.title="Back to top";
  b.innerHTML=`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  b.addEventListener("click",()=>{const sm=document.documentElement.classList.contains("fx");window.scrollTo({top:0,behavior:sm?"smooth":"auto"})});
  document.body.append(b);
  const sh=()=>{b.classList.toggle("on",window.scrollY>1200&&!document.body.classList.contains("public"))};
  window.addEventListener("scroll",sh,{passive:true});window.addEventListener("hashchange",()=>setTimeout(sh,50));sh()};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",st);else st()}
document.addEventListener("click",e=>{document.querySelectorAll("details.more-acts[open]").forEach(d=>{if(!d.contains(e.target))d.open=false})});
/* month view: ‹ › and "This month" */
document.addEventListener("click",e=>{const t=e.target.closest("[data-bio-mstep]");if(!t||!DB)return;const n=+t.dataset.bioMstep;
 if(n===0){UI.bioM=iso(TODAY).slice(0,7)}else{const[y,m]=(UI.bioM||iso(TODAY).slice(0,7)).split("-").map(Number);const d=new Date(y,m-1+n,1);UI.bioM=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`}
 render()});
