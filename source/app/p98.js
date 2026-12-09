/* ---------- Fingerprints on the machine (p98; sql/22_bio_fingerprints.sql; bridge 1.5) ----------
   The office computer (bridge 1.5) sends how many fingers each machine number has (never the fingerprints
   themselves), only when the machine's number of fingerprints changes and once a day. dme_bio_fp_get gives the
   counts to staff. Prototype: DB.bioFp {number: fingers}.
   Shown on: Fingerprint machine → Machine (column "Fingerprint", chips "No fingerprint yet" / "Has a fingerprint",
   a "Who" select: PGTs at RIC, not at RIC, each place, staff and others, not in the app), the enrolment list
   (column and "Only those with no fingerprint yet"), the PGT profile (attendance panel) and Staff and others. */
const BFP={at:0,busy:false,ok:false,map:new Map(),when:null,none:false};
UI.zkWh=UI.zkWh||"";
function bfpSet(list,when){const m=new Map();(list||[]).forEach(x=>{const k=String(x.u).trim(),f=+x.f||0;if(!m.has(k)||f>m.get(k))m.set(k,f)});BFP.map=m;BFP.ok=m.size>0;BFP.when=when||null}
async function bfpLoad(force){
 if(typeof LIVE==="undefined"||!LIVE||!SYNC||!SYNC.sb){const o=DB.bioFp||{};bfpSet(Object.keys(o).map(u=>({u,f:o[u]})),DB.bioFpAt||null);return}
 if(BFP.busy||(!force&&Date.now()-BFP.at<120000))return;BFP.busy=true;BFP.at=Date.now();let was=BFP.ok+"|"+BFP.map.size+"|"+BFP.when;
 try{const{data,error}=await SYNC.sb.rpc("dme_bio_fp_get");if(error)BFP.none=true;else if(data&&!data.error){BFP.none=false;bfpSet(data.list,data.at)}}catch(e){}
 BFP.busy=false;if(was===BFP.ok+"|"+BFP.map.size+"|"+BFP.when)return;
 const b=document.getElementById("biol-tbl");if(b)b.innerHTML=bioListTable();
 if(["zk","pgt","settings"].includes(route.v))render()}
/* fingers recorded for a machine number: a number, or null when not known (not read yet, or not on the machine) */
function bfpOf(no){if(!BFP.ok)return null;const v=BFP.map.get(String(no==null?"":no).trim());return v==null?null:v}
function bfpPill(no,notOn){const f=bfpOf(no);if(f==null)return notOn&&BFP.ok?'<span class="pill p-bad">No fingerprint yet</span><div class="subt">Not on the machine</div>':'<span class="subt">—</span>';
 return f>0?`<span class="pill p-ric">Yes · ${f} finger${f===1?"":"s"}</span>`:'<span class="pill p-bad">No fingerprint yet</span>'}
const bfpTxt=no=>{const f=bfpOf(no);return f==null?"":f>0?`Yes (${f} finger${f===1?"":"s"})`:"No fingerprint yet"};
function bfpNote(){if(BFP.ok)return BFP.when?`<p class="subt" style="margin:0" id="bfp-when">Fingerprints as the machine had them on ${fdt(BFP.when)}. The office computer reads them again when someone's fingers are enrolled or removed.</p>`:"";
 if(typeof LIVE!=="undefined"&&LIVE)return`<p class="subt" style="margin:0" id="bfp-when">Which numbers have a fingerprint shows here once <b>22_bio_fingerprints.sql</b> has been run and the office computer runs bridge 1.5 or newer.</p>`;return""}

/* ---------- Machine tab: who is each number, and the filters ---------- */
function zkWhere(w){if(!w)return"none";if(w.k==="staff")return"staff";return bioWhereOf(w.p)}
const ZK_WH_FIX=[["","Everyone"],["ric","PGTs at RIC"],["out","PGTs not at RIC"],["staff","Staff and others"],["none","Not in the app"]];
function zkWhOk(r){const w=UI.zkWh;if(!w)return true;if(w==="ric")return r.wh==="At RIC";if(w==="out")return r.wh!=="At RIC"&&r.wh!=="staff"&&r.wh!=="none";return r.wh===w}
function zkWhSel(rows){const L=[...new Set(rows.map(r=>r.wh))].filter(x=>!["At RIC","staff","none"].includes(x)).sort();
 return`<select id="zk-wh" aria-label="Who" style="max-width:240px">${ZK_WH_FIX.map(([k,l])=>`<option value="${k}" ${UI.zkWh===k?"selected":""}>${l}</option>`).join("")}${L.map(x=>`<option value="${esc(x)}" ${UI.zkWh===x?"selected":""}>${esc(x)}</option>`).join("")}</select>`}
document.addEventListener("change",e=>{const t=e.target;if(t&&t.id==="zk-wh"){UI.zkWh=t.value;render()}});

/* ---------- views that load the counts ---------- */
{const _v=vZk;vZk=function(){bfpLoad();return _v.apply(this,arguments)}}
{const _s=sheetBioList;sheetBioList=function(){bfpLoad();return _s.apply(this,arguments)}}
{const _p=bioProfileHtml;bioProfileHtml=function(p){if(p&&p.bioNo)bfpLoad();return _p.apply(this,arguments)}}
