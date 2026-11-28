
/* =====================================================================
   P63 · DME&T LOGO, HOME LINK, "AT RIC NOW", DASHBOARD ARRANGED PER PERSON
   1. Logo: the DME&T emblem (source/img/dmet-emblem.png, cut from the
      approved logo in source/brand/) sits in the top bar beside the RIC
      logo; the round seal is on the sign-in screen; printed papers keep
      the RIC logo on the left and add the DME&T emblem on the right.
   2. Tapping the logos or "DME&T Office" opens the dashboard.
   3. Dashboard block "At RIC now": observers and rotating trainees here
      today, and applications waiting (observership, PGT registrations,
      rotation registrations).
   4. The dashboard's blocks and cards can be put in any order or hidden.
      Saved for the signed-in person (collection "uprefs", one record
      each), so it follows them to any phone or computer. Viewers, who
      cannot save records, keep it on their device.
   ===================================================================== */
/* one copy of each picture in the page: the emblem is on the start-up screen, the seal in the top bar */
const DMET_EMBLEM=(document.querySelector("#splash .sp-logo")||{}).src||"",DMET_SEAL=(document.querySelector(".appbar img.dmet-logo")||{}).src||"";
const DMET_IMG=new Image();if(DMET_EMBLEM)DMET_IMG.src=DMET_EMBLEM;

/* ---------- 1. logo in printed papers ---------- */
function dmetPdfLogo(doc,x,y,h){try{if(!/^data:image\/png/.test(DMET_EMBLEM))return;const w=h*0.804;doc.addImage(DMET_EMBLEM,"PNG",x+(h-w)/2,y,w,h)}catch(e){}}

/* form and sheet headers: RIC logo, then the DME&T emblem */
function dmetHeadLogos(){const r=(document.querySelector('img[alt="RIC logo"]')||{}).src||"";return`<span class="fh-logos">${r?`<img class="fh-ric" src="${r}" alt="">`:""}<img class="fh-dmet" src="${DMET_EMBLEM}" alt=""></span>`}

/* ---------- 2. home link ---------- */
document.addEventListener("click",e=>{const t=e.target.closest(".appbar [data-go-home],.appbar .t h1");if(!t)return;e.preventDefault();if(document.body.classList.contains("navopen"))document.body.classList.remove("navopen");if(route.v==="overview"&&!route.id){scrollTo({top:0,behavior:"smooth"});return}location.hash="#overview"});
document.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches&&e.target.matches(".appbar [data-go-home],.appbar .t h1")){e.preventDefault();e.target.click()}});
function dmetBrandMarks(){document.querySelectorAll(".appbar [data-go-home],.appbar .t h1").forEach(el=>{if(el.dataset.home)return;el.dataset.home="1";el.setAttribute("role","link");el.tabIndex=0;el.title="Dashboard"})}
setTimeout(dmetBrandMarks,0);

/* the seal on the sign-in screen */
{const _l=loginScreen;loginScreen=function(){const r=_l.apply(this,arguments);const c=document.querySelector("#main .solo-card");if(c&&!c.querySelector(".dmet-seal"))c.insertAdjacentHTML("afterbegin",`<img class="dmet-seal" src="${DMET_SEAL}" alt="Department of Medical Education and Training, Rawalpindi Institute of Cardiology">`);return r}}

