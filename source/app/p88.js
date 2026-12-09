/* ---------- Staff and others: are they on the machine yet? (p88; no new SQL) ----------
   Settings → Fingerprint attendance → Staff and others on the machine shows, for each person, whether their number
   is on the machine now (from the machine's list of people the office computer sends: BIO.users) and a line on
   what the office computer last did with names (when it last checked, names waiting, the reason names could not
   be put on the machine, numbers the machine refused; bridge 1.2 reports these in its info: nameerr, refused). */
const BPU={at:0,busy:false,ok:false};
async function bioUsersLoad(force){
 if(typeof LIVE==="undefined"||!LIVE||!SYNC||!SYNC.sb){BIO.users=DB.bioUsers||BIO.users||[];BPU.ok=true;return}
 if(BPU.busy||(!force&&Date.now()-BPU.at<120000))return;BPU.busy=true;BPU.at=Date.now();
 try{const d=iso(TODAY),{data,error}=await SYNC.sb.rpc("dme_bio_get",{p_from:d,p_to:d});if(!error&&data&&!data.error){BIO.users=data.users||[];BPU.ok=true}}catch(e){}
 BPU.busy=false;if(route.v==="settings")render()}
const bpuNorm=s=>String(s||"").replace(/\s+/g," ").trim().toUpperCase();
function bioPersonOnMachine(x){if(!BPU.ok)return null;const U=(BIO.users||[]).filter(u=>String(u.u).trim()===String(x.no).trim());
 if(!U.length)return"no";const want=bpuNorm(bioPersonName(x));return U.some(u=>{const n=bpuNorm(u.n);return n===want||(n.length>=8&&want.startsWith(n))})?"yes":"name"}
/* PGTs the database puts on the machine (as dme_bio_roster: verified, with a number, status Active, Frozen or Maternity Leave) */
function bioRosterPgts(){return(DB.pgts||[]).filter(p=>{if(p.reg!=="Verified"||!/^\d{1,9}$/.test(String(p.bioNo||"").trim()))return false;
 const st=(DB.status||[]).filter(s=>s.pid===p.id).map((s,i)=>({...s,i})).sort((a,b)=>(a.date||"")<(b.date||"")?1:(a.date||"")>(b.date||"")?-1:b.i-a.i)[0];return!st||!st.status||["Active","Frozen","Maternity Leave"].includes(st.status)}).length}
