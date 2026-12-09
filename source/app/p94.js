/* ---------- Fingerprint machine page and the new menu (p94; sql/20_bio_machine_requests.sql, bridge 1.4) ----------
   Page #zk "Fingerprint machine", in the new menu group "Attendance" next to PGT attendance. Tabs (UI.zkTab):
   - machine: the office computer (last round, whether it takes requests), "Check now", machine information
     (people, fingerprints and punches against the machine's capacity, clock, firmware, admins), Admin actions
     (set the clock, restart, clear old punches, start enrolment), the people on the machine with what each number
     is in the app (remove a number the app does not use, give or take admin rights), and the latest requests.
     Requests go to dme_bio_cmd (dme_bio_cmd_add/list/cancel); the office computer (bridge 1.4) asks for them every
     15 seconds. The page asks for news every 3 seconds while a request is waiting, else every 30 seconds.
   - people: Staff and others on the machine (bioPeoplePanel, p77/p88); numbers: Machine numbers, names, start over
     (bioNumPanel, p76/p77); computer: the office computers and their keys (the second half of bioSetPanel).
   These three are no longer in Settings; Settings → Fingerprint attendance keeps the attendance rules and links here.
   Prototype: requests are carried out at once on the made-up machine list (DB.bioUsers, DB.bioCmdLocal). */
UI.zkTab=UI.zkTab||"machine";UI.zkQ=UI.zkQ||"";UI.zkF=UI.zkF||"all";
const ZK={list:[],info:null,asks:[],at:0,busy:false,missing:false};
let ZK_IN=false;
const ZK_KIND={check:"Check now",info:"Machine information",time:"Set the clock",restart:"Restart the machine",remove:"Remove from the machine",admin:"Admin rights",clear:"Clear old punches",enrol:"Start enrolment"};
const ZK_FINGERS=[[6,"Right index finger"],[7,"Right middle finger"],[5,"Right thumb"],[1,"Left index finger"],[2,"Left middle finger"],[0,"Left thumb"],[8,"Right ring finger"],[3,"Left ring finger"],[9,"Right little finger"],[4,"Left little finger"]];
async function zkLoad(force){
 if(typeof LIVE==="undefined"||!LIVE||!SYNC||!SYNC.sb){const L=DB.bioCmdLocal||[];ZK.list=L.slice().reverse().slice(0,40);const i=L.filter(c=>c.kind==="info"&&c.status==="done").pop();ZK.info=i?{at:i.done,result:i.result}:null;ZK.asks=[{label:"Prototype",ask:new Date().toISOString(),ver:"1.4"}];return}
 if(ZK.busy||(!force&&Date.now()-ZK.at<25000))return;ZK.busy=true;ZK.at=Date.now();
 try{const{data,error}=await SYNC.sb.rpc("dme_bio_cmd_list");if(error){ZK.missing=/dme_bio_cmd_list|PGRST202|does not exist/i.test(error.message||error.code||"")}else if(data&&!data.error){ZK.missing=false;ZK.list=data.list||[];ZK.info=data.info||null;ZK.asks=data.asks||[]}}catch(e){}
 ZK.busy=false;if(route.v==="zk")render()}
const zkWaiting=()=>ZK.list.some(c=>c.status==="wait"||c.status==="run");
setInterval(()=>{if(typeof route==="undefined"||route.v!=="zk"||!DB)return;if(zkWaiting()&&Date.now()-ZK.at>2500)zkLoad(true);else if(Date.now()-ZK.at>30000)zkLoad(true)},1000);
/* who a machine number is in the app */
function zkWho(no){no=String(no).trim();const p=DB.pgts.find(x=>String(x.bioNo||"").trim()===no);if(p){const c=CUR.get(p.id)||{};return{k:"pgt",p,t:`Dr. ${p.name}`,s:p.spec+(p.reg!=="Verified"?" · not verified":c.active===false?" · not in training":""),use:p.reg==="Verified"&&c.active!==false}}
 const x=((DB.settings.bio||{}).people||[]).find(y=>String(y.no).trim()===no);if(x)return{k:"staff",x,t:x.name,s:(x.role||"Staff")+(x.off?" · switched off":""),use:!x.off};return null}