/* ---------- 3. "At RIC now" ---------- */
function atRicBlock(){const can=k=>typeof canSee!=="function"||canSee(k);const t=iso(TODAY),tiles=[];
 if(can("observers")&&typeof obsList==="function"){const L=obsList(),cur=L.filter(v=>obsStage(v)==="Current"),here=cur.filter(v=>v.att&&v.att[t]&&v.att[t].s==="P").length;
  const wait={Applied:0,"Challan issued":0,"To forward":0,"With the MS":0};L.forEach(v=>{const s=obsStage(v);if(s in wait)wait[s]++});const nw=Object.values(wait).reduce((a,b)=>a+b,0);
  tiles.push(`<a class="kpi" href="#observers" data-go-filter="observers:Current"><span class="n">${cur.length}</span><span class="l">Observers at RIC now</span><span class="sub">${here} marked present today</span></a>`);
  tiles.push(`<a class="kpi ${nw?"attn":""}" href="#observers" data-go-filter="observers:${Object.keys(wait).find(k=>wait[k])||"Applied"}"><span class="n">${nw}</span><span class="l">Observership applications waiting</span><span class="sub">${[["Applied","HOD signature"],["Challan issued","fee"],["To forward","to send to the MS"],["With the MS","office order"]].filter(([k])=>wait[k]).map(([k,l])=>`${wait[k]} ${l}`).join(" · ")||"none"}</span></a>`)}
 if(can("rotating")&&typeof rotOnly==="function"){const R=rotOnly(),cur=R.filter(v=>rotState(v)==="Current"),here=cur.filter(v=>v.att&&v.att[t]&&v.att[t].s==="P").length,nr=R.filter(rotNew).length;
  tiles.push(`<a class="kpi" href="#rotating"><span class="n">${cur.length}</span><span class="l">Rotating trainees at RIC now</span><span class="sub">${here} marked present today</span></a>`);
  tiles.push(`<a class="kpi ${nr?"attn":""}" href="#rotating"><span class="n">${nr}</span><span class="l">Rotation registrations waiting</span><span class="sub">submitted online, not yet checked</span></a>`)}
 if(can("verify")){const p=DB.pgts.filter(x=>x.reg==="Pending").length;tiles.push(`<a class="kpi ${p?"attn":""}" href="#verify"><span class="n">${p}</span><span class="l">PGT registrations waiting</span><span class="sub">to verify</span></a>`)}
 return tiles.length?`<div class="atric"><h3 class="sech2">At RIC now and waiting</h3><div class="kpis">${tiles.join("")}</div></div>`:""}

/* ---------- 4. dashboard arrangement, per person ---------- */
if(typeof ARR_COLLS!=="undefined"&&!ARR_COLLS.includes("uprefs"))ARR_COLLS.push("uprefs");
const DASH_BLOCKS=[["upnext","Coming up"],["atric","At RIC now and waiting"],["kpis","Key numbers"],["attention","Needs attention"],["lists","Cards (tasks, workshops, exams and more)"],["checks","PGT records that need checking"]];
const dashWho=()=>String((typeof LIVE!=="undefined"&&LIVE&&SYNC&&SYNC.email)||ME||"me").toLowerCase();
const DASH_LK="dme-dash-layout";
function dashGet(){const who=dashWho();let r=null;try{r=(DB.uprefs||[]).find(x=>x.who===who)}catch(e){}
 if(!r){const loc=lsGet(DASH_LK,{})[who];if(loc)return loc;const old=(typeof prefs==="function"&&prefs().dash)||[];return{order:[],hide:old.slice(),cards:{order:[],hide:[]}}}
 return r.dash||{order:[],hide:[],cards:{order:[],hide:[]}}}
function dashSave(d){const who=dashWho();
 if(typeof isViewer==="function"&&isViewer()){const all=lsGet(DASH_LK,{});all[who]=d;lsSet(DASH_LK,all);return}
 DB.uprefs=DB.uprefs||[];let r=DB.uprefs.find(x=>x.who===who);if(!r){r={id:uid("UP"),who};DB.uprefs.push(r)}r.dash=d;r.at=new Date().toISOString();
 /* the old per-device dashboard choice is now part of this */
 try{if(typeof prefSet==="function"&&(prefs().dash||[]).length)prefSet("dash",[])}catch(e){}
 persist()}
/* the blocks of the rendered dashboard, by key */
function dashBlocks(main){const m={};[...main.children].forEach(el=>{let k=null;
  if(el.classList.contains("upnext")||el.querySelector(":scope>.upnext"))k="upnext";else if(el.classList.contains("atric"))k="atric";else if(el.classList.contains("kpis"))k="kpis";
  else if(el.querySelector(":scope>h3.sech"))k="attention";else if(el.classList.contains("ogrid"))k="lists";else if(el.id==="checks")k="checks";if(k&&!m[k])m[k]=el});return m}
