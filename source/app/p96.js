/* ---------- Office computers: delete one, download its settings file again (p96; sql/21_bio_key_manage.sql) ----------
   Fingerprint machine → Office computer. Each computer row (Admins):
   - "Settings file" opens what the computer was set up with (name, machine IP, port, how often, made by and when,
     last sent, last asked, bridge version) and "Download the settings file again". The app keeps only a scrambled
     copy of the key, so the file comes with a new key; the old file keeps working until the office computer first
     uses the new one, then it is switched off by itself (dme_bio_key_again, trigger dme_bio_key_swap).
   - "Delete" on a computer that is switched off (dme_bio_key_del; punches it sent stay).
   The settings written in a file (no key) are kept on the computer's record (dme_bio_key_conf) when a file is made.
   Until 21 is run: the buttons say to run it. */
const BKM={keys:null,at:0,busy:false,miss:false};
async function bkmLoad(force){if(!LIVE||!SYNC||!SYNC.sb||!isAdmin()||BKM.busy)return;if(!force&&BKM.at&&Date.now()-BKM.at<60000)return;
 BKM.busy=true;BKM.at=Date.now();try{const{data,error}=await SYNC.sb.rpc("dme_bio_keys");const was=JSON.stringify([BKM.keys,BKM.miss]);
  if(error){BKM.miss=/dme_bio_keys|PGRST202|404|not find|does not exist/i.test(error.message||error.code||"");BKM.keys=null}
  else if(data&&!data.error){BKM.keys=data.keys||[];BKM.miss=false}
  if(was!==JSON.stringify([BKM.keys,BKM.miss])&&/^#(zk|settings)/.test(location.hash||"")&&!document.querySelector("#overlay .sheet"))render()}
 catch(e){}finally{BKM.busy=false}}
const bkmOf=id=>(BKM.keys||[]).find(x=>String(x.id)===String(id))||null;
const bkmUsed=x=>!!(x&&(x.seen||x.ask));
function bkmConf(k){const x=bkmOf(k.id)||{},c=x.conf||{},i=k.info||{};return{ip:c.ip||i.ip||"",port:c.port||4370,minutes:c.minutes||5,clock:c.clock!==false,at:c.at||"",by:c.by||""}}
function bioKeyNote(k){if(!LIVE)return"";bkmLoad();const x=bkmOf(k.id);const out=[];
 if(x&&x.replaces&&!bkmUsed(x)&&!k.off)out.push(`New settings file made ${fdt(x.created)}: waiting for the office computer to use it. Until then the computer it replaces keeps sending.`);
 const nw=(BKM.keys||[]).find(y=>String(y.replaces)===String(k.id)&&!y.off&&!bkmUsed(y));
 if(nw&&!k.off)out.push(`A new settings file was made for this computer on ${fdt(nw.created)}. This one stops when the new file is first used.`);
 if(x&&x.replaces&&bkmUsed(x))out.push("Set up with a newer settings file.");
 const c=bkmConf(k);if(isAdmin()&&c.ip)out.push(`Machine ${esc(c.ip)}${c.port!==4370?":"+c.port:""} · every ${c.minutes} min`);
 return out.map(t=>`<div class="subt bkm-note">${t}</div>`).join("")}
function bioKeyActs(k){if(!isAdmin())return"";
 if(k.off)return`<button class="btn small danger" data-act="bkm-del" data-id="${k.id}">Delete</button>`;
 return`<div class="bkm-acts"><button class="btn small" data-act="bkm-open" data-id="${k.id}">Settings file</button><button class="btn small" data-act="biok-off" data-id="${k.id}">Switch off</button></div>`}
function bkmBase(){return(typeof pubBase==="function"?pubBase():location.origin+location.pathname).replace(/[^/]*$/,"").replace(/\?.*$/,"")}
function bkmFile(key,label,c){return{device_ip:c.ip,device_port:+c.port||4370,device_password:0,app_url:SUPA.url,app_key:SUPA.anonKey,bridge_key:key,every_minutes:+c.minutes||5,sync_clock:c.clock!==false,label}}
async function bkmSaveConf(id,c){try{await SYNC.sb.rpc("dme_bio_key_conf",{p_id:+id,p_conf:{ip:c.ip,port:+c.port||4370,minutes:+c.minutes||5,clock:c.clock!==false}})}catch(e){}}
function sheetBkm(id){const s=BIO.st,k=s&&!s.error?(s.keys||[]).find(x=>String(x.id)===String(id)):null;if(!k){toast("Not found");return}
 const x=bkmOf(id)||{},c=bkmConf(k),i=k.info||{},base=bkmBase();
 const row=(a,b)=>`<tr><th style="width:42%">${a}</th><td>${b}</td></tr>`;
 openSheet("Office computer: settings file",`<div class="tblwrap"><table class="bkm-tbl"><tbody>
  ${row("Name",esc(k.label||""))}${row("Machine IP address",c.ip?esc(c.ip):'<span class="subt">not known</span>')}${row("Port",c.port)}${row("Reads the machine every",c.minutes+" minutes")}${row("Sets the machine's clock",c.clock?"Yes":"No")}
  ${row("Made",`${fdt(k.created)}${k.by?" by "+esc(k.by):""}`)}${row("Last sent punches",k.seen?fdt(k.seen):"never")}${row("Last asked for requests",x.ask?fdt(x.ask):"never")}${row("Bridge version",esc(i.version||x.ver||"")||"—")}${i.pc&&i.pc!==k.label?row("Name in its file",esc(i.pc)):""}
 </tbody></table></div>
 <div class="flag info" style="margin:0;display:grid;gap:6px"><b>Download the settings file again</b>
  <span>For safety the app does not keep the office computer's secret key, so the new file comes with a new key and the same settings. The office computer keeps sending with its old file until the new file is put in its place; then the old one stops by itself.</span></div>
 <div class="formgrid3"><label class="f">Machine IP address<input name="ip" value="${esc(c.ip)}" placeholder="e.g. 192.168.1.201" inputmode="decimal"></label><label class="f">Port<input name="port" type="number" min="1" max="65535" value="${esc(c.port)}"></label><label class="f">Every (minutes)<input name="minutes" type="number" min="1" max="60" value="${esc(c.minutes)}"></label></div>
 ${BKM.miss?'<div class="flag" style="margin:0">Run <b>21_bio_key_manage.sql</b> in Supabase first.</div>':""}
 <p class="subt" style="margin:0">The other two files, if the office computer needs them again: <a class="btn small" href="${esc(base)}dme-bridge.py" download>Bridge program</a> <a class="btn small" href="${esc(base)}dme-bridge-start.bat" download>Start file</a></p>`,
 ()=>{const ip=String(fv("ip")||"").trim(),port=+fv("port")||4370,minutes=Math.min(60,Math.max(1,+fv("minutes")||5));
  if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){toast("Enter the machine's IP address, e.g. 192.168.1.201");return false}
  bkmAgain(k,{ip,port,minutes,clock:c.clock});return false},"Download the settings file again")}
async function bkmAgain(k,c){if(!SYNC||!SYNC.sb)return;const{data,error}=await SYNC.sb.rpc("dme_bio_key_again",{p_id:+k.id});
 if(error||!data||data.error){if(error&&/dme_bio_key_again|PGRST202|404/i.test(error.message||error.code||"")){BKM.miss=true;toast("Run 21_bio_key_manage.sql in Supabase first")}else toast("Could not make the file: "+(error?error.message:data?data.error:""));return}
 await bkmSaveConf(data.id,c);
 await (DL||BROWSER_DL).save({filename:"dme-bridge.json",data:new Blob([JSON.stringify(bkmFile(data.key,k.label||data.label||"Office computer",c),null,2)],{type:"application/json"})});
 log(`Attendance: new settings file for "${k.label||""}"`,"bio");BIO.st=null;BKM.at=0;bkmLoad(true);if(typeof bioStatus==="function")bioStatus(true);
 openSheet("Settings file downloaded",`<p style="margin:0">On the office computer:</p><ol style="margin:0;padding-left:18px;display:grid;gap:6px">
  <li>Copy the new <b>dme-bridge.json</b> into the bridge folder (e.g. C:\\DME-bridge), replacing the old one.</li>
  <li>Close the bridge window and double-click <b>dme-bridge-start.bat</b>.</li>
  <li>Within a minute the list here shows the new file in use and the old one switched off.</li></ol>
  <p class="subt" style="margin:0">Until then the office computer keeps sending with its old file, so nothing is missed.</p>`,()=>true,"Done")}
/* new computers: keep the settings written in the file (no key) */
document.addEventListener("click",e=>{const b=e.target.closest('[data-act="biok-conf"]');if(!b||!DB||!isAdmin()||!LIVE)return;const k=UI.bioNewKey;
 if(k&&k.id&&k.ip)bkmSaveConf(k.id,{ip:k.ip,port:4370,minutes:5,clock:true}).then(()=>{BKM.at=0;bkmLoad(true)})});
document.addEventListener("click",async e=>{const b=e.target.closest('[data-act^="bkm-"]');if(!b||!DB||!isAdmin())return;const a=b.dataset.act;
 if(a==="bkm-open"){if(!BKM.keys&&!BKM.miss){BKM.at=0;await bkmLoad(true)}sheetBkm(b.dataset.id);return}
 if(a==="bkm-del"){if(b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="Tap again to delete";return}
  const{data,error}=await SYNC.sb.rpc("dme_bio_key_del",{p_id:+b.dataset.id});
  if(error||!data||data.error){toast(error&&/dme_bio_key_del|PGRST202|404/i.test(error.message||error.code||"")?"Run 21_bio_key_manage.sql in Supabase first":data&&data.error==="switch_off_first"?"Switch it off first":"Could not delete it");return}
  log("Attendance: an office computer deleted","bio");toast("Deleted. The punches it sent stay.");BIO.st=null;BKM.at=0;bkmLoad(true);if(typeof bioStatus==="function")bioStatus(true);render()}});