function zkAdd(kind,arg){arg=arg||{};
 if(typeof LIVE==="undefined"||!LIVE){const L=DB.bioCmdLocal=DB.bioCmdLocal||[],U=DB.bioUsers=DB.bioUsers||[],A=DB.bioAdmins=DB.bioAdmins||[];const now=new Date().toISOString();let ok=true,res={};const no=String(arg.no||"");
  if(kind==="info")res={users:U.length,users_cap:3000,fingers:U.length*2,fingers_cap:3000,records:(DB.bioLocal||[]).length,rec_cap:100000,firmware:"Ver 6.60 (prototype)",serial:"PROTOTYPE",clock:now.slice(0,19).replace("T"," "),drift:0,admins:A.slice(),namelen:24};
  else if(kind==="remove"){const w=zkWho(no);if(w&&w.use){ok=false;res={why:`number ${no} is still given to someone in the app: take it off them first`}}else if(!U.some(u=>String(u.u)===no)){ok=false;res={why:`number ${no} is not on the machine`}}else{DB.bioUsers=U.filter(u=>String(u.u)!==no);res={no}}}
  else if(kind==="admin"){if(!arg.on&&A.length<=1&&A.includes(no)){ok=false;res={why:"this is the only admin on the machine; make someone else admin first, or anyone could open the machine's menu"}}else{DB.bioAdmins=arg.on?[...new Set([...A,no])]:A.filter(a=>a!==no);res={no,on:!!arg.on}}}
  else if(kind==="enrol"&&!U.some(u=>String(u.u)===no)){ok=false;res={why:`number ${no} is not on the machine yet: add the person in the app first`}}
  else if(kind==="clear")res={cleared:(DB.bioLocal||[]).length};
  L.push({id:L.length+1,kind,arg,by:ME,at:now,status:ok?"done":"fail",done:now,result:res});persist();BIO.users=DB.bioUsers;zkLoad(true);render();toast(ok?"Done (prototype)":"Not done: "+res.why);return Promise.resolve(true)}
 return SYNC.sb.rpc("dme_bio_cmd_add",{p_kind:kind,p_arg:arg}).then(({data,error})=>{
  if(error||!data||data.error){const e=error?(error.message||""):data?data.error:"";toast(/PGRST202|dme_bio_cmd_add|does not exist/i.test(e)?"Run 20_bio_machine_requests.sql in Supabase first":e==="not_admin"?"Only an Admin can do this":e==="too_many"?"Too many requests waiting: wait for the office computer":"Could not send the request: "+e);return false}
  log(`Fingerprint machine: ${ZK_KIND[kind]||kind}${arg.no?" "+arg.no:""}${kind==="admin"?(arg.on?" (give)":" (take away)"):""}`,"zk");toast(data.again?"Already asked: waiting for the office computer":"Sent to the office computer");ZK.at=0;zkLoad(true);return true})}
/* the office computer: last round, and whether it takes requests */
function zkComputerLine(){const s=BIO.st,keys=s&&!s.error?(s.keys||[]).filter(k=>!k.off&&k.seen).sort((a,b)=>a.seen<b.seen?1:-1):[];
 const k=keys[0],ask=(ZK.asks||[]).slice().sort((a,b)=>a.ask<b.ask?1:-1)[0],askAgo=ask?(Date.now()-Date.parse(ask.ask))/1000:Infinity,base=(typeof pubBase==="function"?pubBase():location.origin+location.pathname).replace(/[^/]*$/,"");
 const ver=(k&&k.info&&k.info.version)||(ask&&ask.ver)||"";
 if(!LIVE)return`<div class="flag info" style="margin:0">Prototype: requests are carried out at once on a made-up machine.</div>`;
 if(ZK.missing)return`<div class="flag" style="margin:0">Run <b>20_bio_machine_requests.sql</b> in the Supabase SQL editor to send requests to the machine from here.</div>`;
 if(!k&&!ask)return`<div class="flag" style="margin:0">No office computer has sent anything yet. ${isAdmin()?`Set one up under <a href="#zk" data-zk-tab="computer">Office computer</a>.`:"Ask an Admin to set one up."}</div>`;
 const parts=[];if(k)parts.push(`Last full round: <b>${fdt(k.seen)}</b>${k.info&&k.info.stored!=null?` · ${k.info.stored} punches on the machine`:""}.`);
 let bad=false;if(askAgo<90)parts.push(`<span class="pill p-ric">Takes requests</span> asked ${askAgo<20?"just now":Math.round(askAgo)+" s ago"}.`);
 else if(ask){bad=true;parts.push(`The office computer last asked for requests ${ago(ask.ask)}. Check that the bridge window is open on it.`)}
 else{bad=true;parts.push(`The office computer does not take requests yet: it needs bridge 1.4. Download the <a href="${esc(base)}dme-bridge.py" download>new bridge program</a>, replace the old file in its folder (the settings file stays), then close and reopen the bridge window.`)}
 if(ver&&ver<"1.4"&&ask)parts.push(`It runs bridge ${esc(ver)}: download the <a href="${esc(base)}dme-bridge.py" download>new bridge program</a>.`);
 return`<div class="${bad?"flag":"subt"}" id="zk-pc" style="margin:0">${parts.join(" ")}</div>`}
