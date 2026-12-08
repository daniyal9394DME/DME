/* ---------- Workshops: registrants confirm attendance themselves; posters (p91; sql/19_ws_confirm_poster.sql) ----------
   Confirm attendance:
   - Workshop page → Registration: "Ask to confirm on WhatsApp" gives each registrant holding a seat (Confirmed,
     Payment to verify, Awaiting payment) who has not answered yet their own link ?wsc=<workshop>.<registration>.<key>
     (key r.ck, made here and saved with the registration; r.wscAsk = when asked) and opens the WhatsApp page.
   - The registrant opens the link (no sign-in), sees the workshop and chooses "Yes, I will attend", "Not sure yet"
     or "No, I cannot attend", with an optional note: dme_wsc_set saves r.rsvp {v,at,n} and a line in the history.
     They can open the link again and change it until the day of the workshop.
   - The registration panel shows the answers (counts and a pill by each name). The status is not changed by the
     link; "Move the N who cannot attend to Cancelled" does that in one go (seats then go to the waiting list).
   Posters:
   - A picture of the poster per workshop (made smaller in the browser: at most 1600 px, JPEG) kept in its own table
     (dme_ws_poster, dme_ws_poster_get/set) so loading the app stays quick; fetched when a workshop page opens (WSP).
   - Shown on the workshop page (tap to see it full size, download), at the top of the online registration form and
     on the confirm-attendance page. Prototype: kept in DB.wsPosterLocal. */
const WSC_V={yes:["Will attend","p-ric"],maybe:["Not sure yet","p-pause"],no:["Cannot attend","p-bad"]};
const wscKey=()=>{const a=new Uint8Array(8);(window.crypto||{}).getRandomValues?crypto.getRandomValues(a):a.forEach((_,i)=>a[i]=Math.random()*256);return[...a].map(x=>"abcdefghjkmnpqrstuvwxyz23456789"[x%31]).join("")+"x"+Date.now().toString(36).slice(-3)};
const wscLink=(w,r)=>`${LIVE?pubBase():"https://dme.ric.example/"}?wsc=${encodeURIComponent(w.id)}.${encodeURIComponent(r.id)}.${r.ck}`;
const wscOf=r=>r&&r.rsvp&&WSC_V[r.rsvp.v]?r.rsvp:null;
const wscTargets=w=>regsOf(w).filter(r=>holdsSeat(r)&&!wscOf(r));
function wscCounts(w){const S=regsOf(w).filter(holdsSeat),c={yes:0,maybe:0,no:0,wait:0,not:0,all:S.length};S.forEach(r=>{const a=wscOf(r);if(a)c[a.v]++;else if(r.wscAsk)c.wait++;else c.not++});return c}
const wscPill=r=>{const a=wscOf(r);if(a){const[t,c]=WSC_V[a.v];return` <span class="pill ${c}" title="${esc(a.n||"")}">${t}</span>${a.n?`<div class="subt">“${esc(a.n)}”</div>`:""}`}return r.wscAsk&&holdsSeat(r)?' <span class="pill p-done">Asked, no reply</span>':""};
const wscText=w=>`Dear {name},\nYou are registered for ${w.title}${w.date?` on ${fd(w.date)}`:""}${w.venue?` at ${w.venue}`:""}. Please tell us whether you will attend. Tap the link and choose:\n{link}\nDME&T office, RIC`;
function wscAsk(w){const L=wscTargets(w).filter(r=>r.a&&r.a.mobile);if(!L.length){toast("Everyone holding a seat has answered, or has no mobile number");return}
 const at=new Date().toISOString();L.forEach(r=>{if(!r.ck)r.ck=wscKey();r.wscAsk=at});wlog(w,`Asked ${L.length} to confirm attendance through the link`);persist();
 UI.msg.text=wscText(w);msgSet(L.map(r=>{const x=recReg(w,r);x.vars={...x.vars,link:wscLink(w,r)};return x}),"wsc");toast(`${L.length} added to the WhatsApp message`)}
{const _p=regPanel;regPanel=function(w){let h=_p(w);if(!h||w.stage<4||w.stage>=6)return h;const c=wscCounts(w),can=!isViewer();
 const box=`<div class="flag info" id="wsc-box" style="display:grid;gap:8px;margin:0"><b>Will they attend?</b>
  <span>${c.all?`<b>${c.yes}</b> will attend · <b>${c.maybe}</b> not sure · <b>${c.no}</b> cannot attend · <b>${c.wait}</b> asked, no reply${c.not?` · <b>${c.not}</b> not asked yet`:""} (of ${c.all} holding a seat)`:"Nobody holds a seat yet."}</span>
  <span class="subt">Each person gets their own link on WhatsApp and answers themselves; the answer appears here.</span>
  ${can&&c.all?`<div class="actions" style="justify-content:flex-start">${wscTargets(w).length?`<button class="btn small primary" data-act="wsc-ask">Ask ${wscTargets(w).length} to confirm on WhatsApp</button>`:""}${c.no?`<button class="btn small" data-act="wsc-cancel">Move the ${c.no} who cannot attend to Cancelled</button>`:""}</div>`:""}</div>`;
 h=h.replace('<div class="chips">',box+'<div class="chips">');
 regsOf(w).forEach(r=>{const p=wscPill(r);if(!p)return;const k=`<select data-rgmove="${r.id}"`,i=h.indexOf(k);if(i<0)return;const s=h.lastIndexOf("<tr>",i),b=h.indexOf("</b>",s);if(s<0||b<0||b>i)return;h=h.slice(0,b+4)+p+h.slice(b+4)});
 return h}}
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="wsc-ask"],[data-act="wsc-cancel"]');if(!b||!DB||isViewer())return;const w=DB.workshops.find(x=>x.id===route.id);if(!w)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(b.dataset.act==="wsc-ask")return wscAsk(w);
 if(!RM_ARM(b,"Tap again to cancel them"))return;const L=regsOf(w).filter(r=>holdsSeat(r)&&wscOf(r)&&wscOf(r).v==="no");let n=0;
 L.forEach(r=>{if(regMove(w,r,"Cancelled")){r.note=[r.note,"Said through the link that they cannot attend"].filter(Boolean).join("; ");n++}});persist();toast(`${n} moved to Cancelled`);render()},true);

