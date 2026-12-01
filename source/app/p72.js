
/* =====================================================================
   P72 · FORMS UPDATE
   1. Rotation registration: the movement order is optional (the written
      order often arrives a week or more after the trainee starts). Until it
      is in, the trainee is flagged on the list and the profile, on the
      dashboard, and under the bell (weekly). Staff upload it on the profile
      when it comes, mark the original as received on paper, or ask for it
      on WhatsApp. Applies to online registrations and to trainees added by
      hand from now on (v.moAsk), not to older records.
   2. Workshop registration: under "Where do you work? At RIC" the form
      asks "Are you a PGT at RIC?". A PGT must pick their name from the
      list of PGTs (no typed names), so every PGT registration is linked
      to the register. Anyone else fills in the form as before.
   Database: 11_forms_update.sql (movement order optional; refuses "PGT: Yes"
   without a picked name).
   ===================================================================== */

/* ---------- 1. movement order ---------- */
const rotMoMissing=v=>!!v&&v.kind!=="obs"&&!(v.docs&&v.docs.movement)&&!v.moPaper&&(v.src==="form"||!!v.moAsk)&&["Current","Upcoming"].includes(rotState(v));
const rotMoList=()=>rotOnly().filter(rotMoMissing).sort((a,b)=>a.start<b.start?-1:1);
function rotMoMsg(v){return`Assalam o Alaikum Dr. ${v.name},\n\nThe DME&T office at RIC has not yet received your movement order for your rotation in ${v.unit||"RIC"} (${fd(v.start)} to ${fd(v.end)}).\n\nPlease send a photo of it on this number, or bring it to the DME&T office, as soon as you receive it.\n\nThank you,\nDME&T Office, Rawalpindi Institute of Cardiology`}
function rotMoHtml(v){if(!v||v.kind==="obs")return"";const can=!isViewer();
 if(v.docs&&v.docs.movement)return v.moAt?`<p class="subt" style="margin:0 0 8px">Movement order uploaded by ${esc(v.moAt.by||"the office")} on ${fd(dDay(v.moAt.at))}.</p>`:"";
 if(v.moPaper)return`<p class="subt" style="margin:0 0 8px">Original movement order received on paper${v.moPaper.by?" by "+esc(v.moPaper.by):""} on ${fd(dDay(v.moPaper.at))}.${can?` <button class="btn link" data-act="romo-unpaper" data-id="${v.id}">Undo</button>`:""}</p>`;
 if(!rotMoMissing(v))return"";
 return`<div class="flag" style="display:grid;gap:8px;margin-bottom:10px"><span><b>Movement order not received yet.</b> The rotation can go ahead; upload it here when it comes.${v.moAsked?` <span class="subt">Asked on WhatsApp ${fd(dDay(v.moAsked.at))}.</span>`:""}</span>
  ${can?`<div class="actions" style="justify-content:flex-start"><label class="btn small primary" style="cursor:pointer">Upload movement order<input type="file" data-romo="${v.id}" accept="image/jpeg,image/png,image/webp,application/pdf" hidden></label>
   <button class="btn small" data-act="romo-paper" data-id="${v.id}">Original received on paper</button>
   ${waNum(v.mobile)?`<button class="btn small" data-act="romo-wa" data-id="${v.id}">Ask on WhatsApp</button>`:""}</div>`:""}</div>`}
{const _d=rotDocsHtml;rotDocsHtml=function(v){const h=_d(v),x=rotMoHtml(v);if(!x)return h;if(!h)return`<div class="panel"><h3>Documents</h3>${x}</div>`;return h.replace('<div class="docs">',x+'<div class="docs">')}}
/* the list: a label on each trainee without one, and a note at the top */
{const _v=vRotating;vRotating=function(){let h=_v();const L=rotMoList();if(!L.length)return h;
 L.forEach(v=>{h=h.replace(new RegExp(`(<a href="#rot-${v.id}"><b>[^<]*</b></a>)`),'$1 <span class="pill p-pause">No movement order</span>')});
 const note=`<div class="flag" style="margin:0">${L.length} rotating trainee${L.length>1?"s":""} without a movement order: ${L.slice(0,6).map(v=>`<a href="#rot-${v.id}">Dr. ${esc(v.name)}</a>`).join(", ")}${L.length>6?" and more":""}. Upload it on the profile when it arrives.</div>`;
 const i=h.indexOf('<div class="kpis">');return i<0?h:h.slice(0,i)+note+h.slice(i)}}
/* the dashboard */
{const _e=extraAttn;extraAttn=function(){const o=_e();if(!canSee("pgts"))return o;const L=rotMoList();
 if(L.length)o.push([L.length,"pend",`rotating trainee${L.length>1?"s":""} without a movement order`,L.slice(0,3).map(v=>"Dr. "+v.name).join(" · "),"rotating"]);return o}}