const zkBar=(n,cap)=>{if(n==null||!cap)return esc(n??"—");const p=Math.min(100,Math.round(n*100/cap));return`<b>${n}</b> of ${cap} <span class="subt">(${p}%)</span><div style="height:6px;border-radius:3px;background:var(--line,#ddd);margin-top:4px"><div style="height:6px;border-radius:3px;width:${p}%;background:${p>85?"var(--bad,#b42318)":p>65?"var(--warn,#b7791f)":"var(--ok,#1f7a4d)"}"></div></div>`};
function zkInfoHtml(){const i=ZK.info&&ZK.info.result;if(!i)return`<p class="subt" style="margin:0">No machine information yet. Press <b>Machine information</b>.</p>`;
 return`<div class="kpis small4" id="zk-info"><div class="kpi"><span class="l">People</span><span class="sub">${zkBar(i.users,i.users_cap)}</span></div><div class="kpi"><span class="l">Fingerprints</span><span class="sub">${zkBar(i.fingers,i.fingers_cap)}</span></div><div class="kpi"><span class="l">Punches stored</span><span class="sub">${zkBar(i.records,i.rec_cap)}</span></div><div class="kpi"><span class="l">Clock</span><span class="sub">${esc(i.clock||"—")}${i.drift!=null?`<div class="${Math.abs(i.drift)>120?"d-red":""}">${Math.abs(i.drift)<=60?"right":Math.abs(i.drift)+" s "+(i.drift>0?"fast":"slow")}</div>`:""}</span></div></div>
 <p class="subt" style="margin:0">${[i.name,i.platform,i.firmware,i.serial?"serial "+i.serial:""].filter(Boolean).map(esc).join(" · ")}${zkAdmins()?` · machine admin numbers: ${zkAdmins().length?zkAdmins().map(esc).join(", "):"none (anyone can open the machine's menu)"}`:""} · checked ${fdt(ZK.info.at)}</p>`}
function zkReqTxt(c){const r=c.result||{},a=c.arg||{};let t=ZK_KIND[c.kind]||c.kind;if(a.no)t+=` · number ${a.no}`;if(c.kind==="admin")t+=a.on?" (give)":" (take away)";if(c.kind==="enrol"&&a.finger!=null)t+=` · ${(ZK_FINGERS.find(f=>f[0]===+a.finger)||[0,""])[1].toLowerCase()}`;return t}
function zkResTxt(c){const r=c.result||{};if(c.status==="wait")return"Waiting for the office computer";if(c.status==="run")return c.kind==="enrol"?"The machine is asking for the finger…":"Being done…";
 if(c.status==="fail")return"Not done: "+(r.why||"");if(c.kind==="check")return r.punches!=null?`${r.new||0} new punch${r.new===1?"":"es"}${r.pending?`, ${r.pending} name${r.pending===1?"":"s"} waiting`:""}`:"Done";
 if(c.kind==="clear")return`${r.cleared||0} punches saved in the app and cleared from the machine`;if(c.kind==="time")return r.drift!=null?`Clock set (it was ${Math.abs(r.drift)} s ${r.drift>0?"fast":"slow"})`:"Clock set";if(c.kind==="remove")return`Removed${r.name?" ("+r.name+")":""}`;if(c.kind==="enrol")return"Fingerprint saved";return"Done"}
