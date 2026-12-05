/* =====================================================================
   V78 · CONTACTS FOR THE PHONE
   Download WhatsApp numbers as one contacts file (.vcf) that the office
   phone imports in one step, so messages do not go to unknown numbers
   (WhatsApp blocks phones that message many unknown numbers).
   Groups: PGTs (specialty, where now), supervisors and faculty, the DME&T
   team, rotating trainees, observers and workshop participants (people from
   other hospitals too). Each number once, labelled "Name (PGT Cardiology)".
   "Only people not downloaded before": every download is kept in DB.vcf
   (numbers only) so the next file has only new people; past downloads can
   be downloaded again.
   Also: the online observership form has "Other" in the department list
   (a rep in build.py; the typed name is saved as the department).
   ===================================================================== */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("vcf"))ARR_COLLS.push("vcf");
const vcfList=()=>{if(!DB.vcf)DB.vcf=[];return DB.vcf};
const vcfDone=()=>{const s=new Set();vcfList().forEach(r=>(r.nums||[]).forEach(n=>s.add(n)));return s};
const VCF_GROUPS=[["pgt","PGTs"],["fac","Supervisors and faculty"],["team","DME&T team"],["rot","Rotating trainees"],["obs","Observers"],["ws","Workshop participants"]];
UI.vcf={g:{pgt:1,fac:1,team:1,rot:1,obs:1,ws:1},spec:"",where:"all",ws:"",cur:false,newOnly:true};
const vcfClean=n=>String(n||"").replace(/^Other:\s*/,"").replace(/^((dr|prof|mr|mrs|ms|miss)\.?\s+)+/i,"").replace(/\s+/g," ").trim();
const vcfShort=s=>{s=vcfClean(s);return s.length>32?s.slice(0,31).trim()+"…":s};
const vcfBtn=(pre,l)=>typeof isViewer==="function"&&isViewer()?"":`<button class="btn small" data-act="vcf-open" data-pre="${esc(pre)}">${l||"Contacts for phone"}</button>`;

/* everyone in the chosen groups, one entry per usable number (first group wins) */
function vcfPool(F){F=F||UI.vcf;const out=[],seen=new Map(),no=[];
 const add=(grp,mobile,name,label,note)=>{name=vcfClean(name);if(!name)return;const num=waNum(mobile);if(!num){no.push({grp,name});return}
  if(seen.has(num))return;const e={grp,num,name,label:label.replace(/\s+/g," ").trim(),note:note||""};seen.set(num,e);out.push(e)};
 const G=F.g||{};
 if(G.pgt)verified().filter(p=>{const c=CUR.get(p.id)||{};if(!c.active||(F.spec&&p.spec!==F.spec))return false;if(F.where==="all"||typeof bioWhereNow!=="function")return true;
   const w=bioWhereNow(p);return F.where==="ric"?w==="At RIC":F.where==="rot"?w.startsWith("On rotation"):F.where==="leave"?w==="On leave":F.where.startsWith("site:")?w===F.where.slice(5):true})
  .forEach(p=>add("pgt",p.mobile||p.mobile2,p.name,"PGT "+(p.spec||""),[p.code,p.program].filter(Boolean).join(" · ")));
 if(G.fac)(DB.faculty||[]).filter(f=>f.active!==false).forEach(f=>add("fac",f.mobile,f.name,(f.cpsp||f.uhs?"Supervisor ":"Faculty ")+(f.spec||""),[f.desig,f.spec].filter(Boolean).join(" · ")));
 if(G.team)(DB.staff||[]).forEach(s=>add("team",s.mobile,s.name,"DME&T",s.role||""));
 const vis=typeof visList==="function"?visList():[],now=v=>{if(!F.cur)return true;if(v.closed)return false;const s=v.start?rotState(v):"Applied";return s==="Current"||s==="Upcoming"||s==="Applied"};
 if(G.rot)vis.filter(v=>v.kind!=="obs"&&now(v)).forEach(v=>add("rot",v.mobile,v.name,"Rotation"+(v.inst?", "+vcfShort(v.inst):""),[v.unit,v.start&&v.end?fd(v.start)+" to "+fd(v.end):""].filter(Boolean).join(" · ")));
 if(G.obs)vis.filter(v=>v.kind==="obs"&&now(v)).forEach(v=>add("obs",v.mobile,v.name,"Observer",[v.unit,v.inst].filter(Boolean).join(" · ")));
 if(G.ws)(DB.workshops||[]).filter(w=>!F.ws||w.id===F.ws).forEach(w=>regsOf(w).filter(r=>r.status!=="Cancelled").forEach(r=>{const a=r.a||{};
  add("ws",a.mobile,a.name,"Workshop",[w.title,typeof regWhere==="function"?regWhere(r):""].filter(Boolean).join(" · "))}));
 return{list:out,no}}
