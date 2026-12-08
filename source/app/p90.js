/* ---------- History lists folded until tapped (p90; no SQL) ----------
   Every panel on a page that starts with a "History…" heading (workshop, exam, orientation pages and any added
   later) is shown as one line, "History · N", and opens when tapped. Opened ones stay open while the page is
   redrawn (HF.open, per page). A panel marked data-nofold stays as it is (the exam's own History tab). */
const HF={open:new Set()};
function histFold(){const M=document.getElementById("main");if(!M)return;
 M.querySelectorAll(".panel").forEach(p=>{if(p.tagName==="DETAILS"||p.dataset.folded||p.hasAttribute("data-nofold"))return;const h=p.firstElementChild;
  if(!h||h.tagName!=="H3"||!/^history\b/i.test(h.textContent.trim()))return;
  const title=h.textContent.trim(),n=[...p.querySelectorAll("tbody tr")].filter(tr=>!tr.querySelector(".empty")).length+p.querySelectorAll("li").length;
  const det=document.createElement("details");det.className=p.className+" hist-fold";det.dataset.folded="1";if(p.id)det.id=p.id;
  const sum=document.createElement("summary");sum.className="hist-sum";sum.textContent=title+(n?` · ${n}`:"");
  h.remove();det.append(sum,...p.childNodes);p.replaceWith(det);
  const key=location.hash+"|"+title;if(HF.open.has(key))det.open=true;
  det.addEventListener("toggle",()=>{det.open?HF.open.add(key):HF.open.delete(key)})})}
{const st=()=>{const M=document.getElementById("main");if(!M)return;new MutationObserver(histFold).observe(M,{childList:true,subtree:true});histFold()};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",st);else st()}