const zkPill=c=>`<span class="pill ${c.status==="done"?"p-ric":c.status==="fail"?"p-bad":"p-pause"}">${c.status==="done"?"Done":c.status==="fail"?"Not done":c.status==="run"?"Being done":"Waiting"}</span>`;
/* machine admins: from the last machine information, with admin changes done since */
function zkAdmins(){const i=ZK.info;if(!i||!i.result||!Array.isArray(i.result.admins))return null;const A=new Set(i.result.admins.map(String)),at=i.at||"";
 ZK.list.filter(c=>c.kind==="admin"&&c.status==="done"&&(c.done||c.at||"")>=at).sort((a,b)=>(a.done||a.at)<(b.done||b.at)?-1:1).forEach(c=>{const n=String((c.arg||{}).no);if((c.arg||{}).on)A.add(n);else A.delete(n)});return[...A]}
function zkMachineTab(){const can=!isViewer(),adm=isAdmin(),U=(BIO.users||[]).slice(),A=zkAdmins(),q=UI.zkQ.trim().toLowerCase();
 const seen=new Map();U.forEach(u=>{const k=String(u.u).trim();if(!seen.has(k))seen.set(k,u)});
 let rows=[...seen.values()].map(u=>{const w=zkWho(u.u);return{no:String(u.u).trim(),n:u.n||"",w,wh:zkWhere(w),fp:bfpOf(u.u),adm:A?A.includes(String(u.u).trim()):null}}).sort((a,b)=>(+a.no||0)-(+b.no||0));
 const FP=BFP.ok,all=rows;if(!FP&&(UI.zkF==="nofp"||UI.zkF==="fp"))UI.zkF="all";const inWh=rows.filter(zkWhOk);
 const cnt={all:inWh.length,nofp:inWh.filter(r=>r.fp===0).length,fp:inWh.filter(r=>r.fp>0).length,app:inWh.filter(r=>!r.w||!r.w.use).length,adm:inWh.filter(r=>r.adm).length};
 rows=inWh.filter(r=>(UI.zkF==="app"?!r.w||!r.w.use:UI.zkF==="adm"?r.adm:UI.zkF==="nofp"?r.fp===0:UI.zkF==="fp"?r.fp>0:true)&&(!q||(r.no+" "+r.n+" "+(r.w?r.w.t+" "+r.w.s:"")).toLowerCase().includes(q)));
 const last=ZK.list.slice(0,12);
 return`<div class="panel" style="display:grid;gap:10px"><h3 style="margin:0">The machine</h3>${zkComputerLine()}
  ${can?`<div class="actions" style="justify-content:flex-start"><button class="btn primary" data-act="zk-req" data-k="check">Check now</button><button class="btn" data-act="zk-req" data-k="info">Machine information</button></div>
  <p class="subt" style="margin:0">Check now reads new punches and names at once. Without it, the office computer looks at the machine every minute (a very small request) and reads the punches only when there are new ones.</p>`:""}
  ${zkInfoHtml()}</div>
 ${adm?`<div class="panel" style="display:grid;gap:10px" id="zk-acts"><h3 style="margin:0">Do on the machine <span class="subt" style="font-weight:400">· Admins</span></h3>
  <div class="actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn" data-act="zk-enrol">Start enrolment</button><button class="btn" data-act="zk-req" data-k="time">Set the clock</button><button class="btn" data-act="zk-req" data-k="clear" data-arm="Tap again: save every punch, then clear the machine">Clear old punches</button><button class="btn" data-act="zk-req" data-k="restart" data-arm="Tap again to restart the machine">Restart the machine</button></div>
  <ul class="subt" style="margin:0;padding-left:18px;display:grid;gap:2px"><li><b>Start enrolment</b>: the machine asks for the person's finger three times, without anyone opening its menu. Ask them to stand at the machine first. It may not work on every machine; this page will say so.</li><li><b>Clear old punches</b>: every punch is saved in the app first; the machine pauses for a few seconds while it is emptied. Do it when the machine's memory is filling up.</li><li><b>Restart</b>: if the machine hangs. It is back in about a minute.</li></ul></div>`:""}
 <div class="panel flush" id="zk-users"><div class="toolbar" style="flex-wrap:wrap;gap:8px;padding:12px 14px 0"><h3 style="margin:0;flex:1 1 auto">People on the machine · ${all.length}</h3>
  <div class="chips">${[["all","All"],...(FP?[["nofp","No fingerprint yet"],["fp","Has a fingerprint"]]:[]),["app","Not in use in the app"],["adm","Machine admins"]].map(([k,l])=>`<button class="chip" data-zkf="${k}" aria-pressed="${UI.zkF===k}">${l}<span class="c">${k==="adm"&&!A?"?":cnt[k]}</span></button>`).join("")}</div>
  ${U.length?zkWhSel(all):""}<input id="zk-q" type="search" placeholder="Number or name" value="${esc(UI.zkQ)}" aria-label="Search people on the machine" style="max-width:220px"></div>
  ${U.length&&bfpNote()?`<div style="padding:8px 14px 0">${bfpNote()}</div>`:""}
  ${!U.length?`<p class="subt" style="padding:0 14px 12px">The office computer has not sent the machine's list of people yet.</p>`:`<div class="tblwrap"><table><thead><tr><th>No.</th><th>Name on the machine</th><th>In the app</th>${FP?"<th>Fingerprint</th>":""}${A?"<th>Admin</th>":""}${adm?"<th></th>":""}</tr></thead><tbody>
  ${rows.map(r=>`<tr data-zkno="${esc(r.no)}"><td class="code">${esc(r.no)}</td><td class="code">${esc(r.n)}</td><td>${r.w?(r.w.k==="pgt"?`<a href="#pgt-${r.w.p.id}">${esc(r.w.t)}</a>`:esc(r.w.t))+`<div class="subt">${esc(r.w.s)}</div>`:'<span class="subt">Not in the app</span>'}</td>${FP?`<td data-zkfp="${esc(r.no)}">${bfpPill(r.no)}</td>`:""}${A?`<td>${r.adm?'<span class="pill p-pause">Admin</span>':""}</td>`:""}
   ${adm?`<td class="actions">${A?`<button class="btn small" data-act="zk-admin" data-no="${esc(r.no)}" data-on="${r.adm?"":"1"}">${r.adm?"Remove admin":"Make admin"}</button>`:""}${!r.w||!r.w.use?`<button class="btn small danger" data-act="zk-remove" data-no="${esc(r.no)}">Remove</button>`:""}</td>`:""}</tr>`).join("")||`<tr><td colspan="6" class="empty">Nobody here.</td></tr>`}</tbody></table></div>`}
  ${adm&&!A&&U.length?`<p class="subt" style="padding:0 14px 12px;margin:0">Press <b>Machine information</b> to see who is a machine admin and change it.</p>`:""}</div>
 <details class="panel" id="zk-reqs" ${zkWaiting()?"open":""}><summary style="cursor:pointer;font-weight:700">Requests to the machine · ${ZK.list.length}${zkWaiting()?' <span class="pill p-pause">waiting</span>':""}</summary>
  ${last.length?`<div class="tblwrap" style="margin-top:8px"><table><thead><tr><th>When</th><th>Request</th><th>Result</th>${can?"<th></th>":""}</tr></thead><tbody>${last.map(c=>`<tr><td>${fdt(c.at)}<div class="subt">${esc(String(c.by||"").replace(/@.*/,""))}</div></td><td>${esc(zkReqTxt(c))}</td><td>${zkPill(c)}<div class="subt">${esc(zkResTxt(c))}</div></td>${can?`<td>${c.status==="wait"?`<button class="btn small" data-act="zk-cancel" data-id="${c.id}">Cancel</button>`:""}</td>`:""}</tr>`).join("")}</tbody></table></div>`:`<p class="subt">No requests yet.</p>`}</details>`}
