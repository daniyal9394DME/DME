
/* =====================================================================
   P71 · INDUCTION DATA (the tables asked for before each PGT intake)
   A) Specialty wise details and B) Details of supervisors and attached
   PGRs, in the exact layout the office submits, filled from:
     - Settings → Specialties (programmes, durations, level, title, beds),
     - the PGT register (active, verified PGTs; programme; supervisor;
       expected completion),
     - the faculty directory (approved supervisors: CPSP or UHS; designation),
     - Accreditation (CPSP, UHS and PMDC status and dates).
   Any cell can be corrected by hand; corrections are kept per level and
   intake in DB.induct (its own collection, no SQL needed). Beds are kept
   on the specialty, for the next time.
   Download: an Excel file written here directly (borders, bold, merged
   cells, landscape A4, one page wide), and Print.
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("induct"))ARR_COLLS.push("induct");
const IND_HOSP="Rawalpindi Institute of Cardiology, Rawalpindi";
const IND_ROMAN={"Level 1":"I","Level 2":"II","Level 3":"III","Level 4":"IV","Level 5":"V"};
const IND_DASH="–";
const IND_DES=[[/^prof/i,0],[/assoc/i,1],[/assist|asst/i,2],[/senior\s*reg|^sr\b|registrar/i,3]];
const indList=()=>{if(!DB.induct)DB.induct=[];return DB.induct};
const indDes=f=>{const d=String(f&&f.desig||"");for(const[r,i]of IND_DES)if(r.test(d))return i;return 3};
function indNextIntake(){const m=TODAY.getMonth(),y=TODAY.getFullYear();return m<6?`JUL ${y}`:`JAN ${y+1}`}
function indCutDefault(intake){const m=String(intake||"").match(/(jan|jul)\w*\s+(\d{4})/i);if(!m)return iso(TODAY).slice(0,7);return`${m[2]}-${/jan/i.test(m[1])?"01":"07"}`}
const indCutLabel=c=>{if(!/^\d{4}-\d{2}$/.test(c||""))return"";return new Date(+c.slice(0,4),+c.slice(5)-1,1).toLocaleDateString("en-GB",{month:"long",year:"numeric"})};
const indCutEnd=c=>{const d=new Date(+c.slice(0,4),+c.slice(5),0);return iso(d)};
const indLevels=()=>[...new Set(DB.specs.filter(s=>s.active&&s.teaching&&s.level).map(s=>s.level))].sort();
function indT2(level){const r=IND_ROMAN[level];return r?`DATA REGARDING (LEVEL-${r}) ( Erstwhile LEVEL ${r})`:"DATA REGARDING POSTGRADUATE TRAINING PROGRAMMES"}
const indT3=intake=>`INDUCATION FOR POSTGRADUATE TRAINING, ${String(intake||"").toUpperCase()} INTAKE`;
const IND_SIG="Director Medical Education\nRawalpindi Institute of Cardiology\nRawalpindi";
/* the record for the chosen level and intake (made when something is first saved) */
function indRec(){const lv=UI.indLevel||(indLevels().includes("Level 4")?"Level 4":indLevels()[0]||"all"),it=(UI.indIntake||indNextIntake()).toUpperCase().trim();UI.indLevel=lv;UI.indIntake=it;
 const id=lv+"|"+it;return indList().find(r=>r.id===id)||{id,level:lv,intake:it,ov:{},fresh:true}}
