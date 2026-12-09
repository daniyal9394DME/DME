
/* =====================================================================
   P77 · FINGERPRINT ATTENDANCE: STAFF AND OTHERS, NEW PGTS, PROFILE %,
         ENROLMENT LIST WITH FILTERS
   - Staff and others (not PGTs) on the numbers kept free (e.g. 1–10):
     Settings → Biometric attendance → Staff and others (DB.settings.bio.
     people). The bridge puts them on the machine too (14_bio_people.sql);
     the attendance page shows them in their own table.
   - New PGTs get a machine number by the rules automatically (Admins'
     screens), once numbering is in use; Settings can switch this off.
     PGTs with a number who have never punched are listed as "not
     enrolled yet" (dme_bio_seen).
   - The PGT profile shows attendance % for this month and last month.
   - Not on duty: on rotation (pre- or post-IMM) shows where.
   - Enrolment list: filter by where the PGT is now (at RIC, on rotation
     at each hospital, on leave), specialty, programme, not enrolled yet;
     staff and others too; print or download (Excel).
   ===================================================================== */
const bioPeople=()=>((DB.settings&&DB.settings.bio&&DB.settings.bio.people)||[]).filter(x=>x&&!x.off);
const bioPeopleNos=()=>new Set(bioPeople().map(x=>String(x.no)));
const bioPersonName=x=>{const nm=String(x.name||"").replace(/[^ -~]/g,"").replace(/\s+/g," ").trim(),tag=String(x.tag||"").replace(/[^A-Za-z0-9]/g,"").toUpperCase().slice(0,6);return(tag?nm.slice(0,Math.max(1,23-tag.length))+" "+tag:nm.slice(0,24)).trim()};
const bioSiteName=s=>((DB.sites||[]).find(x=>x.short===s)||{name:s||""}).name;

/* ---------- where a PGT is, for "not on duty" and the enrolment list ---------- */
{const _w=bioWhy;bioWhy=function(p,D){const r=_w(p,D);if(r==="On rotation"){const x=typeof preRot==="function"&&preRot(p);return x&&x.site?`On rotation · ${bioSiteName(x.site)}`:r}
 if(r==="On rotation (post-IMM)"&&typeof trOf==="function"){const t=trOf(p.id).find(z=>z.out&&z.start<=D&&(!z.end||z.end>=D));return t?`On rotation (post-IMM) · ${trWhere(t)}`:r}return r}}
function bioWhereNow(p){const c=CUR.get(p.id)||cur(p);if(c.departed)return c.status||"Left";if(c.leave)return"On leave";if(c.pk==="pause")return"Training paused";
 if(c.pk==="rot")return`On rotation · ${c.postRot?trWhere(c.postRot):bioSiteName(c.rotSite)}`;return"At RIC"}

/* ---------- staff and others on the attendance page ---------- */
{const _d=bioDay;bioDay=function(D){const r=_d(D),cfg=bioCfg(),PN=bioPeopleNos();r.unl=r.unl.filter(x=>!PN.has(String(x.u)));
 const from=D+" "+cfg.day,to=bioAdd(D,1)+" "+cfg.day,today=iso(TODAY),late=bioMin(cfg.start)+(+cfg.grace||0),nowMin=new Date().getHours()*60+new Date().getMinutes();
 const off=bioHol().includes(D)?"Holiday":cfg.off.includes(P(D).getDay())?"Weekly off":"";
 r.people=bioPeople().map(x=>{const T=BIO.rows.filter(z=>String(z.u).trim()===String(x.no)&&z.t>=from&&z.t<to).map(z=>z.t).sort(),first=T[0]||"",last=T.length>1?T[T.length-1]:"";
  const hrs=first&&last?Math.round((Date.parse(last.replace(" ","T"))-Date.parse(first.replace(" ","T")))/36e5*10)/10:null;
  const st=off?(first?"Came (not on duty)":"Not on duty"):!first?(D===today&&nowMin<late?"Not in yet":"Absent"):bioMin(first.slice(11))>late?"Late":"Present";return{x,first,last,hrs,st,why:off}});
 return r}}