const vcEsc=s=>String(s||"").replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/([,;])/g,"\\$1");
const vcfCard=e=>{const full=`${e.name} (${e.label})`;return["BEGIN:VCARD","VERSION:3.0",`N:;${vcEsc(full)};;;`,`FN:${vcEsc(full)}`,"ORG:RIC DME&T",`TEL;TYPE=CELL:+${e.num}`,e.note?`NOTE:${vcEsc(e.note)}`:"","END:VCARD"].filter(Boolean).join("\r\n")};
const vcfFile=L=>L.map(vcfCard).join("\r\n")+"\r\n";

function vcfBody(){const F=UI.vcf,P=vcfPool(F),done=vcfDone(),L=F.newOnly?P.list.filter(e=>!done.has(e.num)):P.list,old=P.list.length-L.length;
 const sites=typeof bioWhereNow==="function"?[...new Set(verified().map(bioWhereNow).filter(w=>w.startsWith("On rotation")))].sort():[];
 const W=(DB.workshops||[]).filter(w=>regsOf(w).length).sort((a,b)=>(b.date||"")>(a.date||"")?1:-1);const lab=Object.fromEntries(VCF_GROUPS);
 const past=vcfList().slice().sort((a,b)=>(b.at||"")>(a.at||"")?1:-1).slice(0,8);
 return`<fieldset class="pfsec" style="min-width:0"><legend>Who to include</legend><div class="grid2">${VCF_GROUPS.map(([k,l])=>`<label class="check2"><input type="checkbox" data-vcf="g:${k}" ${F.g[k]?"checked":""}> ${l}</label>`).join("")}</div>
  ${F.g.pgt?`<div class="grid2"><label class="f">PGTs: specialty<select data-vcf="spec">${opt([["","All specialties"],...specNames(1).map(s=>[s,s])],F.spec)}</select></label>
   <label class="f">PGTs: where now<select data-vcf="where">${opt([["all","Everyone"],["ric","At RIC"],["rot","On rotation (any hospital)"],...sites.map(s=>["site:"+s,s]),["leave","On leave"]],F.where)}</select></label></div>`:""}
  ${F.g.ws?`<label class="f">Workshop<select data-vcf="ws">${opt([["","All workshops"],...W.map(w=>[w.id,w.title+(w.date?" · "+fd(w.date):"")])],F.ws)}</select></label>`:""}
  ${F.g.rot||F.g.obs?`<label class="check2"><input type="checkbox" data-vcf="cur" ${F.cur?"checked":""}> Rotating trainees and observers: only current, upcoming and new applicants</label>`:""}
  <label class="check2"><input type="checkbox" data-vcf="newOnly" ${F.newOnly?"checked":""}> Only people not downloaded before</label></fieldset>
 <div class="flag ${L.length?"info":"ok"}" id="vcf-sum">${L.length?`<b>${L.length}</b> contact${L.length===1?"":"s"} in the file`:"Nobody new to download"}${old&&F.newOnly?` · ${old} downloaded before, left out`:""}${P.no.length?` · ${P.no.length} without a usable mobile number`:""}</div>
 <div class="actions" style="justify-content:flex-start"><button type="button" class="btn primary" data-act="vcf-dl" ${L.length?"":"disabled"}>Download ${L.length||""} contact${L.length===1?"":"s"}</button></div>
 <p class="subt" style="margin:0">Send the file to the office phone (WhatsApp it to yourself, email or cable), then open it. <b>Android:</b> tap the file → Contacts → Import. <b>iPhone:</b> tap the file → Add all contacts. Delete the file after importing: it has personal numbers.</p>
 ${L.length?`<div class="tblwrap" style="max-height:300px;overflow:auto"><table id="vcf-tbl"><thead><tr><th>Saved as</th><th>Number</th><th>Group</th></tr></thead><tbody>${L.map(e=>`<tr><td>${esc(e.name)} <span class="subt">(${esc(e.label)})</span></td><td class="code">+${e.num}</td><td>${esc(lab[e.grp])}</td></tr>`).join("")}</tbody></table></div>`:""}
 ${past.length?`<details><summary>Past downloads (${vcfList().length})</summary><div class="tblwrap"><table><tbody>${past.map(r=>`<tr><td>${esc(r.at?fd(dDay(r.at)):"")}<div class="subt">${esc(r.by||"")}</div></td><td>${r.n||(r.nums||[]).length} contacts<div class="subt">${esc(r.what||"")}</div></td><td><button type="button" class="btn link" data-act="vcf-again" data-id="${esc(r.id)}">Download again</button></td></tr>`).join("")}</tbody></table></div></details>`:""}`}