/* Settings → Fingerprint attendance keeps the rules; the office computer part moves to this page */
const ZK_PC_H='<h3 style="margin:6px 0 0">The office computer that sends punches</h3>';
function zkSplitSet(){const h=bioSetPanel();let i=h.indexOf(ZK_PC_H);if(i<0)return["",h];const so=h.lastIndexOf('<p class="subt" style="margin:0">Started over on',i);if(so>=0&&i-so<400)i=so;const end=h.lastIndexOf("</div>");return[h.slice(0,i),h.slice(i,end)]}
{const _b=bioSetPanel;bioSetPanel=function(){const h=_b();if(ZK_IN)return h;const i=h.indexOf(ZK_PC_H);if(i<0)return h;let j=i;const so=h.lastIndexOf('<p class="subt" style="margin:0">Started over on',i);if(so>=0&&i-so<400)j=so;
 return h.slice(0,j)+`<p class="flag info" style="margin:0" id="set-bio-zk">The fingerprint machine itself (the office computer, machine numbers and names, staff on the machine, start over, requests to the machine) is on the <a href="#zk">Fingerprint machine</a> page.</p></div>`}}
{const _n=bioNumPanel;bioNumPanel=function(){return ZK_IN?_n.apply(this,arguments):""}}
{const _p=bioPeoplePanel;bioPeoplePanel=function(){return ZK_IN?_p.apply(this,arguments):""}}
{const g=ST_GROUPS.find(x=>x[0]==="bio");if(g){g[1]="Fingerprint attendance";g[2]="Attendance rules: late, leaving early, duty hours, off days. The machine itself is on the Fingerprint machine page.";g[3]=g[3].filter(x=>x!=="set-bionum"&&x!=="set-biopeople")}}
function vZk(){if(typeof LIVE!=="undefined"&&LIVE){bioStatus();bioUsersLoad();zkLoad()}else{BIO.users=DB.bioUsers||BIO.users||[];BPU.ok=true;zkLoad()}
 const T=[["machine","Machine"],["people","Staff and others"],["numbers","Numbers and names"],["computer","Office computer"]];if(!T.some(t=>t[0]===UI.zkTab))UI.zkTab="machine";
 let body="";ZK_IN=true;try{
  if(UI.zkTab==="machine")body=zkMachineTab();
  else if(UI.zkTab==="people")body=bioPeoplePanel();
  else if(UI.zkTab==="numbers")body=bioNumPanel();
  else{const[,pc]=zkSplitSet();body=`<div class="panel" id="set-bio" style="display:grid;gap:12px">${pc||'<p class="subt">Works in the live app.</p>'}</div>`}
 }finally{ZK_IN=false}
 return`<div class="head"><div><h2>Fingerprint machine</h2><p>The ZKTeco machine in the DME&T office, through the office computer. Attendance rules are in <a href="#settings" data-zk-set="1">Settings</a>; attendance itself on <a href="#bio">PGT attendance</a>.</p></div></div>
 <div class="chips" role="tablist" id="zk-tabs" style="margin-bottom:12px">${T.map(([k,l])=>`<button class="chip" role="tab" data-zktab="${k}" aria-pressed="${UI.zkTab===k}">${l}</button>`).join("")}</div>
 <div style="display:grid;gap:14px;grid-template-columns:minmax(0,1fr)">${body}</div>`}