function indSave(R,what){if(R.fresh){delete R.fresh;indList().push(R)}R.upd={at:new Date().toISOString(),by:ME};if(what)log(`Induction data (${R.level==="all"?"all specialties":R.level}, ${R.intake} intake): ${what}`,"induct");persist()}
function indSpecs(R){const all=DB.specs.filter(s=>s.active&&s.teaching);if(R.specs&&R.specs.length)return all.filter(s=>R.specs.includes(s.name));return all.filter(s=>R.level==="all"||s.level===R.level)}
/* the programmes listed for a specialty: its durations, plus any added on the Accreditation page */
function indProgs(s,A){const ks=AC_PROGS.filter(k=>s.dur&&s.dur[k]);(DB.accr||[]).filter(a=>a.spec===s.name&&!ks.includes(a.prog)).forEach(a=>ks.push(a.prog));
 /* and any programme its current PGTs are on */
 (A||[]).forEach(p=>{if(AC_PROGS.includes(p.program)&&!ks.includes(p.program))ks.push(p.program)});return ks.sort((a,b)=>AC_PROGS.indexOf(a)-AC_PROGS.indexOf(b))}
const indProgName=s=>String(s.title||"").replace(/^\s*((FCPS|MS|MD)\s*(\/\s*)?)+/i,"").trim()||s.name;
const indDmy=d=>d?`${d.slice(8,10)}-${d.slice(5,7)}-${d.slice(0,4)}`:"";
function indSt(x,dated){if(!x||!x.st||x.st==="Not applied")return IND_DASH;if(x.st==="Not needed")return IND_DASH;
 return x.st+(dated&&x.on&&(x.st==="Approved"||x.st==="Inspection done")?`\n(${indDmy(x.on)})`:"")}
const indN=n=>n?String(n):IND_DASH;
/* everything the two tables need, worked out from the records */
function indData(R){const cut=R.cut||indCutDefault(R.intake),cutEnd=indCutEnd(cut);
 return indSpecs(R).map(s=>{const A=verified().filter(p=>p.spec===s.name&&CUR.get(p.id).active),progs=indProgs(s,A),uhs=progs.find(k=>/^UHS/.test(k));
  const durs=[...new Set(progs.map(k=>s.dur&&s.dur[k]).filter(Boolean))];
  const dur=durs.length<=1?(durs[0]?`${durs[0]} Year`:""):progs.filter(k=>s.dur&&s.dur[k]).map(k=>`${acProgL(k)} ${s.dur[k]} Year`).join("\n");
  const withT=progs.filter(k=>A.some(p=>p.program===k)).length,rec=progs.filter(k=>{const a=acFind(s.name,k);return a&&a.body&&a.body.st==="Approved"}).length;
  const univ=["CPSP",...(uhs&&(A.some(p=>/^UHS/.test(p.program))||(acFind(s.name,uhs)||{}).body?.st==="Approved")?["UHS"]:[])].join("\n");
  const F=DB.faculty.filter(f=>f.active!==false&&(f.cpsp||f.uhs)&&f.spec===s.name);
  A.forEach(p=>{const f=CUR.get(p.id).sup;if(f&&!F.includes(f))F.push(f)});
  F.sort((a,b)=>indDes(a)-indDes(b)||String(a.name).localeCompare(String(b.name)));
  const sups=F.map(f=>{const mine=A.filter(p=>CUR.get(p.id).sup===f),done=mine.filter(p=>{const c=CUR.get(p.id).comp;return c&&c<=cutEnd});
   return{f,d:indDes(f),name:"Dr. "+String(f.name||"").replace(/^(prof\.?\s*)?(dr\.?\s*)?/i,"").trim(),cp:mine.filter(p=>p.program==="FCPS").length,md:mine.filter(p=>p.program!=="FCPS").length,
    dcp:done.filter(p=>p.program==="FCPS").length,dmd:done.filter(p=>p.program!=="FCPS").length}});
  const nd=[0,1,2,3].map(i=>sups.filter(x=>x.d===i).length);
  return{s,progs,A,sups,nd,
   title:progs.map((k,i)=>`${i+1}. ${acProgL(k)} ${indProgName(s)}`).join("\n")||s.name,dur,
   nprog:indN(withT||rec),univ,beds:s.beds!=null&&s.beds!==""?String(s.beds):"",
   pmdcF:indSt((acFind(s.name,"FCPS")||{}).pmdc,true),pmdcM:uhs?indSt((acFind(s.name,uhs)||{}).pmdc,true):IND_DASH,
   cpsp:indSt((acFind(s.name,"FCPS")||{}).body,true),uni:uhs?indSt((acFind(s.name,uhs)||{}).body,false):IND_DASH}})}