/* a card is known by where it links (titles like "Nov 2026 and Dec 2026" change each month) */
const cardTitle=c=>{const h=c.querySelector("header h3");return h?h.childNodes[0].textContent.trim():""};
const cardKey=c=>{const a=c.querySelector("header a[href]");return((a&&a.getAttribute("href"))||"")+"|"+cardTitle(c).replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{4}/g,"(month)").replace(/\d+/g,"#")};
function dashArrange(){if(route.v!=="overview")return;const main=document.getElementById("main");if(!main||main.querySelector(":scope>[data-blk]"))return;
 const d=dashGet(),B=dashBlocks(main),keys=Object.keys(B);if(!keys.length)return;
 /* hidden blocks; the old CSS switches are cleared so only this applies */
 ["upnext","kpis","attention","lists","checks"].forEach(k=>document.documentElement.classList.remove("hide-"+k));
 keys.forEach(k=>{B[k].hidden=(d.hide||[]).includes(k);B[k].dataset.blk=k});
 const order=[...(d.order||[]).filter(k=>B[k]),...DASH_BLOCKS.map(x=>x[0]).filter(k=>B[k]&&!(d.order||[]).includes(k))];
 const first=keys.map(k=>B[k]).sort((a,b)=>[...main.children].indexOf(a)-[...main.children].indexOf(b))[0];const anchor=document.createComment("dash");first.before(anchor);
 let at=anchor;order.forEach(k=>{at.after(B[k]);at=B[k]});anchor.remove();
 /* cards inside the grid */
 const g=B.lists;if(g){const C=[...g.querySelectorAll(":scope>.ocard")];const co=(d.cards&&d.cards.order)||[],ch=(d.cards&&d.cards.hide)||[];
  C.sort((a,b)=>{const ia=co.indexOf(cardKey(a)),ib=co.indexOf(cardKey(b));return(ia<0?999:ia)-(ib<0?999:ib)}).forEach(c=>{c.hidden=ch.includes(cardKey(c));g.append(c)})}
 const act=main.querySelector(".head .actions");if(act&&!act.querySelector('[data-act="dash-arrange"]'))act.insertAdjacentHTML("afterbegin",`<button class="btn small" data-act="dash-arrange">Arrange dashboard</button>`)}
function dashSheet(){const d=dashGet(),main=document.getElementById("main"),B=dashBlocks(main);
 const present=DASH_BLOCKS.filter(([k])=>B[k]);const order=[...(d.order||[]).filter(k=>present.some(p=>p[0]===k)),...present.map(p=>p[0]).filter(k=>!(d.order||[]).includes(k))];
 const cards=B.lists?[...B.lists.querySelectorAll(":scope>.ocard")].map(c=>[cardKey(c),cardTitle(c)]).filter(x=>x[0]):[];
 const row=(k,l,grp,hid)=>`<li class="arr-row" data-k="${esc(k)}" data-grp="${grp}"><label class="check2"><input type="checkbox" ${hid?"":"checked"}> ${esc(l)}</label><span class="arr-btns"><button type="button" class="btn small" data-arr="up" aria-label="Move up">↑</button><button type="button" class="btn small" data-arr="down" aria-label="Move down">↓</button></span></li>`;
 openSheet("Arrange dashboard",`<p class="subt" style="margin:0">Tick what to show and use the arrows to change the order. This is saved for you (${esc(dashWho())}) and follows you to any phone or computer.</p>
  <div class="f"><span class="lbl" style="font-weight:600">Blocks, top to bottom</span><ol class="arr-list" id="arr-b">${order.map(k=>row(k,(DASH_BLOCKS.find(x=>x[0]===k)||[k,k])[1],"b",(d.hide||[]).includes(k))).join("")}</ol></div>
  ${cards.length?`<div class="f"><span class="lbl" style="font-weight:600">Cards, in reading order</span><ol class="arr-list" id="arr-c">${cards.map(([k,l])=>row(k,l,"c",((d.cards&&d.cards.hide)||[]).includes(k))).join("")}</ol></div>`:""}
  <button type="button" class="btn link" data-act="dash-reset" style="justify-self:start">Back to the usual layout</button>`,()=>{
  const read=id=>[...document.querySelectorAll(`#${id} .arr-row`)].map(li=>({k:li.dataset.k,show:li.querySelector("input").checked}));const b=read("arr-b"),c=read("arr-c");
  dashSave({order:b.map(x=>x.k),hide:b.filter(x=>!x.show).map(x=>x.k),cards:{order:c.map(x=>x.k),hide:c.filter(x=>!x.show).map(x=>x.k)}});toast("Dashboard saved for you");return true},"Save")}