/* ---------- the page the registrant opens ---------- */
let WSCP={wid:"",rid:"",key:"",x:null,err:"",done:"",inApp:false,img:null};
async function wscApi(fn,args){if(LIVE){const x=await SYNC.sb.rpc(fn,args);if(x.error)throw x.error;return x.data}
 const w=DB.workshops.find(z=>z.id===args.p_wid),r=w&&regsOf(w).find(z=>z.id===args.p_rid);if(!r||!args.p_key||r.ck!==args.p_key)return{error:"not_found"};
 const past=!!(w.date&&w.date<iso(TODAY));
 if(fn==="dme_wsc_get")return{ok:true,w:{id:w.id,title:w.title,date:w.date,venue:w.venue,dept:w.dept,focal:w.focal,past},r:{name:stripOther(r.a.name),status:r.status,rsvp:r.rsvp||null}};
 if(!WSC_V[args.p_v])return{error:"invalid"};if(r.status==="Cancelled")return{error:"cancelled"};if(past)return{error:"past"};
 r.rsvp={v:args.p_v,at:new Date().toISOString(),n:String(args.p_note||"").trim().slice(0,300)};w.log.push({at:r.rsvp.at,by:stripOther(r.a.name)||"Participant",what:"Attendance link: "+WSC_V[args.p_v][0].toLowerCase()});persist();return{ok:true,v:args.p_v}}
async function wscPublicPage(v,inApp){if(!inApp)document.body.classList.add("public");const[a,b,c]=String(v||"").split(".");WSCP={wid:a||"",rid:b||"",key:c||"",x:null,err:"",done:"",inApp:!!inApp,img:null};
 let x=null;try{x=await wscApi("dme_wsc_get",{p_wid:WSCP.wid,p_rid:WSCP.rid,p_key:WSCP.key})}catch(e){}WSCP.x=x&&x.ok?x:null;WSCP.err=x?(x.ok?"":"bad"):"net";wscRender();
 if(WSCP.x){const img=await wspGet(WSCP.wid);if(img){WSCP.img=img;wscRender()}}}
