/* =====================================================================
   p101 · overnight check: small fixes, the PGT profile at a glance,
   and charts on the dashboard
   ===================================================================== */

/* ---------- 1. fixes found in the check ---------- */
/* a PGT with no machine number cannot punch: not on duty on the machine, never "absent" */
{const _b=bioDay;bioDay=function(D){const R=_b(D);
 R.rows.forEach(r=>{if(r&&!r.no&&!r.why&&!r.first&&r.st!=="Excused"){r.why="No machine number yet";r.st="Not on duty";r.notes=(r.notes||[]).filter(n=>n!=="no machine number");r.bdFlag=false;r.bdK=""}});return R}}
/* department chips on PGT attendance: every PGT in the department (they showed only "All 0" until numbers were given) */
bioSpecList=function(){const n=new Map();bioPgts().forEach(p=>{if(p.spec)n.set(p.spec,(n.get(p.spec)||0)+1)});return[...n.keys()].sort((a,b)=>specIdx(a)-specIdx(b)||a.localeCompare(b)).map(s=>[s,n.get(s)])};
/* "starts in 0 days" and "1 days" */
const startsIn=n=>n<=0?"starts today":n===1?"starts tomorrow":`starts in ${n} days`;
{const fx=s=>typeof s==="string"?s.replace(/month starts in 0 days/,"month has started").replace(/starts in 1 days/,"starts in 1 day"):s;
 const _e=exFlags;exFlags=function(){return _e.apply(this,arguments).map(fx)};
 const _o=orFlags;orFlags=function(){return _o.apply(this,arguments).map(fx)}}
/* a workshop registration saved without its answers (or an empty entry) no longer stops the workshop page */
{const _s=shapeFix;shapeFix=function(){const r=_s.apply(this,arguments);try{(DB.workshops||[]).forEach(w=>{if(!Array.isArray(w.regs))return;
  if(w.regs.some(x=>!x||typeof x!=="object"))w.regs=w.regs.filter(x=>x&&typeof x==="object");w.regs.forEach(x=>{if(!x.a||typeof x.a!=="object")x.a={}})})}catch(e){}return r}}

/* ---------- 2. the PGT profile at a glance ---------- */
const pgtTrainPct=(p,c)=>{if(!p.start||!c.comp)return null;const a=P(p.start),b=P(c.comp);if(!(b>a))return null;return Math.max(0,Math.min(100,Math.round((TODAY-a)/(b-a)*100)))};
function pgtGlance(p){if(!p||p.reg!=="Verified")return"";const c=CUR.get(p.id);if(!c)return"";const T=[];
 const tile=(sec,lbl,val,sub,extra)=>`<button type="button" class="gl-t" data-glsec="${esc(sec)}"><span class="gl-l">${lbl}</span><span class="gl-v">${val}</span>${extra||""}${sub?`<span class="gl-s">${sub}</span>`:""}</button>`;
 /* training: how far through */
 const pc=pgtTrainPct(p,c);
 if(pc!=null){const left=c.toComp;T.push(tile("Training","Training",`${c.departed?esc(c.status):pc+"% done"}`,c.departed?`Ended ${fd(c.statusDate)}`:`${c.year?"Year "+c.year+" · ":""}${left?left+" day"+(left===1?"":"s")+" to completion":"completion date reached"}`,
  `<span class="gl-m" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pc}" aria-label="Training ${pc}% done"><i style="width:${pc}%"></i></span>`))}
 else T.push(tile("Training","Training","—","Start date or duration missing"));
 /* where now */
 let now=c.phase,sub="";if(c.leave){now="On leave";sub=`${esc(c.leave.type||"")} until ${fd(c.leave.end)}`}else if(c.pk==="rot"){now="On rotation";sub=`${esc(c.rotSite||"")}${c.ret?` · back ${fd(c.ret)}`:""}`}else if(c.pk==="ric")now="At RIC";
 T.push(tile("Timeline","Where now",esc(now),sub));
 /* supervisor */
 T.push(tile("Training","Supervisor",c.sup?esc(facName(c.sup)):'<span class="gl-bad">None</span>',c.sup&&c.sup.desig?esc(c.sup.desig):""));
 /* exams */
 if(typeof pgtExams==="function"&&(canSee("exams")||canSee("pgts"))){let R=[];try{R=pgtExams(p)}catch(e){}
  const sat=R.filter(r=>!r.ab),pass=sat.filter(r=>r.pass).length,last=sat[sat.length-1];
  T.push(tile("Exams","Internal exams",sat.length?`${pass} of ${sat.length} passed`:"None yet",last&&last.m!=null?`Last: ${last.m}%${R.some(r=>r.ab)?` · ${R.filter(r=>r.ab).length} absent`:""}`:R.some(r=>r.ab)?`${R.filter(r=>r.ab).length} absent`:""))}
 /* workshops */
 if(typeof pgtWsRegs==="function"&&(canSee("pgts")||canSee("workshops"))){let L=[];try{L=pgtWsRegs(p)}catch(e){}const att=L.filter(x=>x.w.stage>=5&&x.r.present).length,up=L.filter(x=>x.w.stage<5&&x.r.status!=="Cancelled").length;
  T.push(tile("Workshops","Workshops",`${att} attended`,up?`${up} coming up`:""))}
 /* attendance this month (the same punches the profile's own panel loads) */
 if(typeof bioMonthRows==="function"){const m=iso(TODAY).slice(0,7),pm=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()-1,1)).slice(0,7),from=pm+"-01",to=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()+1,0));
  if(p.bioNo==null||!String(p.bioNo).trim())T.push(tile("Fingerprint attendance","Attendance this month","—","No machine number yet"));
  else if(BIO.key===from+"|"+to&&!BIO.busy&&!BIO.err){let o=null;try{o=bioMonthRows(m).find(x=>x.p.id===p.id)}catch(e){}const q=o?bioPct(o):null;
   T.push(tile("Fingerprint attendance","Attendance this month",q==null?"—":q+"%",o&&o.exp?`${o.pres} of ${o.exp-o.exc} duty days${o.late?` · ${o.late} late`:""}`:c.pk==="rot"?"On rotation: no duty days at RIC":"No duty days yet"))}
  else T.push(tile("Fingerprint attendance","Attendance this month","…","Loading punches"))}
 return`<div class="pgt-glance" aria-label="At a glance">${T.join("")}</div>`}