/* the bell: in the app, from the day they register, then once a week from the start until it is in */
if(typeof NT_KINDS!=="undefined"&&!NT_KINDS.some(k=>k[0]==="rot_mo")){const i=NT_KINDS.findIndex(k=>k[0]==="rot_new");NT_KINDS.splice(i<0?NT_KINDS.length:i+1,0,["rot_mo","Movement order not received yet",1,0])}
if(typeof NT_ICON!=="undefined")NT_ICON.rot_mo="M";
function rotMoAt(v){const t=iso(TODAY),reg=v.regAt||v.moAsk||"";if(v.start>t)return reg||null;const k=Math.floor(days(TODAY,P(v.start))/7);const d=P(v.start);d.setDate(d.getDate()+7*k);const at=iso(d)+"T09:00:00+05:00";return reg&&reg>at?reg:at}
{const _l=ntList;ntList=function(){const out=_l();if(!DB||!ntCan("rot_mo")||!ntOn("rot_mo","app"))return out;
 rotMoList().forEach(v=>{const at=rotMoAt(v);if(!at||Date.parse(at)>Date.now())return;out.push({nid:`rot_mo:${v.id}:${at.slice(0,10)}`,kind:"rot_mo",title:"Movement order not received yet",body:[`Dr. ${v.name}`,v.unit,v.inst].filter(Boolean).join(" · "),href:"rot-"+v.id,at:new Date(Date.parse(at)).toISOString()})});
 return out.sort((a,b)=>a.at<b.at?1:-1).slice(0,60)}}
/* not sent to phones (phone notices are worked out on the server): say so in the settings */
{const _n=notifPanel;notifPanel=function(){return _n().replace(/<input type="checkbox" data-ntk="rot_mo" data-ntc="push"[^>]*>/,'<span class="subt">In the app only</span>')}}
/* new trainees added by hand are followed up too */
{const _s=sheetVisRot;sheetVisRot=function(v){_s(v);if(v)return;const S=SHEET;if(!S)return;const save=S.onSave;
 S.onSave=function(){const n0=visList().length;const r=save.apply(this,arguments);if(r!==false){const L=visList();if(L.length>n0){const nv=L[L.length-1];if(nv&&nv.kind!=="obs"&&!(nv.docs&&nv.docs.movement))nv.moAsk=new Date().toISOString()}}return r}}}
/* staff: upload, received on paper, ask on WhatsApp */
document.addEventListener("change",async e=>{const inp=e.target.closest&&e.target.closest("input[data-romo]");if(!inp||!DB||isViewer())return;const v=visList().find(x=>x.id===inp.dataset.romo),f=inp.files&&inp.files[0];inp.value="";if(!v||!f)return;
 if(f.size>5*1024*1024){toast("The file is larger than 5 MB");return}if(!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)){toast("Use a photo (JPG, PNG) or a PDF");return}
 let path;if(LIVE&&SYNC&&SYNC.sb){toast("Uploading the movement order…");try{path=await docUpload(`rotating/${v.id}`,f)}catch(err){toast("The movement order could not be uploaded. Try again.");return}}
 else path=`rotating/${v.id}/${f.name}`;
 v.docs={...(v.docs||{}),movement:path};v.moAt={at:new Date().toISOString(),by:ME};log(`Movement order uploaded for rotating trainee Dr. ${v.name}`,"rot-"+v.id);persist();render();toast("Movement order uploaded")});
document.addEventListener("click",e=>{const b=e.target.closest('[data-act^="romo-"]');if(!b||!DB)return;const v=visList().find(x=>x.id===b.dataset.id);if(!v)return;const a=b.dataset.act;
 if(a==="romo-wa"){const n=waNum(v.mobile);if(!n){toast("No mobile number saved");return}window.open(`https://wa.me/${n}?text=${encodeURIComponent(rotMoMsg(v))}`,"_blank","noopener");if(isViewer())return;v.moAsked={at:new Date().toISOString(),by:ME};log(`Movement order asked for on WhatsApp: Dr. ${v.name}`,"rot-"+v.id);persist();render();return}
 if(isViewer())return;
 if(a==="romo-paper"){v.moPaper={at:new Date().toISOString(),by:ME};log(`Original movement order received on paper: Dr. ${v.name}`,"rot-"+v.id);persist();render();toast("Noted: original received");return}
 if(a==="romo-unpaper"){delete v.moPaper;log(`Movement order "received on paper" undone: Dr. ${v.name}`,"rot-"+v.id);persist();render()}});
if(typeof VIEW_ACTS!=="undefined")VIEW_ACTS.add("romo-wa");