/* ---------- the two tables as a grid of cells (used for the page, Excel and print) ---------- */
/* cell: {v, rs, cs, st:"num"|"head"|"cell", k:key for a correction} ; covered cells are null */
function indGrid(R,which){const D=indData(R),rows=[],put=(r,c,cell)=>{while(rows.length<=r)rows.push(new Array(16).fill(undefined));rows[r][c]=cell;for(let i=0;i<(cell.rs||1);i++)for(let j=0;j<(cell.cs||1);j++)if(i||j){while(rows.length<=r+i)rows.push(new Array(16).fill(undefined));rows[r+i][c+j]=null}};
 const H=(r,c,v,rs,cs)=>put(r,c,{v,rs:rs||1,cs:cs||1,st:"head"}),N=(c,v,cs)=>put(0,c,{v,rs:1,cs:cs||1,st:"num"});
 [1,2,3,4,5,6,7].forEach((n,i)=>N(i,String(n)));N(7,"8",5);N(12,"9",2);N(14,"10");N(15,"11");
 ["Sr No","Program /Speciality Title","Program Duration","No. of Programs","Hospital Name","Medical University/ Medical College","No. of Beds"].forEach((t,i)=>H(1,i,t,2));
 const ov=(k,v)=>R.ov&&R.ov[k]!=null?R.ov[k]:v,C=(r,c,k,v,rs)=>put(r,c,{v:ov(k,v),rs:rs||1,cs:1,st:"cell",k,auto:v,hand:R.ov&&R.ov[k]!=null});
 if(which==="A"){H(1,7,"No of Approved Supervisors",1,5);H(1,12,"Approved/  Applied by PMDC",1,2);H(1,14,"Approved CPSP",2);H(1,15,"Approved University",2);
  ["Professor","Associate Prof.","Asst. Prof.","SR","Total","FCPS","MD/MS"].forEach((t,i)=>H(2,7+i,t));
  D.forEach((d,i)=>{const r=3+i,K=c=>`A|${d.s.name}|${c}`,tot=d.sups.length;
   [String(i+1),d.title,d.dur,d.nprog,IND_HOSP,d.univ,d.beds,indN(d.nd[0]),indN(d.nd[1]),indN(d.nd[2]),indN(d.nd[3]),indN(tot),d.pmdcF,d.pmdcM,d.cpsp,d.uni].forEach((v,c)=>C(r,c,c===6?"beds|"+d.s.name:K(c),v))})}
 else{H(1,7,"No of Approved Supervisors with Names",1,5);H(1,12,"Numbers of PGRs Attached",1,2);H(1,14,`Numbers of trainees whoes training Completing by or before ${indCutLabel(R.cut||indCutDefault(R.intake))}`,1,2);
  ["Prof.","Associate Prof.","Asst.   Prof.","SR","Total","CPSP","MD/MS","CPSP","MD/MS"].forEach((t,i)=>H(2,7+i,t));
  let r=3;D.forEach((d,i)=>{const n=Math.max(1,d.sups.length),K=c=>`B|${d.s.name}|${c}`;
   [String(i+1),d.title,d.dur,d.nprog,IND_HOSP,d.univ,d.beds].forEach((v,c)=>C(r,c,c===6?"beds|"+d.s.name:K(c),v,n));C(r,11,K(11),indN(d.sups.length),n);
   for(let j=0;j<n;j++){const x=d.sups[j],KK=c=>`B|${d.s.name}|${x?x.f.id:"none"}|${c}`;
    [0,1,2,3].forEach(q=>C(r+j,7+q,KK(7+q),x&&x.d===q?x.name:IND_DASH));
    [x?indN(x.cp):IND_DASH,x?indN(x.md):IND_DASH,x?indN(x.dcp):IND_DASH,x?indN(x.dmd):IND_DASH].forEach((v,q)=>C(r+j,12+q,KK(12+q),v))}
   r+=n})}
 return rows}