/* a long Timeline on the left and a long column on the right: move panels across so the two columns end near each other */
function pgtBalance(main){const cols=main.querySelector(":scope>.cols.side");if(!cols||innerWidth<1000)return;const L=cols.children[0],R=cols.children[1];
 if(!L||!R||!L.classList.contains("panel")||R.classList.contains("panel"))return;
 const gap=parseFloat(getComputedStyle(R).rowGap)||16;const wrap=document.createElement("div");wrap.className="pgt-left";wrap.style.cssText=`display:grid;gap:${gap}px;align-content:start;min-width:0`;L.before(wrap);wrap.append(L);
 const cand=["#pgt-rots","#pgt-bio","#pgt-sfb","#pgt-locker"].map(s=>R.querySelector(":scope>"+s)).filter(Boolean);
 cand.forEach(el=>{const h=el.getBoundingClientRect().height,lh=wrap.getBoundingClientRect().height,rh=R.getBoundingClientRect().height;if(Math.abs((lh+h+gap)-(rh-h-gap))<Math.abs(lh-rh))wrap.append(el)})}
/* sections with nothing in them go to the end of the page, so the details come first */
function pgtEmptyLast(main){const cols=main.querySelector(":scope>.cols.side");if(!cols)return;
 const empty=[...main.querySelectorAll(":scope>.panel")].filter(el=>{const h=el.querySelector(":scope>h3, :scope>.head h3");if(!h)return false;const t=h.textContent.replace(/\s+/g," ").trim();
  return /^(Internal examinations|Conduct and disciplinary record) · 0$/.test(t)||/^Workshops · 0 attended$/.test(t)});
 let at=cols;empty.forEach(el=>{at.after(el);at=el});if(empty.length)main.classList.add("pgt-sorted")}
function pgtDecorate(){if(route.v!=="pgt")return;const main=document.getElementById("main");if(!main||main.querySelector(".pgt-glance"))return;const p=DB.pgts.find(x=>x.id===route.id);if(!p)return;
 const head=[...main.children].find(c=>c.matches&&c.matches(".panel")&&c.querySelector("h2"));
 try{const g=pgtGlance(p);if(head&&g)head.insertAdjacentHTML("beforeend",g)}catch(e){console.error(e)}
 try{pgtEmptyLast(main)}catch(e){console.error(e)}
 try{pgtBalance(main)}catch(e){console.error(e)}
 /* the section chips follow the new order */
 try{if(typeof secBar==="function")secBar()}catch(e){}}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{pgtDecorate()}catch(e){console.error(e)}return r}}