document.addEventListener("click",e=>{const a=e.target.closest('[data-act="dash-arrange"],[data-act="dash-reset"],[data-arr]');if(!a)return;
 if(a.dataset.act==="dash-arrange")return dashSheet();
 if(a.dataset.act==="dash-reset"){dashSave({order:[],hide:[],cards:{order:[],hide:[]}});closeSheet();toast("Usual layout restored");render();return}
 const li=a.closest(".arr-row");if(!li)return;if(a.dataset.arr==="up"&&li.previousElementSibling)li.previousElementSibling.before(li);if(a.dataset.arr==="down"&&li.nextElementSibling)li.nextElementSibling.after(li);a.focus()});
if(typeof VIEW_ACTS!=="undefined")["dash-arrange","dash-reset"].forEach(k=>VIEW_ACTS.add(k));

/* the dashboard: "At RIC now" after the key numbers, then the saved arrangement */
{const _o=vOverview;vOverview=function(){let h=_o();const blk=atRicBlock();if(blk)h=h.replace('<div class="ogrid">',blk+'<div class="ogrid">');setTimeout(()=>{dashArrange();dmetBrandMarks()},0);return h}}
/* the preferences sheet: the dashboard choice moved to "Arrange dashboard" */
{const _p=prefsSheet;prefsSheet=function(){_p();const box=document.querySelector("#sheetform [data-dash]");const f=box&&box.closest(".f");if(f)f.innerHTML=`<span class="lbl" style="font-weight:600">Dashboard</span><span class="subt">Choose and order the dashboard blocks and cards for yourself with "Arrange dashboard" on the dashboard.</span><button type="button" class="btn small" data-act="dash-arrange-go" style="justify-self:start">Arrange dashboard</button>`}}
document.addEventListener("click",e=>{if(!e.target.closest('[data-act="dash-arrange-go"]'))return;closeSheet();location.hash="#overview";setTimeout(dashSheet,250)});

if(!document.getElementById("dmet-css"))document.head.insertAdjacentHTML("beforeend",`<style id="dmet-css">
.appbar img.dmet-logo{width:46px;height:46px;border-radius:50%;background:#fff;padding:1px;object-fit:contain}
.appbar [data-go-home],.appbar .t h1{cursor:pointer}
@media(max-width:640px){.appbar img.dmet-logo{display:block;width:40px;height:40px}.appbar img.ric-logo{display:none}}
.fh-logos{display:flex;gap:8px;align-items:center;flex:none}.fbhead .fh-logos img{object-fit:contain;flex:none}.fbhead img.fh-dmet{border-radius:0;background:none;padding:0;box-shadow:none;width:auto;height:58px}
.cert .logos{display:flex;gap:30px;align-items:center;justify-content:center}.cert .logo.dmet{width:auto;height:147px}
.kio-h img.kio-dmet{width:auto;border-radius:0;background:none;padding:0;box-shadow:none}
.solo-card .dmet-seal{display:block;width:150px;height:auto;margin:0 auto 10px}
.atric{display:grid;gap:8px}.sech2{margin:0;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.arr-list{list-style:none;margin:0;padding:0;display:grid;gap:4px}.arr-row{display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:var(--sunk)}
.arr-btns{display:flex;gap:4px}#main>[hidden],#main .ocard[hidden]{display:none!important}
</style>`);
