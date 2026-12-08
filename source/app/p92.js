/* ---------- Item analysis for the paper setters (p92; no SQL) ----------
   Exam → Item analysis → "For paper setters": a report to send to the people who wrote the questions, with no
   candidate names, scores or answers. Whole paper or one section (s.sections). For each question: % correct,
   discrimination, point-biserial, how often each option was chosen, what to look at, and a plain recommendation
   (iaAdvice: check the key / remove or rewrite / rewrite / improve the options / keep). Print or save as PDF
   (a page in a new window) or Excel (EXPORTS.omrsetter). The full Excel with candidates stays for the office. */
function iaAdvice(i){if(i.dropped)return["Dropped","Already removed from marking"];if(i.nokey)return["No key","No key was entered"];
 const f=new Set((i.flags||[]).map(x=>x[0]));
 if(f.has("key"))return["Check the key","Check the answer key first; if the key is right, rewrite the question"];
 if(f.has("neg"))return["Remove or rewrite","Weaker candidates did better than stronger ones: the question may be misleading or ambiguous"];
 if(f.has("easy"))return["Make harder","Almost everyone answered correctly: make the options more plausible or test a higher level"];
 if(f.has("weak")||f.has("hard"))return["Rewrite",f.has("hard")?"Very few answered correctly and it did not separate stronger from weaker candidates well: check the wording and the level":"It did not separate stronger from weaker candidates: make the stem clearer and the options more plausible"];
 if(f.has("nfd"))return["Improve the options","Some wrong options were hardly chosen: replace them with more plausible ones"];
 return["Keep","Works well"]}
function iaSetterData(x,sp,sec){const R=iaData(x,sp);if(!R||!R.rows.length)return null;const secs=(R.s.sections||[]).map(z=>z.name).filter(Boolean);
 const items=R.items.filter(i=>!sec||(i.sec||"")===sec||(!i.sec&&(i.dropped||i.nokey)&&(R.s.sections||[]).some(z=>z.name===sec&&i.q>=z.from&&i.q<=z.to)));
 return{R,items,secs,L:"ABCDE".slice(0,R.s.opts).split("")}}
const iaPct=v=>Math.round(v*1000)/10;
function iaSetterRows(D){return D.items.map(i=>{const[a,why]=iaAdvice(i);if(i.dropped||i.nokey)return{"Q":i.q,"Section":i.sec||"","Recommendation":a,"Why":why};
 return{"Q":i.q,"Section":i.sec,"Key":i.key,"Correct %":iaPct(i.P),"Discrimination":+i.D.toFixed(2),"Point-biserial":+i.rpb.toFixed(2),...Object.fromEntries(D.L.map(l=>[l+" chosen %",iaPct(i.opt[l].all/D.R.n)])),"Blank %":iaPct(i.blank/D.R.n),"To look at":(i.flags||[]).map(f=>f[1]).join("; "),"Recommendation":a,"Why":why}})}
const IA_GUIDE=[["Correct %","Share of candidates who chose the right answer. 30–80% is the useful range; over 90% is too easy, under 20% too hard."],["Discrimination","Correct answers in the top 27% of candidates minus the bottom 27%. 0.30 or more is good, 0.20–0.29 fair, under 0.20 poor; negative means weaker candidates did better."],["Point-biserial","How well the question agrees with the rest of the paper. Over 0.20 is good; near zero or negative needs checking."],["Options chosen","A wrong option chosen by fewer than 5% is not doing its job and should be replaced."]];
EXPORTS.omrsetter=(xid,sp,sec)=>{sp=decodeURIComponent(sp||"");sec=decodeURIComponent(sec||"");const x=DB.exams.find(e=>e.id===xid),D=x?iaSetterData(x,sp,sec||""):null;if(!D)return{file:"Item analysis",sheets:[sheetFrom("Questions",[])]};
 const cnt={};D.items.forEach(i=>{const a=iaAdvice(i)[0];cnt[a]=(cnt[a]||0)+1});
 const sum=[{"Exam":`${x.title} · ${x.session}`,"Paper":sp,"Section":sec||"Whole paper","Candidates":D.R.n,"Questions":D.items.length,"Reliability of the whole paper (KR-20)":D.R.kr20==null?"":+D.R.kr20.toFixed(2),...Object.fromEntries(Object.entries(cnt).map(([k,v])=>[k,v]))}];
 return{file:`Item analysis for paper setters ${sp}${sec?" "+sec:""} ${x.session}`,sheets:[sheetFrom("Summary",sum),sheetFrom("Questions",iaSetterRows(D)),sheetFrom("How to read",IA_GUIDE.map(([a,b])=>({"Figure":a,"Meaning":b})))]}};
