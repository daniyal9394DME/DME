/* =====================================================================
   V79 · WORKSHOP FEEDBACK: WHO HAS SENT IT (answers stay anonymous)
   When a workshop has registrations with mobile numbers, the feedback form
   asks for the number the participant registered with. The matching
   registration gets a tick (r.fbDone, no time) and the answers are saved
   without the number or name, with the date only (sql/16_ws_fb_who.sql,
   dme_submit_fb2), so nobody can tell who gave which answers. One response
   per registered number; a number not on the list can send anyway.
   Staff see "Who has sent feedback" on the workshop page: X of Y, those who
   have not (WhatsApp them the link), and can mark feedback given on paper
   (r.fbPaper). Until 16 is run, the public form works as before.
   ===================================================================== */
let FBTRACK=null;
const fbNorm=v=>{const d=String(v||"").replace(/\D/g,"");return/^03\d{9}$/.test(d)?d:/^923\d{9}$/.test(d)?"0"+d.slice(2):/^00923\d{9}$/.test(d)?"0"+d.slice(4):/^3\d{9}$/.test(d)?"0"+d:""};
const fbAtTxt=a=>/^\d{4}-\d{2}-\d{2}$/.test(a||"")?fd(a):a?new Date(a).toLocaleString("en-GB"):"";
const fbTrackLocal=w=>regsOf(w).some(r=>r.status!=="Cancelled"&&fbNorm(r.a?.mobile));
const fbTracked=w=>PUB&&PUB.w===w?FBTRACK===w.id:fbTrackLocal(w);
const fbWhoField=w=>fbTracked(w)?`<fieldset class="pfsec" id="fbwho"><legend>Your mobile number</legend><p class="qd" style="margin:0">The number you registered with. It is used only to tick your name off the list of people who have sent feedback. Your answers are not linked to you.</p><div class="q"><div class="qt"><span class="req">Mobile number</span></div><input name="fb-whomob" type="tel" inputmode="numeric" autocomplete="tel" placeholder="03xx-xxxxxxx"></div></fieldset>`:"";
/* the public page asks the database whether to show the box (dme_fb_track; missing before 16 is run → as before) */
{const _p=publicPage;publicPage=async function(kind,id){FBTRACK=null;if(kind==="fb"){try{const r=await SYNC.sb.rpc("dme_fb_track",{p_id:id});if(r&&!r.error&&r.data===true)FBTRACK=id}catch(e){}}return _p.apply(this,arguments)}}
/* the same rules in the app's own "Fill as participant" view and the prototype */
function fbLocal(w,vals,m,force){if(!w.fbOpen)return{error:"closed"};const R=regsOf(w),r=m?R.find(x=>x.status!=="Cancelled"&&fbNorm(x.a?.mobile)===m):null;
 if(r&&r.fbDone)return{error:"already"};if(!r&&!force)return{error:"not_listed"};if(r)r.fbDone=true;(w.fbResp=w.fbResp||[]).push({at:iso(TODAY),a:vals});persist();return{ok:true}}
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act="pub-fb"],[data-act="fb-submit"]');if(!b)return;const fm=document.getElementById("fbform"),mi=fm&&fm.querySelector('[name="fb-whomob"]');if(!mi)return;
 e.preventDefault();e.stopImmediatePropagation();const pub=b.dataset.act==="pub-fb",w=pub?PUB.w:DB.workshops.find(x=>x.id===route.id),er=document.getElementById("fberr");if(!w)return;
 const{vals,missing}=formRead(fm,w.fbq,"fb-");if(missing.length){er.textContent="Please answer: "+missing.map(q=>q.t).join("; ");return}
 const m=fbNorm(mi.value);if(!m){er.textContent="Enter the mobile number you registered with, as 03xx-xxxxxxx.";mi.focus();return}
 const force=b.dataset.force===m;let res;
 if(pub){b.disabled=true;const l=b.textContent;b.textContent="Sending…";try{const{data,error}=await SYNC.sb.rpc("dme_submit_fb2",{p_id:w.id,p_answers:vals,p_mobile:m,p_force:force});res=error||!data?{error:"net"}:data}catch(x){res={error:"net"}}b.disabled=false;b.textContent=l}
 else res=fbLocal(w,vals,m,force);
 if(res.error==="not_listed"){b.dataset.force=m;er.textContent="This number is not on the registration list. Check it, or press Submit again to send your feedback anyway.";return}
 if(res.error){er.textContent={already:"Feedback from this number has already been received. Thank you.",closed:"This feedback form has closed.",bad_mobile:"Enter the mobile number you registered with, as 03xx-xxxxxxx."}[res.error]||"Could not send. Check the connection and try again.";return}
 if(pub){pubRender({ok:1});window.scrollTo(0,0);return}UI.fbDone=w.id;render();window.scrollTo(0,0)},true);