/* the value a correction is kept for: beds go on the specialty */
function indCellSet(R,k,v,auto){if(k.startsWith("beds|")){const s=specOf(k.slice(5));if(!s)return;const n=v.trim();s.beds=n===""?"":(/^\d+$/.test(n)?+n:n);indSave(R,`beds for ${s.name}: ${n||"cleared"}`);return}
 R.ov=R.ov||{};if(v.trim()===""||v===auto){if(R.ov[k]==null)return;delete R.ov[k];indSave(R,"a correction removed");return}
 if(R.ov[k]===v)return;R.ov[k]=v;indSave(R,"a cell corrected")}

/* ---------- the page ---------- */
const indTitles=(R,which)=>[`RAWALPINDI INSTITUTE OF CARDIOLOGY`,R.t2||indT2(R.level),R.t3||indT3(R.intake),which==="A"?"A) Specialty Wise Details:":"B) Details of Supervisors and attached PGRs:"];
function indTableHtml(R,which,can){const G=indGrid(R,which);
 const W=IND_W[which],tw=W.reduce((a,b)=>a+b,0);
 return`<table class="ind-tbl ind-${which}"><colgroup>${W.map(w=>`<col style="width:${(w/tw*100).toFixed(2)}%">`).join("")}</colgroup>${G.map(row=>`<tr>${row.map(c=>c?`<${c.st==="cell"?"td":"th"}${c.rs>1?` rowspan="${c.rs}"`:""}${c.cs>1?` colspan="${c.cs}"`:""} class="ind-${c.st}${c.hand?" ind-ov":""}"${c.k&&can?` contenteditable="plaintext-only" data-indk="${esc(c.k)}" data-auto="${esc(c.auto)}"${c.hand?` title="Changed by hand. Clear it to go back to: ${esc(c.auto)}"`:""}`:""}>${esc(c.v).replace(/\n/g,"<br>")}</${c.st==="cell"?"td":"th"}>`:"").join("")}</tr>`).join("")}</table>`}
function indSheetHtml(R,which,can){const T=indTitles(R,which),sig=(R.sig||IND_SIG).split("\n");
 return`<section class="ind-paper" id="ind-${which}"><div class="ind-page"><div class="ind-t">${T.slice(0,3).map(t=>`<div>${esc(t)}</div>`).join("")}<div class="ind-t4">${esc(T[3])}</div></div>
  <div class="ind-scroll">${indTableHtml(R,which,can)}</div>
  <div class="ind-sig">${sig.map((l,i)=>`<div${i?"":' class="b"'}>${esc(l)}</div>`).join("")}</div></div></section>`}