/* ---------- 2. workshop registration: PGTs pick their name ---------- */
{const _w=wsPickerHtml;wsPickerHtml=function(){const L=wsPgtList();if(!L.length)return _w();
 return`<div class="panel wspick" style="display:grid;gap:8px;background:var(--sunk);box-shadow:none">
  <div class="f" style="margin:0"><span class="req" style="font-weight:600">Are you a postgraduate trainee (PGT) at RIC?</span>
   <div style="display:flex;gap:18px;flex-wrap:wrap"><label class="check2"><input type="radio" name="rg-ispgt" value="Yes"> Yes</label><label class="check2"><input type="radio" name="rg-ispgt" value="No"> No</label></div></div>
  <div class="wsfind" hidden><label class="f" style="margin:0"><span class="req">Your name</span> <span class="h">Type part of your name or specialty, then pick yourself from the list. Your details fill in.</span>
   <input id="rg-pgtpick" list="rg-pgtlist" placeholder="Type your name" autocomplete="off"></label><datalist id="rg-pgtlist">${L.map(x=>`<option value="${esc(wsPgtLabel(x))}">`).join("")}</datalist>
   <span class="subt">Not in the list? Contact the DME&T office.</span></div>
  <input type="hidden" id="rg-pid"><div class="subt" id="rg-pgtnote"></div></div>`}}
const wsIsPgt=fm=>{const pk=fm&&fm.querySelector(".wspick");if(!pk||pk.style.display==="none"||!pk.querySelector('[name="rg-ispgt"]'))return null;const c=pk.querySelector('[name="rg-ispgt"]:checked');return c?c.value:""};
/* Yes: the name box is filled from the list only; No: the form as before */
function wsPgtMode(){const fm=document.getElementById("rgform"),pk=fm&&fm.querySelector(".wspick");if(!pk||!pk.querySelector('[name="rg-ispgt"]'))return;
 const ans=wsIsPgt(fm),yes=ans==="Yes",find=pk.querySelector(".wsfind"),pid=fm.querySelector("#rg-pid"),nm=fm.querySelector('[name="rg-name"]'),pick=fm.querySelector("#rg-pgtpick"),note=fm.querySelector("#rg-pgtnote");
 if(find)find.hidden=!yes;
 if(!yes&&pid&&pid.value){pid.value="";if(pick)pick.value="";if(note)note.textContent="";if(nm){nm.readOnly=false;nm.value=""}}
 if(nm){nm.readOnly=yes;nm.placeholder=yes?"Pick your name above":"";nm.classList.toggle("ws-locked",yes)}}
document.addEventListener("change",e=>{if(e.target.name==="rg-ispgt"||e.target.name==="rg-atric")setTimeout(wsPgtMode,0)});
document.addEventListener("input",e=>{if(e.target.id!=="rg-pgtpick")return;setTimeout(()=>{wsPgtMode();const pid=document.getElementById("rg-pid"),er=document.getElementById("rgerr");if(pid&&pid.value&&er&&/Pick your name/.test(er.textContent))er.textContent=""},0)});
new MutationObserver(()=>{const fm=document.getElementById("rgform");if(fm&&fm.querySelector(".wspick [name='rg-ispgt']")&&!fm.dataset.wsm){fm.dataset.wsm="1";wsPgtMode()}}).observe(document.documentElement,{childList:true,subtree:true});
/* before sending: answered, and a PGT picked from the list */
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="pub-reg"],[data-act="rg-submit"]');if(!b)return;const fm=document.getElementById("rgform"),ans=wsIsPgt(fm);if(ans===null)return;
 const er=document.getElementById("rgerr"),stop=m=>{e.preventDefault();e.stopImmediatePropagation();if(er)er.textContent=m;const pk=fm.querySelector(".wspick");if(pk)pk.scrollIntoView({block:"center",behavior:"smooth"})};
 if(!ans)return stop("Please answer: Are you a postgraduate trainee (PGT) at RIC?");
 if(ans==="Yes"&&!(fm.querySelector("#rg-pid")||{}).value)return stop("Pick your name from the list of RIC PGTs. Not in the list? Contact the DME&T office.")},true);
/* the answer goes with the registration, so the database can check it too */
{const _f=formRead;formRead=function(root,qs,prefix){const r=_f(root,qs,prefix);if(root&&root.id==="rgform"){const a=wsIsPgt(root);if(a)r.vals.ispgt=a}return r}}
/* the prototype keeps registrations in the page: do not keep the yes/no itself */
{const _s=submitReg;submitReg=function(){const w=DB.workshops.find(x=>x.id===route.id),n=w?regsOf(w).length:0;_s();if(w&&regsOf(w).length>n){const r=regsOf(w)[regsOf(w).length-1];if(r&&r.a)delete r.a.ispgt;persist()}}}

if(!document.getElementById("p72-css"))document.head.insertAdjacentHTML("beforeend",`<style id="p72-css">
.wsfind{display:grid;gap:6px}.wsfind[hidden]{display:none}
input.ws-locked{background:var(--sunk);color:var(--ink);cursor:not-allowed}
</style>`);