/* staff: who has sent feedback */
const fbExpected=w=>regsOf(w).filter(r=>r.status==="Confirmed"&&(w.stage<5||r.present!==false));
function fbWhoHtml(w){const R=fbExpected(w);if(!R.length||!fbTrackLocal(w))return"";const done=R.filter(r=>r.fbDone),left=R.filter(r=>!r.fbDone),can=!(typeof isViewer==="function"&&isViewer());
 const nm=r=>esc(stripOther(r.a?.name||"")||"—");
 return`<div id="fbwho-panel" style="display:grid;gap:8px;border-top:1px solid var(--line);padding-top:10px;min-width:0">
  <div class="toolbar" style="justify-content:space-between"><b>Who has sent feedback</b><span class="pill ${left.length?"p-bad":"p-ric"}" id="fbwho-n">${done.length} of ${R.length}</span></div>
  <p class="subt" style="margin:0">People enter the mobile number they registered with. Only a tick is saved against their name; their answers are not linked to them.</p>
  ${left.length&&can?`<div class="actions"><button class="btn small primary" data-act="fbw-wa" data-id="${w.id}">WhatsApp the ${left.length} who have not</button></div>`:""}
  ${left.length?`<details ${left.length<=15?"open":""}><summary>Not sent yet (${left.length})</summary><div class="tblwrap"><table id="fbwho-left"><tbody>${left.map(r=>`<tr><td>${nm(r)}<div class="subt">${esc(r.a?.mobile||"no mobile")}</div></td><td>${can?`<button class="btn link" data-act="fbw-paper" data-id="${w.id}" data-r="${esc(r.id)}">Given on paper</button>`:""}</td></tr>`).join("")}</tbody></table></div></details>`:`<div class="flag ok">Everyone has sent feedback.</div>`}
  ${done.length?`<details><summary>Sent (${done.length})</summary><div class="tblwrap"><table id="fbwho-done"><tbody>${done.map(r=>`<tr><td>${nm(r)}${r.fbPaper?' <span class="subt">on paper</span>':""}</td><td>${r.fbPaper&&can?`<button class="btn link" data-act="fbw-unpaper" data-id="${w.id}" data-r="${esc(r.id)}">Undo</button>`:""}</td></tr>`).join("")}</tbody></table></div></details>`:""}</div>`}
const fbAskText=w=>`Dear {name},\nThank you for attending ${w.title}. Please fill in the feedback form; it is anonymous:\n${fbLink(w)}\nEnter the mobile number you registered with, so we know you have sent it.\nDME&T office, RIC`;
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="fbw-wa"],[data-act="fbw-paper"],[data-act="fbw-unpaper"]');if(!b||!DB)return;e.preventDefault();e.stopImmediatePropagation();
 const w=DB.workshops.find(x=>x.id===b.dataset.id);if(!w)return;const a=b.dataset.act;
 if(a==="fbw-wa"){const L=fbExpected(w).filter(r=>!r.fbDone).map(r=>recReg(w,r));UI.msg.text=fbAskText(w);msgSet(L,"fbwho");toast(`${L.length} added to WhatsApp message`);return}
 const r=regsOf(w).find(x=>x.id===b.dataset.r);if(!r)return;const n=stripOther(r.a?.name||"");
 if(a==="fbw-paper"){r.fbDone=true;r.fbPaper=true;wlog(w,`Feedback given on paper: ${n}`)}
 if(a==="fbw-unpaper"){delete r.fbDone;delete r.fbPaper;wlog(w,`Feedback on paper undone: ${n}`)}
 persist();render()},true);