function bioPeopleTable(D){const L=bioDay(D).people;if(!L.length)return"";
 return`<div class="panel" style="display:grid;gap:8px" id="bio-people"><h3 style="margin:0">Staff and others · ${L.length}</h3><div class="tblwrap"><table><thead><tr><th>No.</th><th>Name</th><th>In</th><th>Out</th><th class="num">Hours</th><th>Status</th></tr></thead><tbody>
 ${L.map(r=>`<tr><td class="code">${esc(r.x.no)}</td><td>${esc(r.x.name)}${r.x.role?`<div class="subt">${esc(r.x.role)}</div>`:""}</td><td>${bioHM(r.first)||"—"}</td><td>${bioHM(r.last)||"—"}</td><td class="num">${r.hrs!=null?r.hrs:"—"}</td><td><span class="pill ${BIO_PILL[r.st]||"p-done"}">${esc(r.st)}</span>${r.why?`<div class="subt">${esc(r.why)}</div>`:""}</td></tr>`).join("")}</tbody></table></div></div>`}
{const _h=bioDayHtml;bioDayHtml=function(){const h=_h();if(!BIO.key||BIO.busy)return h;const t=bioPeopleTable(UI.bioD);if(!t)return h;
 const a='<div class="panel" style="display:grid;gap:8px"><h3 style="margin:0">Machine numbers not linked';return h.includes(a)?h.replace(a,t+a):h+t}}
{const _m=bioMonthHtml;bioMonthHtml=function(){const h=_m(),m=UI.bioM,from=m+"-01",last=iso(new Date(+m.slice(0,4),+m.slice(5),0));if(!bioPeople().length||BIO.key!==from+"|"+last)return h;
 const to=last<iso(TODAY)?last:iso(TODAY),S=new Map();for(let D=from;D<=to;D=bioAdd(D,1))bioDay(D).people.forEach(r=>{const k=String(r.x.no);if(!S.has(k))S.set(k,{x:r.x,exp:0,pres:0,late:0,abs:0});const o=S.get(k);if(r.why)return;o.exp++;if(r.st==="Present"||r.st==="Late")o.pres++;if(r.st==="Late")o.late++;if(r.st==="Absent")o.abs++});
 return h+`<div class="panel" style="display:grid;gap:8px"><h3 style="margin:0">Staff and others</h3><div class="tblwrap"><table><thead><tr><th>No.</th><th>Name</th><th class="num">Working days</th><th class="num">Present</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Attendance</th></tr></thead><tbody>
  ${[...S.values()].map(o=>`<tr><td class="code">${esc(o.x.no)}</td><td>${esc(o.x.name)}</td><td class="num">${o.exp}</td><td class="num">${o.pres}</td><td class="num">${o.late}</td><td class="num">${o.abs}</td><td class="num">${o.exp?Math.round(o.pres/o.exp*100)+"%":"—"}</td></tr>`).join("")}</tbody></table></div></div>`}}
{const _e=EXPORTS.bio;EXPORTS.bio=()=>{const r=_e();if(UI.bioView==="day"&&bioPeople().length)r.sheets.push(sheetFrom("Staff and others",bioDay(UI.bioD).people.map(z=>({"Machine no.":z.x.no,"Name":z.x.name,"Role":z.x.role||"","In":bioHM(z.first),"Out":bioHM(z.last),"Hours":z.hrs??"","Status":z.st}))));return r}}