document.addEventListener("click",e=>{const t=e.target.closest(".pgt-glance [data-glsec]");if(!t)return;const s=t.dataset.glsec;
 const chip=[...document.querySelectorAll("#main .secbar [data-sec]")].find(b=>b.dataset.sec===s);if(chip){chip.click();return}
 const el=[...document.querySelectorAll("#main .panel")].find(x=>x.dataset.sec===s);if(el)el.scrollIntoView({behavior:"smooth",block:"start"})});

/* ---------- 3. charts at a glance on the dashboard ---------- */
UI.dchTbl=UI.dchTbl||{};
const DCH_WHERE=[["ric","At RIC","--c1","at RIC"],["rot","On rotation","--c2","on rotation"],["leave","On leave","--c3","on leave"],["other","Paused or other","--cg","paused or other"]];
const dchWhereOf=c=>c.leave?"leave":c.pk==="ric"?"ric":c.pk==="rot"?"rot":"other";
const dchN=n=>Number(n).toLocaleString("en-GB");
function dchCard(key,title,sub,chart,table){const t=!!UI.dchTbl[key];
 return`<div class="ocard dch" data-dch="${key}"><header class="dch-h"><div><h3>${title}</h3>${sub?`<p class="subt">${sub}</p>`:""}</div><button type="button" class="btn small" data-dch-tbl="${key}" aria-pressed="${t}">${t?"Chart":"Table"}</button></header>${t?`<div class="tblwrap">${table}</div>`:chart}</div>`}