function vInduct(){const mo=document.querySelector("main .ind-more");if(mo)UI.indMore=mo.open;const R=indRec(),can=!isViewer(),lv=indLevels(),S=DB.specs.filter(s=>s.active&&s.teaching),on=indSpecs(R).map(s=>s.name),nOv=Object.keys(R.ov||{}).length;
 const noBeds=indSpecs(R).filter(s=>s.beds==null||s.beds==="").map(s=>s.name);
 return`<div class="head"><div><h2>Induction data</h2><p>The specialty-wise and supervisor tables asked for before each PGT intake, filled from the PGT register, supervisors and Accreditation. Check them, ${can?"tap any cell to correct it, ":""}then download.</p></div>
 <div class="actions"><button class="btn primary" data-act="ind-xl">Download Excel</button><button class="btn" data-act="ind-print">Print</button></div></div>
 <div class="panel ind-set">
  <div class="formgrid3">
   <label class="f">Level<select id="ind-level">${opt([...lv.map(l=>[l,l]),["all","All specialties"]],R.level)}</select></label>
   <label class="f">Intake<input id="ind-intake" value="${esc(R.intake)}" placeholder="JAN 2027"></label>
   <label class="f">Trainees completing by or before<input id="ind-cut" type="month" value="${esc(R.cut||indCutDefault(R.intake))}" ${can?"":"disabled"}></label>
  </div>
  <details class="ind-more" ${UI.indMore?"open":""}><summary>Headings, signature and specialties</summary>
   <div style="display:grid;gap:10px;margin-top:10px">
    <label class="f">Heading, line 2<input id="ind-t2" value="${esc(R.t2||indT2(R.level))}" ${can?"":"disabled"}></label>
    <label class="f">Heading, line 3<input id="ind-t3" value="${esc(R.t3||indT3(R.intake))}" ${can?"":"disabled"}></label>
    <label class="f">Signature <span class="h">one line each</span><textarea id="ind-sig" rows="3" ${can?"":"disabled"}>${esc(R.sig||IND_SIG)}</textarea></label>
    <div class="f"><span style="font-weight:600">Specialties in these tables</span><div class="ind-specs">${S.map(s=>`<label class="check2"><input type="checkbox" data-indspec="${esc(s.name)}" ${on.includes(s.name)?"checked":""} ${can?"":"disabled"}> ${esc(s.name)}${s.level?` <span class="subt">${esc(s.level)}</span>`:""}</label>`).join("")}</div></div>
   </div></details>
  ${noBeds.length?`<div class="flag info">Number of beds not saved yet for ${esc(noBeds.join(", "))}. ${can?"Tap the beds cell in the table to enter it; it is kept for next time.":""}</div>`:""}
  ${nOv?`<div class="flag" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span>${nOv} cell${nOv>1?"s":""} changed by hand (shaded). They stay for this intake.</span>${can?`<button class="btn small" data-act="ind-reset">Go back to the register's values</button>`:""}</div>`:""}
 </div>
 ${indSheetHtml(R,"A",can)}${indSheetHtml(R,"B",can)}`}

/* settings and corrections */
document.addEventListener("toggle",e=>{if(e.target.classList&&e.target.classList.contains("ind-more"))UI.indMore=e.target.open},true);
document.addEventListener("change",e=>{const t=e.target;if(!t.closest||!t.closest("main .ind-set")||!DB)return;
 if(t.id==="ind-level"){UI.indLevel=t.value;render();return}
 if(t.id==="ind-intake"){UI.indIntake=t.value.trim().toUpperCase()||indNextIntake();render();return}
 if(isViewer())return;const R=indRec();
 if(t.id==="ind-cut"){R.cut=t.value||"";indSave(R,`completing by ${indCutLabel(R.cut)}`);render();return}
 if(t.id==="ind-t2"||t.id==="ind-t3"){const k=t.id.slice(4),def=k==="t2"?indT2(R.level):indT3(R.intake);if(t.value.trim()&&t.value.trim()!==def)R[k]=t.value.trim();else delete R[k];indSave(R,"heading changed");render();return}
 if(t.id==="ind-sig"){const v=t.value.trim();if(v&&v!==IND_SIG)R.sig=v;else delete R.sig;indSave(R,"signature changed");render();return}
 if(t.dataset.indspec!=null){R.specs=[...document.querySelectorAll("main [data-indspec]")].filter(c=>c.checked).map(c=>c.dataset.indspec);indSave(R,"specialties chosen");render()}});
document.addEventListener("focusout",e=>{const c=e.target.closest&&e.target.closest("main [data-indk]");if(!c||!DB||isViewer())return;const R=indRec(),v=c.innerText.replace(/ /g," ").replace(/\n{2,}/g,"\n").trim();
 indCellSet(R,c.dataset.indk,v,c.dataset.auto);setTimeout(()=>{if(!document.querySelector("main [data-indk]:focus"))render()},0)});
/* a tap goes to the tapped cell, even an empty one (browsers otherwise put the cursor in the nearest cell with text) */
document.addEventListener("mousedown",e=>{const c=e.target.closest&&e.target.closest("main [data-indk]");if(!c||document.activeElement===c)return;e.preventDefault();c.focus();
 try{const r=document.createRange();r.selectNodeContents(c);r.collapse(false);const sel=getSelection();sel.removeAllRanges();sel.addRange(r)}catch(err){}});