function wscShell(h){if(WSCP.inApp){const x=document.getElementById("wschost");if(x)x.innerHTML=h;return}pubShell(h)}
function wscRender(){const X=WSCP.x,head=formHead(null,"Will you attend?",X?esc(X.w.title||""):"Department of Medical Education and Training");
 if(!X)return wscShell(`<div class="panel fbform">${head}<p>${WSCP.err==="net"?"Could not connect. Check the internet and reload the page.":"This link is not valid. Ask the DME&T office for your link."}</p></div>`);
 const w=X.w,r=X.r,a=r.rsvp&&WSC_V[r.rsvp.v]?r.rsvp:null,poster=WSCP.img?`<img src="${WSCP.img}" alt="Workshop poster" class="wsp-pub">`:"";
 const info=`<p style="margin:0">Dear <b>${esc(r.name||"participant")}</b>, you are registered for <b>${esc(w.title||"")}</b>${w.date?` on <b>${fd(w.date)}</b>`:""}${w.venue?` at ${esc(w.venue)}`:""}.</p>`;
 if(WSCP.done)return wscShell(`<div class="panel fbform" id="wsc-thanks">${head}${poster}<div class="flag ok" style="display:grid;gap:6px;text-align:center;padding:22px"><b style="font-size:21px">Thank you</b><span>Your answer: <b>${esc(WSC_V[WSCP.done][0])}</b>. The DME&T office has it. You can open this link again to change it.</span></div></div>`);
 if(r.status==="Cancelled")return wscShell(`<div class="panel fbform">${head}${poster}${info}<p>Your registration has been cancelled. Contact the DME&T office if this is not right.</p></div>`);
 if(w.past)return wscShell(`<div class="panel fbform">${head}${poster}${info}<p>This workshop has taken place. Thank you.</p></div>`);
 wscShell(`<div class="panel fbform" id="wsc-form" style="display:grid;gap:12px">${head}${info}
  ${a?`<div class="flag info" style="margin:0">Your answer so far: <b>${esc(WSC_V[a.v][0])}</b>. You can change it.</div>`:""}
  <div class="wsc-opts" style="display:grid;gap:10px">${[["yes","Yes, I will attend","primary"],["maybe","Not sure yet",""],["no","No, I cannot attend","danger"]].map(([k,l,c])=>`<button type="button" class="btn ${c}" data-wscv="${k}" style="padding:14px;font-size:17px">${l}</button>`).join("")}</div>
  <label class="f">Note for the DME&T office <span class="h">optional</span><input id="wsc-note" maxlength="300" value="${esc(a&&a.n||"")}" placeholder="e.g. I will come after 10 a.m."></label>
  <div class="err" id="wsc-err" role="alert"></div>${poster}</div>`)}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-wscv]");if(!b||!WSCP.x)return;e.preventDefault();const v=b.dataset.wscv,note=(document.getElementById("wsc-note")||{}).value||"";
 document.querySelectorAll("[data-wscv]").forEach(x=>x.disabled=true);b.textContent="Sending…";let x=null;try{x=await wscApi("dme_wsc_set",{p_wid:WSCP.wid,p_rid:WSCP.rid,p_key:WSCP.key,p_v:v,p_note:note})}catch(z){}
 if(x&&x.ok){WSCP.done=v;WSCP.x.r.rsvp={v,n:note};window.scrollTo(0,0);return wscRender()}
 if(x&&x.error==="cancelled"){WSCP.x.r.status="Cancelled";return wscRender()}if(x&&x.error==="past"){WSCP.x.w.past=true;return wscRender()}
 wscRender();const er=document.getElementById("wsc-err");if(er)er.textContent=x?"Could not save. Please try again.":"Could not connect. Check the internet and try again."});

/* ---------- posters ---------- */
const WSP={};
async function wspGet(wid,force){if(!force&&WSP[wid]!==undefined)return WSP[wid];
 if(!LIVE){WSP[wid]=((DB&&DB.wsPosterLocal)||{})[wid]||null;return WSP[wid]}
 try{const{data,error}=await SYNC.sb.rpc("dme_ws_poster_get",{p_wid:wid});if(error||!data||data.error){WSP[wid]=null;return null}WSP[wid]=data.img||null}catch(e){return null}return WSP[wid]}
async function wspSet(wid,img){if(!LIVE){DB.wsPosterLocal={...(DB.wsPosterLocal||{})};if(img)DB.wsPosterLocal[wid]=img;else delete DB.wsPosterLocal[wid];persist();WSP[wid]=img||null;return{ok:true}}
 const{data,error}=await SYNC.sb.rpc("dme_ws_poster_set",{p_wid:wid,p_img:img||""});if(error)return{error:/function|does not exist|schema cache/i.test(error.message||"")?"nosql":error.message};if(data&&data.error)return data;WSP[wid]=img||null;return{ok:true}}