function iaSetterPrint(x,sp,sec){const D=iaSetterData(x,sp,sec);if(!D){toast("No results for this paper yet");return}const w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
 const R=D.R,cnt={};D.items.forEach(i=>{const a=iaAdvice(i)[0];cnt[a]=(cnt[a]||0)+1});const tone=a=>a==="Keep"?"#1b6e3a":a==="Check the key"||a==="Remove or rewrite"?"#a11d2b":"#8a5a00";
 const rows=D.items.map(i=>{const[a,why]=iaAdvice(i);if(i.dropped||i.nokey)return`<tr><td class="c"><b>${i.q}</b></td><td colspan="${5+D.L.length}">${esc(why)}</td><td style="color:${tone(a)}"><b>${esc(a)}</b></td></tr>`;
  return`<tr><td class="c"><b>${i.q}</b></td><td class="c">${esc(i.key)}</td><td class="c">${Math.round(i.P*100)}%</td><td class="c" style="${i.D<0?"color:#a11d2b;font-weight:700":i.D<.2?"color:#8a5a00":""}">${iaD(i.D)}</td><td class="c">${iaD(i.rpb)}</td>
   ${D.L.map(l=>`<td class="c" style="${i.key.includes(l)?"font-weight:700;background:#e7f3ea":i.nfd.includes(l)?"color:#999":""}">${Math.round(i.opt[l].all/R.n*100)}%</td>`).join("")}<td>${(i.flags||[]).map(f=>esc(f[1])).join("<br>")||"—"}</td><td style="color:${tone(a)}"><b>${esc(a)}</b><div class="s">${esc(why)}</div></td></tr>`}).join("");
 w.document.write(`<!doctype html><meta charset="utf-8"><title>Item analysis · ${esc(sp)}${sec?" · "+esc(sec):""}</title><style>body{font:12px Arial,sans-serif;margin:22px;color:#111}h1{font-size:17px;margin:0}h2{font-size:14px;margin:16px 0 6px}.hd{display:flex;gap:12px;align-items:center;border-bottom:2px solid #7a1f2b;padding-bottom:8px;margin-bottom:10px}.hd img{height:54px}p{margin:4px 0}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px;vertical-align:top}th{background:#f0eae6;text-align:center}td.c{text-align:center;white-space:nowrap}.s{font-weight:400;color:#444;font-size:11px}.k{display:flex;gap:18px;flex-wrap:wrap;margin:8px 0}.k div{border:1px solid #ccc;border-radius:6px;padding:6px 10px}.k b{display:block;font-size:16px}@media print{body{margin:10mm}tr{page-break-inside:avoid}}</style>
 <div class="hd">${dmetHeadLogos().replace(/class="fh-[a-z]+"/g,"")}<div><h1>Item analysis for the paper setters</h1><p>Rawalpindi Institute of Cardiology · Department of Medical Education and Training</p></div></div>
 <p><b>${esc(x.title)}</b> · ${esc(x.session)}${x.date?" · "+fd(x.date):""} · Paper: <b>${esc(sp)}</b>${sec?` · Section: <b>${esc(sec)}</b>`:""}</p>
 <div class="k"><div><b>${R.n}</b>candidates</div><div><b>${D.items.length}</b>questions</div><div><b>${R.kr20==null?"—":R.kr20.toFixed(2)}</b>reliability of the whole paper (KR-20)</div>${Object.entries(cnt).map(([k,v])=>`<div><b style="color:${tone(k)}">${v}</b>${esc(k)}</div>`).join("")}</div>
 <p>Please review the questions marked for a change and send the corrected versions to the DME&amp;T office. Candidates' names and marks are not in this report.</p>
 <h2>Question by question</h2><table><thead><tr><th>Q</th><th>Key</th><th>Correct</th><th>Discrim.</th><th>r<sub>pb</sub></th>${D.L.map(l=>`<th>${l}</th>`).join("")}<th>To look at</th><th>Recommendation</th></tr></thead><tbody>${rows}</tbody></table>
 <h2>How to read the figures</h2><table>${IA_GUIDE.map(([a,b])=>`<tr><td style="width:120px"><b>${a}</b></td><td>${b}</td></tr>`).join("")}<tr><td><b>Shading</b></td><td>The correct option is shaded green; options chosen by under 5% are grey.</td></tr></table>
 <p class="s" style="margin-top:12px">Printed ${fd(iso(TODAY))} by the DME&amp;T office.</p><script>setTimeout(()=>print(),300)<\/script>`);w.document.close()}
function sheetIaSetter(x,sp){const D=iaSetterData(x,sp,"");if(!D){toast("No results for this paper yet");return}
 openSheet("Item analysis for the paper setters",`<p style="margin:0">A report to send to the question writers of <b>${esc(sp)}</b>: each question's figures and what to do with it (keep, rewrite, check the key, remove). Candidates' names and marks are left out.</p>
  ${D.secs.length?`<label class="f">Which questions<select id="ias-sec"><option value="">Whole paper (${D.items.length} questions)</option>${D.secs.map(s=>`<option value="${esc(s)}">${esc(s)} only</option>`).join("")}</select></label>`:""}
  <div class="actions" style="justify-content:flex-start"><button type="button" class="btn primary" data-act="ias-print" data-x="${esc(x.id)}" data-sp="${esc(sp)}">Print or save as PDF</button><button type="button" class="btn" data-act="ias-xl" data-x="${esc(x.id)}" data-sp="${esc(sp)}">Excel for the setters</button></div>
  <p class="subt" style="margin:0">To send it on WhatsApp: save it as PDF (in the print window choose "Save as PDF"), then attach the file.</p>`)}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="ias-open"],[data-act="ias-print"],[data-act="ias-xl"]');if(!b||!DB)return;e.preventDefault();
 if(b.dataset.act==="ias-open"){const x=DB.exams.find(z=>z.id===route.id);if(x)sheetIaSetter(x,UI.iaSp);return}
 const x=DB.exams.find(z=>z.id===b.dataset.x),sec=(document.getElementById("ias-sec")||{}).value||"";if(!x)return;
 if(b.dataset.act==="ias-print")return iaSetterPrint(x,b.dataset.sp,sec);
 doExport(`omrsetter:${x.id}:${encodeURIComponent(b.dataset.sp)}:${encodeURIComponent(sec)}`,b)});
{const _p=iaPanel;iaPanel=function(x){const h=_p(x);if(!h||!/id="ia"/.test(h)||isViewer())return h;
 return h.replace(/(<h3 style="margin:0">Item analysis<\/h3>)(<button class="btn small" data-export="omritem:[^"]*">)([^<]*)(<\/button>)/,`$1<div class="actions"><button class="btn small primary" data-act="ias-open">For paper setters</button>$2Full Excel (with candidates)$4</div>`)}}