function sheetZkEnrol(no){const U=(BIO.users||[]).slice().sort((a,b)=>(+a.u||0)-(+b.u||0));
 openSheet("Start enrolment",`<p style="margin:0">The machine will ask for the finger three times. Ask the person to stand at the machine before you press Start; the office computer passes the request on within 15 seconds.</p>
  <label class="f">Machine number<input name="no" inputmode="numeric" list="zk-nos" value="${esc(no||"")}" required><datalist id="zk-nos">${U.map(u=>`<option value="${esc(u.u)}">${esc(u.n||"")}</option>`).join("")}</datalist></label>
  <label class="f">Finger<select name="finger">${ZK_FINGERS.map(([v,l])=>`<option value="${v}">${l}</option>`).join("")}</select></label>
  <p class="subt" style="margin:0">The number must already be on the machine (PGTs get theirs from Numbers and names; staff from Staff and others).</p>`,()=>{const n=String(fv("no")).trim();if(!/^\d{1,9}$/.test(n)){toast("Enter the machine number");return false}zkAdd("enrol",{no:n,finger:+fv("finger")||0});return true},"Start")}
document.addEventListener("click",e=>{const b=e.target.closest("[data-zktab],[data-zkf],[data-zk-tab],[data-zk-set],[data-act^='zk-']");if(!b||!DB)return;
 if(b.dataset.zktab){UI.zkTab=b.dataset.zktab;return render()}
 if(b.dataset.zkf){UI.zkF=b.dataset.zkf;return render()}
 if(b.dataset.zkTab){e.preventDefault();UI.zkTab=b.dataset.zkTab;if(route.v==="zk")render();else location.hash="#zk";return}
 if(b.dataset.zkSet){UI.setTab="bio";try{localStorage.setItem("dme-set-tab","bio")}catch(x){}return}
 const a=b.dataset.act;if(isViewer())return;e.preventDefault();
 if(a==="zk-req"){if(b.dataset.arm&&!RM_ARM(b,b.dataset.arm))return;return zkAdd(b.dataset.k)}
 if(a==="zk-enrol")return sheetZkEnrol();
 if(a==="zk-remove"){if(!RM_ARM(b,"Tap again to remove "+b.dataset.no))return;return zkAdd("remove",{no:b.dataset.no})}
 if(a==="zk-admin"){if(!b.dataset.on&&!RM_ARM(b,"Tap again"))return;return zkAdd("admin",{no:b.dataset.no,on:!!b.dataset.on})}
 if(a==="zk-cancel"){if(!LIVE)return;SYNC.sb.rpc("dme_bio_cmd_cancel",{p_id:+b.dataset.id}).then(({data})=>{toast(data&&data.ok?"Cancelled":"Already picked up by the office computer");zkLoad(true)})}});