function vcfWhat(){const F=UI.vcf,lab=Object.fromEntries(VCF_GROUPS),W=F.ws&&(DB.workshops||[]).find(w=>w.id===F.ws);
 return VCF_GROUPS.filter(([k])=>F.g[k]).map(([k])=>k==="pgt"&&(F.spec||F.where!=="all")?`PGTs (${[F.spec,F.where==="all"?"":F.where==="ric"?"at RIC":F.where==="rot"?"on rotation":F.where==="leave"?"on leave":F.where.slice(5)].filter(Boolean).join(", ")})`:k==="ws"&&W?"Workshop: "+W.title:lab[k]).join(", ")}
function sheetContacts(pre){const F=UI.vcf;if(pre&&pre!=="all"){const[k,id]=String(pre).split(":");F.g=Object.fromEntries(VCF_GROUPS.map(([g])=>[g,g===k?1:0]));F.ws=k==="ws"?id||"":"";F.spec="";F.where="all"}
 else if(pre==="all"){F.g=Object.fromEntries(VCF_GROUPS.map(([g])=>[g,1]));F.ws=""}
 F.newOnly=true;openSheet("Contacts for phone",`<div id="vcf-body" style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0">${vcfBody()}</div>`,()=>true,"Done")}
const vcfRedraw=()=>{const b=document.getElementById("vcf-body");if(b)b.innerHTML=vcfBody()};
async function vcfSave(L,what,rec){if(!DL){toast("Downloads are not available in this view");return false}
 try{await DL.save({filename:`RIC DMET contacts ${iso(TODAY)}${L.length?" ("+L.length+")":""}.vcf`,data:new Blob([vcfFile(L)],{type:"text/vcard"})})}catch(x){if(x?.code!=="declined")toast("Could not save the file");return false}
 if(!rec){vcfList().push({id:"vcf"+Date.now().toString(36),at:new Date().toISOString(),by:ME,n:L.length,what,nums:L.map(e=>e.num)});log(`Contacts for phone downloaded: ${L.length} (${what})`);persist()}
 toast(`${L.length} contact${L.length===1?"":"s"} saved`);return true}
document.addEventListener("change",e=>{const t=e.target;if(!t.dataset||t.dataset.vcf==null||!DB)return;const k=t.dataset.vcf,F=UI.vcf;
 if(k.startsWith("g:"))F.g={...F.g,[k.slice(2)]:t.checked?1:0};else F[k]=t.type==="checkbox"?t.checked:t.value;vcfRedraw()});
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act="vcf-open"],[data-act="vcf-dl"],[data-act="vcf-again"]');if(!b||!DB)return;const a=b.dataset.act;
 if(a==="vcf-open"){e.preventDefault();e.stopImmediatePropagation();return sheetContacts(b.dataset.pre)}
 e.preventDefault();e.stopImmediatePropagation();
 if(a==="vcf-dl"){const F=UI.vcf,done=vcfDone(),L=vcfPool(F).list.filter(x=>!F.newOnly||!done.has(x.num));if(!L.length)return;b.disabled=true;await vcfSave(L,vcfWhat());vcfRedraw();return}
 if(a==="vcf-again"){const r=vcfList().find(x=>x.id===b.dataset.id);if(!r)return;const want=new Set(r.nums||[]),all=vcfPool({g:Object.fromEntries(VCF_GROUPS.map(([g])=>[g,1])),spec:"",where:"all",ws:"",cur:false}).list;
  const L=all.filter(x=>want.has(x.num));if(!L.length){toast("None of these numbers is in the records now");return}await vcfSave(L,r.what,r);return}},true);

/* observership form: "Other" department, typed in */
document.addEventListener("change",e=>{const t=e.target;if(t.name!=="unit"||t.tagName!=="SELECT"||!t.closest("#obsform"))return;const o=t.form.querySelector('[name="unitOther"]');if(!o)return;
 const on=t.value==="__other";o.style.display=on?"":"none";if(on)o.focus()});