function wspShrink(file){return new Promise((res,rej)=>{if(!/^image\/(jpeg|png|webp|gif|bmp)$/i.test(file.type||""))return rej(new Error("Choose a picture (JPG or PNG). Save a PDF poster as a picture first."));
 const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);const M=1600,k=Math.min(1,M/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
  let q=.86,d=c.toDataURL("image/jpeg",q);while(d.length>2800000&&q>.4){q-=.12;d=c.toDataURL("image/jpeg",q)}res(d)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error("This picture could not be read."))};im.src=u})}
function wspThumb(w){const img=WSP[w.id];if(img===undefined){wspGet(w.id).then(()=>{if(WSP[w.id]!==undefined&&route.v==="ws"&&route.id===w.id)render()});return""}
 const can=!isViewer();
 if(!img)return can?`<div class="wsp-none"><label class="btn small" style="cursor:pointer">Add the poster<input type="file" accept="image/*" data-wspfile="${esc(w.id)}" hidden></label></div>`:"";
 return`<figure class="wsp-fig" id="wsp-fig"><button type="button" class="wsp-thumb" data-act="wsp-view" aria-label="See the poster full size"><img src="${img}" alt="Poster: ${esc(w.title)}"></button>
  <figcaption class="actions" style="justify-content:center;gap:6px"><button class="btn small" data-act="wsp-view">See poster</button>${can?`<label class="btn small" style="cursor:pointer">Replace<input type="file" accept="image/*" data-wspfile="${esc(w.id)}" hidden></label><button class="btn small" data-act="wsp-del">Remove</button>`:""}</figcaption></figure>`}
{const _v=vWs;vWs=function(){const h=_v(),w=DB.workshops.find(x=>x.id===route.id);if(!w)return h;const t=wspThumb(w);if(!t)return h;
 return h.replace('<div class="stepper">',`<div class="wsp-row">${t}</div><div class="stepper">`)}}
document.addEventListener("change",async e=>{const f=e.target.closest("[data-wspfile]");if(!f||!DB||isViewer()||!f.files||!f.files[0])return;const w=DB.workshops.find(x=>x.id===f.dataset.wspfile);if(!w)return;
 toast("Preparing the poster…");let img;try{img=await wspShrink(f.files[0])}catch(z){toast(z.message);return}
 const x=await wspSet(w.id,img);if(!x.ok){toast(x.error==="nosql"?"Posters need 19_ws_confirm_poster.sql to be run in Supabase first":"Could not save the poster: "+(x.error||""));return}
 wlog(w,"Poster added");persist();toast("Poster saved");render()});
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act="wsp-view"],[data-act="wsp-del"]');if(!b||!DB)return;const w=DB.workshops.find(x=>x.id===route.id);if(!w)return;e.preventDefault();
 if(b.dataset.act==="wsp-view"){const img=WSP[w.id];if(!img)return;openSheet("Poster · "+w.title,`<img src="${img}" alt="Poster" style="width:100%;height:auto;border-radius:8px;border:1px solid var(--line)"><a class="btn" download="${esc((w.title||"Workshop").replace(/[^\w ]+/g,"").trim()||"Workshop")} poster.jpg" href="${img}" style="justify-self:start">Download the poster</a>`);return}
 if(isViewer()||!RM_ARM(b,"Tap again to remove"))return;const x=await wspSet(w.id,"");if(!x.ok){toast("Could not remove it");return}wlog(w,"Poster removed");persist();toast("Poster removed");render()});
/* the poster at the top of the online registration form (?reg=<workshop>) */
{const q=new URLSearchParams(location.search),wid=q.get("reg");if(wid){let n=0;const t=setInterval(async()=>{n++;if(n>40)return clearInterval(t);
  const f=document.querySelector("#main .fbform");if(!f||typeof SYNC==="undefined"||(LIVE&&!SYNC.sb))return;clearInterval(t);const img=await wspGet(wid);
  if(img&&!f.querySelector(".wsp-pub")){const h=f.querySelector(".fbhead");const el=document.createElement("img");el.src=img;el.alt="Workshop poster";el.className="wsp-pub";if(h)h.after(el);else f.prepend(el)}},500)}}