document.addEventListener("input",e=>{if(e.target.id==="zk-q"){UI.zkQ=e.target.value;const pos=e.target.selectionStart;render();const q=document.getElementById("zk-q");if(q){q.focus();try{q.setSelectionRange(pos,pos)}catch(x){}}}});
/* links elsewhere that pointed to Settings for the machine now open this page */
{const _l=bioStatus;bioStatus=async function(){const t=BIO.stAt,r=await _l.apply(this,arguments);if(BIO.stAt!==t&&route.v==="zk")render();return r}}
{const _u=bioUsersLoad;bioUsersLoad=async function(){const t=BPU.at,r=await _u.apply(this,arguments);if(BPU.at!==t&&route.v==="zk")render();return r}}

/* ---------- the menu: shorter groups (agreed with the Director, Dec 2026) ---------- */
{const L=new Map(NAVG.map(n=>[n[1],n[2]]));L.set("zk","Fingerprint machine");
 const want=[["","overview"],["","tasks"],["","messages"],["","search"],
  ["Postgraduate trainees","pgts"],["Postgraduate trainees","verify"],["Postgraduate trainees","datacheck"],["Postgraduate trainees","leaves"],["Postgraduate trainees","status"],["Postgraduate trainees","exits"],
  ["Attendance","bio"],["Attendance","zk"],
  ["Visiting trainees","rotating"],["Visiting trainees","observers"],
  ["Faculty","faculty"],["Faculty","supervisors"],["Faculty","credentials"],
  ["Teaching and assessment","calendar"],["Teaching and assessment","workshops"],["Teaching and assessment","exams"],["Teaching and assessment","expol"],["Teaching and assessment","orientation"],
  ["Quality and accreditation","tfb"],["Quality and accreditation","accr"],["Quality and accreditation","induct"],
  ["Office","lockers"],["Office","settings"],["Office","audit"]];
 const out=want.filter(([,k])=>L.has(k)).map(([g,k])=>[g,k,L.get(k)]),used=new Set(out.map(n=>n[1]));
 NAVG.forEach(n=>{if(!used.has(n[1]))out.push(["Office",n[1],n[2]])});NAVG.splice(0,NAVG.length,...out)}
if(typeof NAV_ICON==="object"&&NAV_ICON&&typeof _ic==="function"){
 NAV_ICON.zk=_ic('<path d="M12 11v3a6 6 0 0 1-1 3.5"/><path d="M8.5 8.5A5 5 0 0 1 17 12v1.5"/><path d="M6 11a6 6 0 0 1 .5-2.4"/><path d="M15 15.5a12 12 0 0 1-1 4"/><path d="M9 13.5a8 8 0 0 1-1.6 4.5"/><path d="M5 5.5A9 9 0 0 1 20.5 11"/>');
 NAV_ICON.bio=_ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>');
 NAV_ICON.expol=_ic('<path d="M12 3.5 21 19.5H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>');
 NAV_ICON.lockers=_ic('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M12 3.5v17"/><path d="M9.5 10v2M14.5 10v2"/>');
 NAV_ICON.tfb=_ic('<path d="M4.5 5.5h15v10h-8l-4 3.5v-3.5h-3z"/><path d="m12 8 .9 1.8 2 .3-1.45 1.4.35 2L12 12.6l-1.8.9.35-2-1.45-1.4 2-.3z"/>');
 NAV_ICON.accr=_ic('<circle cx="12" cy="9" r="5"/><path d="m9 13.5-1.5 7 4.5-2.5 4.5 2.5-1.5-7"/>');
 NAV_ICON.induct=_ic('<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 10h17M3.5 14.5h17M9.5 5v14"/>');
 NAV_ICON.observers=_ic('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>')}
