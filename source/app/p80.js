/* =====================================================================
   V80 · SECOND ADDRESS FOR THE DATABASE (mobile networks that block Supabase)
   net.js (site root) sets window.DME_PROXY: the Cloudflare forwarder
   (source/proxy/worker.js). Every request the app makes to Supabase goes
   through netFetch: Supabase directly first; if the network gives no answer
   (blocked, or nothing within 7 s before the first answer of this visit),
   the same request through the forwarder, which is then used first for an
   hour on this device. File links (signed URLs) follow. Sign-in stays the
   same (the session is kept under the Supabase project's own name).
   Empty DME_PROXY: nothing changes.
   ===================================================================== */
const NET={via:"direct",direct:"",proxy:"",ok:{}};
function netInit(){NET.direct=String((typeof SUPA!=="undefined"&&SUPA&&SUPA.url)||"").trim().replace(/\/+$/,"");NET.proxy=String(window.DME_PROXY||"").trim().replace(/\/+$/,"");
 if(NET.proxy===NET.direct)NET.proxy="";try{const t=+localStorage.getItem("dme-net-proxy")||0;if(NET.proxy&&Date.now()-t<3600e3)NET.via="proxy"}catch(e){}}
function netSet(v){NET.via=v;try{if(v==="proxy")localStorage.setItem("dme-net-proxy",String(Date.now()));else localStorage.removeItem("dme-net-proxy")}catch(e){}}
function netUrl(u){return NET.via==="proxy"&&NET.proxy&&typeof u==="string"&&u.startsWith(NET.direct)?NET.proxy+u.slice(NET.direct.length):u}
async function netFetch(input,init){const raw=typeof input==="string"?input:input instanceof URL?input.href:null;
 if(!NET.proxy||!raw||!(raw.startsWith(NET.direct)||raw.startsWith(NET.proxy)))return fetch(input,init);
 const path=raw.startsWith(NET.direct)?raw.slice(NET.direct.length):raw.slice(NET.proxy.length),bases=NET.via==="proxy"?[NET.proxy,NET.direct]:[NET.direct,NET.proxy];let last;
 for(let i=0;i<bases.length;i++){const base=bases[i],o={...(init||{})},c=new AbortController(),up=o.signal;let timer=null,timedOut=false;
  if(up){if(up.aborted)c.abort();else up.addEventListener("abort",()=>c.abort(),{once:true})}o.signal=c.signal;
  if(i===0&&!NET.ok[base])timer=setTimeout(()=>{timedOut=true;c.abort()},7000);
  try{const r=await fetch(base+path,o);clearTimeout(timer);NET.ok[base]=1;if(base===NET.proxy)netSet("proxy");else if(NET.via==="proxy")netSet("direct");return r}
  catch(e){clearTimeout(timer);if(up&&up.aborted)throw e;if(e&&e.name==="AbortError"&&!timedOut)throw e;last=e}}
 throw last}
/* file links made by Supabase point at supabase.co: send them through the forwarder when it is in use */
function netWrap(sb){try{const st=sb.storage,from=st.from.bind(st);st.from=function(b){const api=from(b),sign=api.createSignedUrl.bind(api);
 api.createSignedUrl=async function(){const r=await sign(...arguments);if(r&&r.data&&r.data.signedUrl)r.data.signedUrl=netUrl(r.data.signedUrl);return r};return api}}catch(e){}return sb}