/* ---------- Settings: staff and others ---------- */
function bioPeoplePanel(){const L=(DB.settings&&DB.settings.bio&&DB.settings.bio.people)||[],can=!isViewer(),res=bioNum().reserved;
 return`<div class="panel" id="set-biopeople" style="display:grid;gap:10px"><h3 style="margin:0">Staff and others on the machine</h3>
 <p class="subt" style="margin:0">People who are not PGTs (DME&amp;T staff and others), on the numbers kept free (${esc(res||"none set")}). The office computer puts them on the machine with their name and tag; their attendance shows on the PGT attendance page in its own table.</p>
 ${L.length?`<div class="tblwrap"><table><thead><tr><th>No.</th><th>Name</th><th>On the machine</th><th>Role</th>${can?"<th></th>":""}</tr></thead><tbody>${L.map(x=>`<tr${x.off?' style="opacity:.55"':""}><td class="code">${esc(x.no)}</td><td>${esc(x.name)}${x.off?' <span class="pill p-done">not on the machine</span>':""}</td><td class="code">${esc(bioPersonName(x))}</td><td>${esc(x.role||"")}</td>${can?`<td><button class="btn small" data-act="biop-edit" data-id="${esc(x.id)}">Edit</button></td>`:""}</tr>`).join("")}</tbody></table></div>`:`<p style="margin:0">Nobody added yet.</p>`}
 ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="biop-add">Add a person</button></div>`:""}</div>`}
function sheetBioPerson(x){const n=!x,res=bioReservedSet(bioNum().reserved),L=((DB.settings.bio||{}).people||[]);x=x||{id:uid("BP"),no:[...res].find(v=>!L.some(y=>String(y.no)===v))||"",name:"",tag:"DMET",role:""};
 openSheet(n?"Add a person to the machine":`Edit · ${x.name}`,`<div class="grid2"><label class="f">Machine number <span class="h">kept free: ${esc(bioNum().reserved||"none")}</span><input name="no" value="${esc(x.no)}" inputmode="numeric"></label><label class="f">Tag <span class="h">up to 6 letters</span><input name="tag" value="${esc(x.tag||"")}" maxlength="6"></label></div>
 <label class="f">Name<input name="name" value="${esc(x.name)}" placeholder="e.g. Imran Ahmed"></label><label class="f">Role <span class="h">optional</span><input name="role" value="${esc(x.role||"")}" placeholder="e.g. Data entry operator"></label>
 ${n?"":`<label class="check2"><input type="checkbox" name="off" ${x.off?"checked":""}> No longer on the machine (keeps the record, stops sending the name)</label><button type="button" class="btn small danger" data-act="biop-del" data-id="${esc(x.id)}" style="justify-self:start">Remove this person</button>`}`,()=>{
  const no=fv("no"),name=fv("name");if(!/^\d{1,9}$/.test(no))return fail("Enter the machine number.");if(name.length<2)return fail("Enter the name.");
  if(!res.has(no))return fail(`Number ${no} is not kept free. Use one of: ${bioNum().reserved||"(set them in Machine numbers)"}.`);
  if(L.some(y=>y.id!==x.id&&String(y.no)===no))return fail(`Number ${no} is already given to someone else here.`);const pg=DB.pgts.find(p=>String(p.bioNo||"")===no);if(pg)return fail(`Number ${no} belongs to Dr. ${pg.name}.`);
  const off=document.querySelector('#sheetform [name="off"]');const rec={...x,no,name,tag:fv("tag").replace(/[^A-Za-z0-9]/g,"").toUpperCase(),role:fv("role"),off:!!(off&&off.checked)};
  const c={...(DB.settings.bio||{})};c.people=n?[...L,rec]:L.map(y=>y.id===x.id?rec:y);DB.settings.bio=c;log(`Attendance: ${n?"added":"changed"} ${name} on machine number ${no}`,"bio");toast("Saved");return true})}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act^="biop-"]');if(!b||!DB||isViewer())return;const a=b.dataset.act,L=((DB.settings.bio||{}).people||[]);
 if(a==="biop-add")return sheetBioPerson();if(a==="biop-edit"){const x=L.find(y=>y.id===b.dataset.id);if(x)sheetBioPerson(x);return}
 if(a==="biop-del"){if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again to remove";return}const x=L.find(y=>y.id===b.dataset.id);const c={...(DB.settings.bio||{})};c.people=L.filter(y=>y.id!==b.dataset.id);DB.settings.bio=c;
  if(x)binList().unshift({id:uid("B"),kind:"biop",at:new Date().toISOString(),by:ME,why:"Removed from the machine list",label:`Machine number ${x.no} · ${x.name}`,rec:x});log(`Attendance: ${x?x.name:"a person"} removed from the machine list`,"bio");persist();closeSheet();toast("Removed");render()}});
{const _b=binRestore;binRestore=function(id){const b=binList().find(x=>x.id===id);if(!b||b.kind!=="biop")return _b(id);const c={...(DB.settings.bio||{})},L=c.people||[];
 if(L.some(y=>String(y.no)===String(b.rec.no))){toast("That number is used now");return}c.people=[...L,b.rec];DB.settings.bio=c;DB.bin=binList().filter(x=>x!==b);log(`Restored ${b.label}`);persist();toast("Restored");render()}}
/* numbers for staff are not given to PGTs, and PGT numbers are not given to staff */
{const _p=bioPlan;bioPlan=function(all,cur,only){const N=bioNum(),PN=bioPeopleNos();if(!PN.size)return _p(all,cur,only);const keep=N.reserved;
 const c={...(DB.settings.bio||{})};c.num={...N,reserved:[keep,...PN].filter(Boolean).join(",")};const old=DB.settings.bio;DB.settings.bio=c;try{return _p(all,cur,only)}finally{DB.settings.bio=old}}}

/* ---------- new PGTs: a number by the rules, automatically ---------- */
let BIO_AUTO_BUSY=false;
/* only PGTs registered after numbering started (a number removed by hand is not put back) */
function bioAutoNumbers(){if(BIO_AUTO_BUSY||!DB||!isAdmin()||document.body.classList.contains("public")||bioNum().auto===false)return;if(!DB.pgts.some(p=>p.bioNo))return;
 const N=bioNum();if(!N.since){const c={...(DB.settings.bio||{})};c.num={...N,since:new Date().toISOString()};DB.settings.bio=c;persist();return}
 const miss=bioPgts().filter(p=>!p.bioNo&&String(p.regAt||p.submitted||"")>N.since);if(!miss.length)return;BIO_AUTO_BUSY=true;
 try{const{map}=bioPlan(false,null,new Set(miss.map(p=>p.id))),got=[];miss.forEach(p=>{const v=map.get(p.id);if(v){p.bioNo=v;got.push(`Dr. ${p.name} → ${v}`)}});if(got.length){log(`Attendance: machine numbers given to new PGTs: ${got.join(", ")}`,"bio");persist()}}finally{BIO_AUTO_BUSY=false}}
{const _r=render;render=function(){try{bioAutoNumbers()}catch(e){}return _r.apply(this,arguments)}}
document.addEventListener("change",e=>{const t=e.target;if(!t.dataset||t.dataset.bionumAuto==null||!DB||isViewer())return;const c={...(DB.settings.bio||{})};c.num={...bioNum(),auto:t.checked};DB.settings.bio=c;log(`Attendance: new PGTs ${t.checked?"get":"do not get"} a machine number automatically`,"bio");persist();render()});
{const _n=bioNumPanel;bioNumPanel=function(){const h=_n(),can=!isViewer();return h.replace('<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="bio-nos">',`<label class="check2"><input type="checkbox" data-bionum-auto="1" ${bioNum().auto===false?"":"checked"} ${can?"":"disabled"}> New PGTs get a number by these rules automatically (those registered after numbering started)</label><div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="bio-nos">`)}}

/* ---------- who has punched at least once (enrolled) ---------- */
let BIO_SEEN={at:0,set:null,busy:false};
function bioSeen(){if(LIVE&&SYNC&&SYNC.sb){if(!BIO_SEEN.busy&&Date.now()-BIO_SEEN.at>120000){BIO_SEEN.busy=true;SYNC.sb.rpc("dme_bio_seen").then(({data})=>{BIO_SEEN.set=data&&Array.isArray(data.list)?new Set(data.list.map(x=>String(x.u))):BIO_SEEN.set;BIO_SEEN.at=Date.now()}).catch(()=>{BIO_SEEN.at=Date.now()}).finally(()=>{BIO_SEEN.busy=false;if(route.v==="bio")render()})}return BIO_SEEN.set}
 return new Set((DB.bioLocal||[]).map(r=>String(r.u)))}
const bioNotEnrolled=()=>{const S=bioSeen();if(!S)return null;return bioPgts().filter(p=>p.bioNo&&!S.has(String(p.bioNo)))};
{const _v=vBio;vBio=function(){let h=_v();const L=bioNotEnrolled(),can=!isViewer();
 h=h.replace('<button class="btn" data-act="bio-nos">Machine numbers</button>','<button class="btn" data-act="bio-nos">Machine numbers</button><button class="btn" data-act="bio-list">Enrolment list</button>');
 if(!can&&!h.includes('data-act="bio-list"'))h=h.replace('<div class="actions">','<div class="actions"><button class="btn" data-act="bio-list">Enrolment list</button>');
 if(L&&L.length){const i=h.indexOf('<div class="panel" style="display:grid;gap:10px">');const note=`<div class="flag info" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>${L.length} PGT${L.length>1?"s have":" has"} a machine number but no punch yet</b> (fingerprints not enrolled?): ${L.slice(0,4).map(p=>`${esc(p.bioNo)} Dr. ${esc(p.name)}`).join(", ")}${L.length>4?" …":""}</span><button class="btn small" data-act="bio-list" data-f="new">See the list</button></div>`;
  if(i>=0)h=h.slice(0,i)+note+h.slice(i)}return h}}

/* ---------- the PGT profile: attendance % this month and last month ---------- */
bioProfileHtml=function(p){const can=!isViewer(),m=iso(TODAY).slice(0,7),pm=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()-1,1)).slice(0,7),from=pm+"-01",to=iso(new Date(TODAY.getFullYear(),TODAY.getMonth()+1,0));
 let s="";const mn=k=>P(k+"-01").toLocaleDateString("en-GB",{month:"long"});
 if(p.bioNo&&bioHave(from,to)){const row=k=>{const o=bioMonthRows(k).find(x=>x.p.id===p.id);if(!o||!o.exp)return`<tr><td>${mn(k)}${k===m?" so far":""}</td><td colspan="5" class="subt">No duty days</td></tr>`;const pc=bioPct(o);
   return`<tr><td>${mn(k)}${k===m?" so far":""}</td><td class="num"><b class="${pc!=null&&pc<75?"d-red":""}">${pc!=null?pc+"%":"—"}</b></td><td class="num">${o.pres} of ${o.exp}</td><td class="num">${o.late}</td><td class="num">${o.abs}</td><td class="num">${o.exc}</td></tr>`};
  const S=bioSeen();s=`${S&&!S.has(String(p.bioNo))?`<div class="flag info" style="margin:6px 0 0">No punch yet: fingerprints may not be enrolled on the machine.</div>`:""}<div class="tblwrap" style="margin-top:6px"><table><thead><tr><th>Month</th><th class="num">Attendance</th><th class="num">Present</th><th class="num">Late</th><th class="num">Absent</th><th class="num">Excused</th></tr></thead><tbody>${row(m)}${row(pm)}</tbody></table></div>`}
 const w=bioWhereNow(p);
 return`<div class="panel" id="pgt-bio"><h3>Fingerprint attendance</h3><p style="margin:0">Machine number: <b>${p.bioNo?esc(p.bioNo):"not given"}</b>${p.bioNo?` · on the machine: <span class="code">${esc(bioMachineName(p))}</span>`:""}${p.bioNo&&BFP.ok?` · fingerprint: <span id="pgt-bfp">${bfpOf(p.bioNo)>0?`<b>yes</b> (${bfpOf(p.bioNo)} finger${bfpOf(p.bioNo)===1?"":"s"})`:'<b class="d-red">not yet</b>'}</span>`:""}${can?` <button class="btn link" data-act="bio-one" data-id="${p.id}">${p.bioNo?"Change":"Give a number"}</button>`:""}</p>
  ${w!=="At RIC"?`<p class="subt" style="margin:4px 0 0">${esc(w)}: not counted as absent.</p>`:""}${s||(p.bioNo?`<p class="subt" style="margin:6px 0 0">Loading…</p>`:"")}<p style="margin:6px 0 0"><a href="#bio" data-bio-who="${esc(p.name)}">Open PGT attendance</a></p></div>`};

/* ---------- enrolment list: filters, print, Excel ---------- */
UI.bioL=UI.bioL||{where:"all",spec:"",prog:"",staff:true,newOnly:false,noFp:false};
function bioListRows(){const F=UI.bioL,S=bioSeen()||new Set(),out=[];
 bioPgts().filter(p=>p.bioNo).forEach(p=>{const w=bioWhereNow(p);if(F.where==="ric"&&w!=="At RIC")return;if(F.where==="rot"&&!w.startsWith("On rotation"))return;if(F.where.startsWith("site:")&&w!==F.where.slice(5))return;if(F.where==="leave"&&w!=="On leave")return;
  if(F.spec&&p.spec!==F.spec)return;if(F.prog&&p.program!==F.prog)return;const enr=S.has(String(p.bioNo)),fp=bfpOf(p.bioNo);if(F.newOnly&&enr)return;if(F.noFp&&BFP.ok&&fp>0)return;
  out.push({no:String(p.bioNo),name:"Dr. "+p.name,spec:p.spec,prog:p.program||"",where:w,mach:bioMachineName(p),enr,fp})});
 if(F.staff&&F.where==="all"&&!F.spec&&!F.prog)bioPeople().forEach(x=>{const enr=S.has(String(x.no)),fp=bfpOf(x.no);if(F.newOnly&&enr)return;if(F.noFp&&BFP.ok&&fp>0)return;out.push({no:String(x.no),name:x.name,spec:x.role||"Staff",prog:"",where:"",mach:bioPersonName(x),enr,fp})});
 return out.sort((a,b)=>+a.no-+b.no)}
function bioListTable(){const R=bioListRows();return`<p class="subt" style="margin:0"><b>${R.length}</b> on this list.</p><div class="tblwrap"><table><thead><tr><th>No.</th><th>Name</th><th>Specialty</th><th>Now</th>${BFP.ok?"<th>Fingerprint</th>":""}<th>Punched yet</th></tr></thead><tbody>${R.map(r=>`<tr><td class="code">${esc(r.no)}</td><td>${esc(r.name)}<div class="subt code">${esc(r.mach)}</div></td><td>${esc(r.spec)}${r.prog?`<div class="subt">${esc(r.prog)}</div>`:""}</td><td>${esc(r.where)}</td>${BFP.ok?`<td>${bfpPill(r.no,true)}</td>`:""}<td>${r.enr?"Yes":"<b>Not yet</b>"}</td></tr>`).join("")||`<tr><td colspan="6" class="subt">Nobody.</td></tr>`}</tbody></table></div>`}
function sheetBioList(pre){if(pre==="new")UI.bioL={...UI.bioL,newOnly:true};const F=UI.bioL,sites=[...new Set(bioPgts().map(bioWhereNow).filter(w=>w.startsWith("On rotation")))].sort();
 openSheet("Enrolment list",`<div class="grid2"><label class="f">Where now<select data-biol="where">${opt([["all","Everyone"],["ric","At RIC"],["rot","On rotation (any hospital)"],...sites.map(s=>["site:"+s,s]),["leave","On leave"]],F.where)}</select></label>
 <label class="f">Specialty<select data-biol="spec">${opt([["","All specialties"],...specNames(1).map(s=>[s,s])],F.spec)}</select></label></div>
 <div class="grid2"><label class="f">Programme<select data-biol="prog">${opt([["","All programmes"],["FCPS","FCPS"],["UHS (MD)","MD"],["UHS (MS)","MS"]],F.prog)}</select></label>
 <div class="f" style="align-content:end"><label class="check2"><input type="checkbox" data-biol="newOnly" ${F.newOnly?"checked":""}> Only those with no punch yet (to enrol)</label><label class="check2" id="biol-nofp" ${BFP.ok?"":"hidden"}><input type="checkbox" data-biol="noFp" ${F.noFp?"checked":""}> Only those with no fingerprint yet</label><label class="check2"><input type="checkbox" data-biol="staff" ${F.staff?"checked":""}> Include staff and others</label></div></div>
 <div class="actions" style="justify-content:flex-start"><button type="button" class="btn small primary" data-act="biol-print">Print</button><button type="button" class="btn small" data-act="biol-xl">Download Excel</button></div>
 <div id="biol-tbl">${bioListTable()}</div>`,()=>true,"Done")}
document.addEventListener("change",e=>{const t=e.target;if(!t.dataset||t.dataset.biol==null)return;UI.bioL={...UI.bioL,[t.dataset.biol]:t.type==="checkbox"?t.checked:t.value};const b=document.getElementById("biol-tbl");if(b)b.innerHTML=bioListTable()});
const bioListTitle=()=>{const F=UI.bioL,bits=[F.where==="all"?"":F.where==="ric"?"At RIC":F.where==="rot"?"On rotation":F.where==="leave"?"On leave":F.where.slice(5),F.spec,F.prog.replace("UHS (","").replace(")",""),F.newOnly?"Not punched yet":"",F.noFp&&BFP.ok?"No fingerprint yet":""].filter(Boolean);return bits.length?bits.join(" · "):"Everyone"};
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act="bio-list"],[data-act="biol-print"],[data-act="biol-xl"]');if(!b||!DB)return;const a=b.dataset.act;
 if(a==="bio-list"){e.stopImmediatePropagation();return sheetBioList(b.dataset.f)}
 const R=bioListRows(),title=bioListTitle();
 if(a==="biol-print"){const w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Fingerprint enrolment list</title><style>body{font:13px Arial,sans-serif;margin:24px}h1{font-size:18px;margin:0}p{margin:4px 0 14px;color:#444}table{border-collapse:collapse;width:100%}th,td{border:1px solid #333;padding:5px 7px;text-align:left}th{background:#eee}td.n{text-align:center;font-weight:700;width:60px}td.t{width:90px}</style>
   <h1>Rawalpindi Institute of Cardiology · DME&amp;T · Fingerprint enrolment list</h1><p>${esc(title)} · ${R.length} people · printed ${fd(iso(TODAY))}. Enrol each person under this User ID, two fingers each.</p>
   <table><tr><th>User ID</th><th>Name</th><th>Name on the machine</th><th>Specialty</th><th>Now</th>${BFP.ok?"<th>Fingerprint</th>":""}<th>Enrolled (tick)</th></tr>${R.map(r=>`<tr><td class="n">${esc(r.no)}</td><td>${esc(r.name)}</td><td>${esc(r.mach)}</td><td>${esc(r.spec)}${r.prog?" · "+esc(r.prog):""}</td><td>${esc(r.where)}</td>${BFP.ok?`<td>${r.fp>0?"yes, "+r.fp:"none"}</td>`:""}<td class="t">${r.enr?"punched":""}</td></tr>`).join("")}</table><script>print()<\/script>`);w.document.close();return}
 if(a==="biol-xl"){if(!window.XLSX){toast("The Excel library did not load. Reload the page.");return}const ws=XLSX.utils.json_to_sheet(R.map(r=>({"User ID":+r.no,"Name":r.name,"Name on the machine":r.mach,"Specialty":r.spec,"Programme":r.prog,"Now":r.where,...(BFP.ok?{"Fingerprint":r.fp>0?"Yes ("+r.fp+")":"No fingerprint yet"}:{}),"Punched yet":r.enr?"Yes":"Not yet"})));ws["!cols"]=[8,30,24,24,10,30,12].map(w=>({wch:w}));
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Enrolment list");const buf=XLSX.write(wb,{bookType:"xlsx",type:"array"});
  try{await (DL||BROWSER_DL).save({filename:`Enrolment list ${title.replace(/[\\/:*?"<>|]/g,"-")} ${iso(TODAY)}.xlsx`,data:buf});toast("Excel file ready")}catch(err){if(err?.code!=="declined")toast("The file could not be saved")}}},true);
if(typeof VIEW_ACTS!=="undefined")["bio-list","biol-print","biol-xl"].forEach(k=>VIEW_ACTS.add(k));

/* ---------- Settings: where the panel goes ---------- */
{const _p=stRotOffPanel;stRotOffPanel=function(){return _p()+bioPeoplePanel()}}
{const g=ST_GROUPS.find(x=>x[0]==="bio");if(g&&!g[3].includes("set-biopeople"))g[3].push("set-biopeople")}