/* where the active PGTs are, by specialty: one stacked bar per specialty, largest first */
function dchWhere(){const A=verified().filter(p=>(CUR.get(p.id)||{}).active);if(!A.length)return"";
 const by=new Map();A.forEach(p=>{const s=p.spec||"No specialty";if(!by.has(s))by.set(s,{ric:0,rot:0,leave:0,other:0,n:0});const o=by.get(s);o[dchWhereOf(CUR.get(p.id))]++;o.n++});
 const S=[...by.entries()].sort((a,b)=>b[1].n-a[1].n||a[0].localeCompare(b[0])),mx=Math.max(...S.map(x=>x[1].n));
 const tot={};DCH_WHERE.forEach(([k])=>tot[k]=S.reduce((a,x)=>a+x[1][k],0));
 const legend=`<div class="dch-leg">${DCH_WHERE.map(([k,l,c])=>`<span><i style="background:var(${c})"></i>${l} <b>${dchN(tot[k])}</b></span>`).join("")}</div>`;
 const rows=S.map(([s,o])=>{const parts=DCH_WHERE.filter(([k])=>o[k]);const desc=`${s}: ${o.n} PGTs; `+parts.map(([k,l,c,lw])=>`${lw} ${o[k]}`).join(", ");
  return`<a class="dch-row" href="#pgts" data-dspec="${esc(s)}" aria-label="${esc(desc)}"><span class="dch-n">${esc(s)}</span><span class="dch-bar" style="width:${o.n/mx*100}%">${parts.map(([k,l,c,lw])=>`<i style="flex:${o[k]};background:var(${c})" data-tip="${esc(o[k]+" "+lw+"\n"+s)}"></i>`).join("")}</span><span class="dch-v">${o.n}</span></a>`}).join("");
 const table=`<table><thead><tr><th>Specialty</th>${DCH_WHERE.map(x=>`<th class="num">${x[1]}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>${S.map(([s,o])=>`<tr><td>${esc(s)}</td>${DCH_WHERE.map(([k])=>`<td class="num">${o[k]}</td>`).join("")}<td class="num"><b>${o.n}</b></td></tr>`).join("")}</tbody></table>`;
 return dchCard("where","Where the active PGTs are",`${dchN(A.length)} active PGTs by specialty · tap a specialty to open its list`,legend+`<div class="dch-rows">${rows}</div>`,table)}
/* completions in the next 12 months: one column per month */
function dchComp(){const A=verified().filter(p=>(CUR.get(p.id)||{}).active);const M=[];for(let i=0;i<12;i++){const d=new Date(TODAY.getFullYear(),TODAY.getMonth()+i,1);M.push({k:iso(d).slice(0,7),d,L:[]})}
 A.forEach(p=>{const c=CUR.get(p.id);if(!c.comp)return;const m=M.find(x=>x.k===c.comp.slice(0,7));if(m&&c.comp>=iso(TODAY))m.L.push(p)});
 const total=M.reduce((a,m)=>a+m.L.length,0),mx=Math.max(1,...M.map(m=>m.L.length));
 const lab=m=>"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m.d.getMonth()],yr=(m,i)=>m.d.getMonth()===0||(i===0&&m.d.getMonth()<11)?String(m.d.getFullYear()):"";
 const cols=M.map((m,i)=>{const n=m.L.length,names=m.L.slice(0,8).map(p=>"Dr. "+p.name+" ("+p.spec+")").join("\n")+(n>8?`\nand ${n-8} more`:"");const mon=m.d.toLocaleDateString("en-GB",{month:"long",year:"numeric"});
  return`<div class="dch-col"><span class="dch-cv">${n||""}</span><span class="dch-cb" tabindex="0" style="height:${n/mx*100}%" data-tip="${esc(`${n} PGT${n===1?"":"s"} complete${n===1?"s":""}\n${mon}${n?"\n"+names:""}`)}" aria-label="${esc(mon+": "+n+" completing")}"></span><span class="dch-cl">${lab(m)}<small>${yr(m,i)}</small></span></div>`}).join("");
 const table=`<table><thead><tr><th>Month</th><th class="num">PGTs completing</th><th>Who</th></tr></thead><tbody>${M.map(m=>`<tr><td>${m.d.toLocaleDateString("en-GB",{month:"long",year:"numeric"})}</td><td class="num">${m.L.length}</td><td class="wrapcell">${m.L.map(p=>`<a href="#pgt-${p.id}">Dr. ${esc(p.name)}</a>`).join(", ")||"—"}</td></tr>`).join("")}</tbody></table>`;
 return dchCard("comp","Completing training",`${dchN(total)} PGT${total===1?"":"s"} in the next 12 months, by expected completion`,`<div class="dch-cols" role="img" aria-label="PGTs completing training in each of the next 12 months">${cols}</div>`,table)}
/* fingerprint attendance this month, by department: one meter per department */
const DCH_BIO={k:"",at:0,v:null};
function dchBio(){if(typeof bioMonthRows!=="function"||!DB.pgts.some(p=>p.bioNo!=null&&String(p.bioNo).trim()))return"";
 const m=iso(TODAY).slice(0,7),pm=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()-1,1)).slice(0,7),from=pm+"-01",to=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()+1,0));
 const mon=TODAY.toLocaleDateString("en-GB",{month:"long"});
 if(!bioHave(from,to))return BIO.err?"":dchCard("bio",`Fingerprint attendance, ${mon}`,"Loading punches…",`<p class="subt" style="margin:0">Loading punches…</p>`,"");
 const key=BIO.at+"|"+iso(TODAY)+"|"+DB.pgts.length;let D;
 if(DCH_BIO.k===key&&Date.now()-DCH_BIO.at<60000)D=DCH_BIO.v;
 else{const by=new Map();bioMonthRows(m).forEach(o=>{if(o.no==null||!String(o.no).trim())return;const s=o.p.spec||"No specialty";if(!by.has(s))by.set(s,{exp:0,exc:0,pres:0,late:0,abs:0,n:0});const a=by.get(s);a.exp+=o.exp;a.exc+=o.exc;a.pres+=o.pres;a.late+=o.late;a.abs+=o.abs;a.n++});
  D=[...by.entries()].map(([s,a])=>({s,...a,pc:a.exp-a.exc>0?Math.round(a.pres/(a.exp-a.exc)*100):null})).filter(x=>x.pc!=null).sort((a,b)=>b.pc-a.pc||a.s.localeCompare(b.s));DCH_BIO.k=key;DCH_BIO.at=Date.now();DCH_BIO.v=D}
 if(!D.length)return dchCard("bio",`Fingerprint attendance, ${mon}`,"No duty days with punches this month yet.",`<p class="subt" style="margin:0">Nothing to show yet.</p>`,"");
 const all=D.reduce((a,x)=>({d:a.d+x.exp-x.exc,p:a.p+x.pres}),{d:0,p:0}),allPc=all.d?Math.round(all.p/all.d*100):0;
 const rows=D.map(x=>`<a class="dch-row" href="#bio" data-dbio="${esc(x.s)}" aria-label="${esc(`${x.s}: ${x.pc}% present, ${x.pres} of ${x.exp-x.exc} duty days, ${x.late} late, ${x.abs} absent`)}"><span class="dch-n">${esc(x.s)}</span><span class="dch-meter" data-tip="${esc(`${x.pc}% present\n${x.s}\n${x.pres} of ${x.exp-x.exc} duty days · ${x.late} late · ${x.abs} absent · ${x.n} PGTs`)}"><i style="width:${x.pc}%"></i></span><span class="dch-v">${x.pc}%</span></a>`).join("");
 const table=`<table><thead><tr><th>Department</th><th class="num">Present</th><th class="num">Duty days</th><th class="num">Late</th><th class="num">Absent</th><th class="num">PGTs</th></tr></thead><tbody>${D.map(x=>`<tr><td>${esc(x.s)}</td><td class="num"><b>${x.pc}%</b></td><td class="num">${x.exp-x.exc}</td><td class="num">${x.late}</td><td class="num">${x.abs}</td><td class="num">${x.n}</td></tr>`).join("")}</tbody></table>`;
 return dchCard("bio",`Fingerprint attendance, ${mon}`,`${allPc}% present across all departments so far · days present out of duty days, excused days left out`,`<div class="dch-rows">${rows}</div>`,table)}
function dchartsBlock(){if(typeof canSee==="function"&&!canSee("pgts"))return"";const C=[];
 [dchWhere,dchComp,dchBio].forEach(f=>{try{const h=f();if(h)C.push(h)}catch(e){console.error(e)}});
 return C.length?`<div class="dcharts"><h3 class="sech2">Charts at a glance</h3><div class="dch-grid">${C.join("")}</div></div>`:""}
/* a block of its own on the dashboard, placed after "Needs attention" and arranged like the others */
DASH_BLOCKS.splice(Math.max(0,DASH_BLOCKS.findIndex(x=>x[0]==="attention")+1)||DASH_BLOCKS.length,0,["charts","Charts at a glance"]);
{const _d=dashBlocks;dashBlocks=function(main){const m=_d(main);if(!m.charts){const el=main.querySelector(":scope>.dcharts");if(el)m.charts=el}return m}}
{const _o=vOverview;vOverview=function(){const h=_o();let b="";try{b=dchartsBlock()}catch(e){console.error(e)}return h+b}}
/* punches loaded for the chart: draw the dashboard again (once, when they arrive) */
{const _l=bioLoad;bioLoad=async function(){const at=BIO.at;const r=await _l.apply(this,arguments);if(route.v==="overview"&&BIO.at!==at&&!BIO.busy)setTimeout(()=>{if(route.v==="overview")render()},0);return r}}
document.addEventListener("click",e=>{const t=e.target.closest("[data-dch-tbl]");if(t){const k=t.dataset.dchTbl;UI.dchTbl[k]=!UI.dchTbl[k];dchTip(null);return render()}
 const a=e.target.closest(".dcharts [data-dspec]");if(a){UI.spec=a.dataset.dspec==="No specialty"?"":a.dataset.dspec;UI.phase="active";return}
 const b=e.target.closest(".dcharts [data-dbio]");if(b){UI.bioSp=b.dataset.dbio==="No specialty"?"":b.dataset.dbio;UI.bioView="month";UI.bioM=iso(TODAY).slice(0,7)}});
/* one tooltip for every chart: the value first, then what it is */
function dchTip(el,x,y){let t=document.getElementById("dch-tip");if(!el){if(t)t.hidden=true;return}
 if(!t){t=document.createElement("div");t.id="dch-tip";t.setAttribute("role","tooltip");document.body.append(t)}
 const L=String(el.dataset.tip||"").split("\n");t.textContent="";const s=document.createElement("strong");s.textContent=L[0];t.append(s);L.slice(1).forEach(l=>{const d=document.createElement("div");d.textContent=l;t.append(d)});
 t.hidden=false;const r=t.getBoundingClientRect();let X=x+14,Y=y+14;if(X+r.width>innerWidth-8)X=Math.max(8,x-r.width-14);if(Y+r.height>innerHeight-8)Y=Math.max(8,y-r.height-14);t.style.left=X+"px";t.style.top=Y+"px"}
document.addEventListener("pointermove",e=>{const el=e.target.closest&&e.target.closest(".dcharts [data-tip], .dcharts .dch-row");if(!el)return dchTip(null);const m=el.matches("[data-tip]")?el:el.querySelector("[data-tip]");if(m)dchTip(m,e.clientX,e.clientY)});
document.addEventListener("focusin",e=>{const el=e.target.closest&&e.target.closest(".dcharts [data-tip], .dcharts .dch-row");if(!el)return dchTip(null);const m=el.matches("[data-tip]")?el:el.querySelector("[data-tip]");if(!m)return;const r=el.getBoundingClientRect();dchTip(m,r.left+r.width/2,r.bottom)});
document.addEventListener("scroll",()=>dchTip(null),{passive:true,capture:true});