function bioNamesLine(){const s=BIO.st;if(!s||s.error)return"";const keys=(s.keys||[]).filter(k=>!k.off&&k.seen).sort((a,b)=>a.seen<b.seen?1:-1);if(!keys.length)return`<div class="flag" id="biop-state">The office computer has not sent anything yet, so nobody has been put on the machine. Start the bridge on the office computer.</div>`;
 const k=keys[0],i=k.info||{},ago=(Date.now()-new Date(k.seen).getTime())/60000,when=fdt(k.seen);
 const parts=[];let bad=false;
 if(ago>30){bad=true;parts.push(`The office computer last checked the machine on ${when}, over 30 minutes ago. Check that the bridge window is open on the office computer.`)}
 else parts.push(`The office computer last checked the machine on ${when}.`);
 if(!i.version||i.version<"1.1"){bad=true;parts.push("It runs an older bridge that does not put names on the machine: download the new bridge program from the office computer section of this page and restart the bridge.")}
 else if(i.nameerr){bad=true;parts.push(`Names could not be put on the machine: ${esc(i.nameerr)}.`)}
 else if(i.named!=null){const L=((DB.settings.bio||{}).people||[]).filter(x=>!x.off),off=BPU.ok&&i.version<"1.3"?L.filter(x=>bioPersonOnMachine(x)!=="yes"):[];
  parts.push(i.pending?`${i.pending} name${i.pending===1?"":"s"} still waiting.`:off.length?`It says the names were written, but the machine's list does not show ${off.length===1?"one of them":off.length+" of them"} yet.`:"All names are on the machine.");if(off.length)bad=true}
 if(i.roster!=null&&!i.nameerr){const L=((DB.settings.bio||{}).people||[]).filter(x=>!x.off&&/^\d{1,9}$/.test(String(x.no||"").trim())&&String(x.name||"").trim()),pg=bioRosterPgts();
  if(L.length&&i.roster<pg+L.length/2){bad=true;parts.push(`<b>The database gave the office computer ${i.roster} name${i.roster===1?"":"s"}, without the ${L.length} staff and others.</b> The database's list of names for the machine is an older version. Run <b>14_bio_people.sql</b> again in the Supabase SQL editor (safe to run twice). The office computer then puts the staff on the machine in its next round.`)}
  else if(i.named==null&&!i.pending&&i.version>="1.3")parts.push(`Nothing to change on the machine (${i.roster} names from the app).`)}
 if(Array.isArray(i.notkept)&&i.notkept.length){bad=true;parts.push(`The machine answered but did not keep number${i.notkept.length===1?"":"s"} ${i.notkept.map(esc).join(", ")}. It tries again every round. If this stays, make sure nobody has the machine's menu open, then restart the machine.`)}
 if(Array.isArray(i.refused)&&i.refused.length){bad=true;parts.push(`The machine refused number${i.refused.length===1?"":"s"} ${i.refused.map(r=>esc(r[0])).join(", ")} (${esc(String(i.refused[0][1]||""))}).`)}
 if(i.version&&i.version>="1.1"&&i.version<"1.3"){const base=(typeof pubBase==="function"?pubBase():location.origin+location.pathname).replace(/[^/]*$/,"");
  parts.push(`<span class="subt">The office computer runs bridge ${esc(i.version)}. Bridge 1.3 checks that the machine really kept each name, adds new people a second way if needed, and keeps this list up to date. Download the <a href="${esc(base)}dme-bridge.py" download>new bridge program</a>, replace the old file in its folder (the settings file stays), then close and reopen the bridge window.</span>`)}
 return`<div class="${bad?"flag":"subt"}" id="biop-state" style="margin:0">${parts.join(" ")}</div>`}
{const _p=bioPeoplePanel;bioPeoplePanel=function(){let h=_p();const L=(DB.settings&&DB.settings.bio&&DB.settings.bio.people)||[];
 if(typeof LIVE!=="undefined"&&LIVE){bioStatus();bioUsersLoad()}else{BIO.users=DB.bioUsers||BIO.users||[];BPU.ok=true}
 if(L.length){h=h.replace("<th>On the machine</th>","<th>Name on the machine</th><th>On the machine now</th>");
  L.forEach(x=>{const st=x.off?"":bioPersonOnMachine(x),mn=st==="name"?((BIO.users||[]).find(u=>String(u.u).trim()===String(x.no).trim())||{}).n||"":"",pill=st==="yes"?'<span class="pill p-ric">Yes</span>':st==="name"?`<span class="pill p-pause">Yes, under an older name</span><div class="subt">On the machine as: <b class="code">${esc(mn||"(no name)")}</b></div>`:st==="no"?'<span class="pill p-bad">Not yet</span>':st===null?'<span class="subt">checking…</span>':"";const fpl=!x.off&&BFP.ok?`<div class="subt" data-biop-fp="${esc(x.no)}">Fingerprint: ${bfpOf(x.no)>0?"yes ("+bfpOf(x.no)+")":"<b>not yet</b>"}</div>`:"";
   const cell=`<td class="code">${esc(bioPersonName(x))}</td>`,i=h.indexOf(cell);if(i>=0)h=h.slice(0,i+cell.length)+`<td data-biop-on="${esc(x.no)}">${pill}${fpl}</td>`+h.slice(i+cell.length)})}
 const line=L.some(x=>!x.off)?bioNamesLine():"";
 if(line)h=h.replace('</h3>','</h3>'+line);
 if(L.some(x=>!x.off))h=h.replace('<div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="biop-add">','<p class="subt" style="margin:0">The office computer adds new people within its next round (every few minutes). Then enrol each person\'s fingers on the machine under their number.</p><div class="actions" style="justify-content:flex-start"><button class="btn small primary" data-act="biop-add">');
 return h}}