document.addEventListener("focusin",e=>{const c=e.target.closest&&e.target.closest("main [data-indk]");if(c)c.dataset.was=c.innerText});
/* Enter saves, Shift+Enter starts a new line in the cell, Esc puts back what was there */
document.addEventListener("keydown",e=>{const c=e.target.closest&&e.target.closest("main [data-indk]");if(!c)return;if(e.key==="Escape"){c.innerText=c.dataset.was||"";c.blur()}if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();c.blur()}});
document.addEventListener("click",e=>{const b=e.target.closest('[data-act^="ind-"]');if(!b||!DB)return;const a=b.dataset.act;
 if(a==="ind-xl")return indXlsx(indRec(),b);
 if(a==="ind-print")return indPrint();
 if(a==="ind-reset"&&!isViewer()){if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again to undo every correction";return}const R=indRec();R.ov={};indSave(R,"corrections removed");toast("Back to the register's values");render()}});

/* ---------- print: the two tables only, landscape, one per page ---------- */
function indPrint(){const st=document.createElement("style");st.id="ind-print-css";st.textContent=`@page{size:A4 landscape;margin:10mm}
 @media print{body *{visibility:hidden!important}#ind-A,#ind-A *,#ind-B,#ind-B *{visibility:visible!important}#ind-A,#ind-B{position:relative;break-after:page;page-break-after:always;box-shadow:none!important;border:0!important;margin:0!important}
 main .head,main .ind-set,.appbar,.sidenav{display:none!important}.ind-scroll{overflow:visible!important}#ind-A,#ind-B{display:block!important}}`;
 document.head.append(st);const done=()=>{st.remove();window.removeEventListener("afterprint",done)};window.addEventListener("afterprint",done);setTimeout(()=>{try{window.print()}catch(e){}setTimeout(done,1500)},50)}

/* ---------- Excel: written here directly, so borders, bold and merged cells come out as on paper ---------- */
let IND_CRC=null;
function indCrc(u){if(!IND_CRC){IND_CRC=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;IND_CRC[n]=c>>>0}}let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=IND_CRC[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
/* a zip of stored (uncompressed) files */
function indZip(files){const enc=new TextEncoder(),parts=[],cen=[];let off=0;const d=new Date(),dt=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1);
 files.forEach(([name,txt])=>{const nm=enc.encode(name),data=enc.encode(txt),crc=indCrc(data);
  const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);h.setUint16(10,tm,true);h.setUint16(12,dt,true);h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,nm.length,true);h.setUint16(28,0,true);
  const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint16(12,tm,true);c.setUint16(14,dt,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
  parts.push(new Uint8Array(h.buffer),nm,data);cen.push(new Uint8Array(c.buffer),nm);off+=30+nm.length+data.length});
 const cs=cen.reduce((n,a)=>n+a.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
 const all=[...parts,...cen,new Uint8Array(e.buffer)],out=new Uint8Array(all.reduce((n,a)=>n+a.length,0));let p=0;all.forEach(a=>{out.set(a,p);p+=a.length});return out}
const indX=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"");
const indCol=c=>{let s="";c++;while(c){const m=(c-1)%26;s=String.fromCharCode(65+m)+s;c=Math.floor((c-1)/26)}return s};
/* style numbers in styles.xml below */
const IND_XS={title:1,sub:2,head:3,cell:4,num:5,sigb:6,sig:7};
const IND_W={A:[5,27,9,9,21,12,7,10,12,9,6,7,14,14,14,12],B:[5,27,9,9,21,12,7,8,16,14,6,7,8,8,10,10]};
function indSheetXml(R,which){const G=indGrid(R,which),W=IND_W[which],T=indTitles(R,which),sig=(R.sig||IND_SIG).split("\n"),cells=[],merges=[],heights={};
 const add=(r,c,v,s)=>{(cells[r]=cells[r]||[])[c]={v,s}};
 T.forEach((t,i)=>{add(i,0,t,i===3?IND_XS.sub:IND_XS.title);for(let c=1;c<16;c++)add(i,c,"",i===3?IND_XS.sub:IND_XS.title);merges.push([i,0,i,15]);heights[i]=i===3?20:18});
 const top=5;
 G.forEach((row,r)=>row.forEach((cell,c)=>{if(cell===undefined)return;const st=cell===null?null:cell.st==="num"?IND_XS.num:cell.st==="head"?IND_XS.head:IND_XS.cell;
  if(cell)add(top+r,c,cell.v,st);else if(!(cells[top+r]&&cells[top+r][c]))add(top+r,c,"",IND_XS.cell);
  if(cell&&(cell.rs>1||cell.cs>1)){merges.push([top+r,c,top+r+cell.rs-1,c+cell.cs-1]);for(let i=0;i<cell.rs;i++)for(let j=0;j<cell.cs;j++)if(i||j)add(top+r+i,c+j,"",st)}}));
 /* row heights: Excel does not size rows with merged, wrapped cells, so work them out */
 const need=(v,w)=>String(v).split("\n").reduce((n,l)=>n+Math.max(1,Math.ceil(l.length/Math.max(1,w*1.15))),0);
 G.forEach((row,r)=>{let h=r===0?15:15;row.forEach((cell,c)=>{if(!cell||cell.rs>1)return;const w=W.slice(c,c+cell.cs).reduce((a,b)=>a+b,0);h=Math.max(h,need(cell.v,w)*13.2+6)});heights[top+r]=Math.round(h)});
 G.forEach((row,r)=>row.forEach((cell,c)=>{if(!cell||cell.rs<=1)return;const w=W.slice(c,c+cell.cs).reduce((a,b)=>a+b,0),want=need(cell.v,w)*13.2+6;let have=0;for(let i=0;i<cell.rs;i++)have+=heights[top+r+i];
  if(want>have){const extra=(want-have)/cell.rs;for(let i=0;i<cell.rs;i++)heights[top+r+i]=Math.round(heights[top+r+i]+extra)}}));
 const s0=top+G.length+3;sig.forEach((l,i)=>{add(s0+i,11,l,i?IND_XS.sig:IND_XS.sigb);for(let c=12;c<16;c++)add(s0+i,c,"",i?IND_XS.sig:IND_XS.sigb);merges.push([s0+i,11,s0+i,15]);heights[s0+i]=i?16:19});
 const rowsXml=cells.map((row,r)=>row?`<row r="${r+1}"${heights[r]?` ht="${heights[r]}" customHeight="1"`:""}>${row.map((x,c)=>{if(!x)return"";const ref=indCol(c)+(r+1);
  if(x.v===""||x.v==null)return`<c r="${ref}" s="${x.s}"/>`;if(/^\d+$/.test(String(x.v))&&String(x.v).length<10)return`<c r="${ref}" s="${x.s}"><v>${x.v}</v></c>`;
  return`<c r="${ref}" s="${x.s}" t="inlineStr"><is><t xml:space="preserve">${indX(x.v)}</t></is></c>`}).join("")}</row>`:"").join("");
 return`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${W.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w+0.7}" customWidth="1"/>`).join("")}</cols><sheetData>${rowsXml}</sheetData><mergeCells count="${merges.length}">${merges.map(([r1,c1,r2,c2])=>`<mergeCell ref="${indCol(c1)}${r1+1}:${indCol(c2)}${r2+1}"/>`).join("")}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.35" right="0.35" top="0.45" bottom="0.45" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`}
const IND_STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="6"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="12"/><name val="Calibri"/><family val="2"/></font><font><b/><u/><sz val="12"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><name val="Calibri"/><family val="2"/></font><font><sz val="10"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="13"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
function indXlsxBytes(R){const sheets=[["A Specialty wise","A"],["B Supervisors","B"]];
 return indZip([
  ["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
  ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ["xl/workbook.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${s[0]}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`],
  ["xl/_rels/workbook.xml.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
  ["xl/styles.xml",IND_STYLES],
  ...sheets.map((s,i)=>[`xl/worksheets/sheet${i+1}.xml`,indSheetXml(R,s[1])])])}
async function indXlsx(R,btn){const data=indXlsxBytes(R),name=`Induction data ${R.level==="all"?"all specialties":R.level} ${R.intake} intake.xlsx`.replace(/[\\/:*?"<>|]/g,"-");
 if(btn)btn.disabled=true;try{await (DL||BROWSER_DL).save({filename:name,data:new Blob([data],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})});toast("Excel file ready");log(`Induction data downloaded (${R.level==="all"?"all specialties":R.level}, ${R.intake} intake)`,"induct")}
 catch(e){if(e?.code!=="declined")toast("The file could not be saved in this view")}finally{if(btn&&btn.isConnected)btn.disabled=false}}

/* ---------- menu, health check, search ---------- */
{const i=NAVG.findIndex(n=>n[1]==="accr");if(i>=0&&!NAVG.some(n=>n[1]==="induct"))NAVG.splice(i+1,0,[NAVG[i][0],"induct","Induction data"])}
if(typeof NAV_ICON==="object"&&NAV_ICON)NAV_ICON.induct=NAV_ICON.status||NAV_ICON.accr||"";
if(typeof HC_LIST==="object"&&HC_LIST)HC_LIST.induct="vInduct";
if(typeof VIEW_ACTS!=="undefined")["ind-xl","ind-print"].forEach(k=>VIEW_ACTS.add(k));
/* a button on the Accreditation page too */
{const _v=vAccr;vAccr=function(){const h=_v();return canSee("induct")?h.replace('<div class="actions">','<div class="actions"><a class="btn" href="#induct">Induction data</a>'):h}}

if(!document.getElementById("ind-css"))document.head.insertAdjacentHTML("beforeend",`<style id="ind-css">
.ind-set{display:grid;gap:12px}
.ind-specs{display:flex;flex-wrap:wrap;gap:4px 16px}
.ind-more summary{cursor:pointer;font-weight:600;color:var(--brand)}
/* the tables look like the paper, white in both themes */
.ind-paper{min-width:0;max-width:100%;overflow:hidden;background:#fff;color:#111;border:1px solid var(--line);border-radius:10px;padding:18px 16px 22px;margin-top:14px;box-shadow:0 2px 10px rgba(0,0,0,.05)}
.ind-page{min-width:0}
.ind-t{text-align:center;font:700 15px/1.35 Calibri,"Segoe UI",Arial,sans-serif;margin-bottom:10px}
.ind-t4{text-decoration:underline}
.ind-scroll{overflow-x:auto}
.ind-tbl{border-collapse:collapse;table-layout:fixed;width:100%;min-width:1000px;font:12.5px/1.3 Calibri,"Segoe UI",Arial,sans-serif;color:#111;background:#fff}
.ind-tbl th,.ind-tbl td{border:1px solid #222;padding:4px 4px;white-space:pre-line!important;overflow-wrap:break-word;text-align:center;vertical-align:middle}
.ind-tbl th{font-weight:700}
.ind-tbl th.ind-num{font-size:11.5px;padding:2px}
.ind-tbl td[contenteditable]{cursor:text}
.ind-tbl td[contenteditable]:hover{background:#FFF8E6}
.ind-tbl td[contenteditable]:focus{outline:2px solid #B08D57;outline-offset:-2px;background:#FFFDF5}
.ind-tbl td.ind-ov{background:#FCEFD2}
.ind-sig{margin:26px 4% 0 auto;width:max-content;text-align:center;font:15px/1.35 Calibri,"Segoe UI",Arial,sans-serif}
.ind-sig .b{font-weight:700;font-size:17px}
</style>`);
