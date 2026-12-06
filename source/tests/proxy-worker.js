/* The Cloudflare forwarder (source/proxy/worker.js): forwards only Supabase paths to the one project, with the
   method, query, headers (not host) and body; answers "/" so it can be checked; 502 when Supabase cannot be reached. */
const path=require('path');const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
(async()=>{const W=(await import('file://'+path.join(__dirname,'..','proxy','worker.js'))).default;const seen=[];
 globalThis.fetch=async(u,o)=>{seen.push({u,o,body:o.body?await new Response(o.body).text():null});if(String(u).includes('/fail'))throw new TypeError('network');return new Response('{"ok":1}',{status:201,headers:{'content-type':'application/json','access-control-allow-origin':'*'}})};
 const r0=await W.fetch(new Request('https://dme-proxy.example.workers.dev/'));expect(r0.status===200&&/working/.test(await r0.text())&&!seen.length,'"/" says it is working, nothing forwarded');
 const r1=await W.fetch(new Request('https://dme-proxy.example.workers.dev/rest/v1/rpc/dme_public_form?x=1',{method:'POST',headers:{apikey:'k1','content-type':'application/json',authorization:'Bearer t'},body:'{"p_kind":"fb"}'}));
 const s1=seen[0];expect(s1&&s1.u==='https://znpaeycsmaivwfdpbpkt.supabase.co/rest/v1/rpc/dme_public_form?x=1','forwarded to the project with the same path and query');
 expect(s1.o.method==='POST'&&s1.body==='{"p_kind":"fb"}'&&s1.o.headers.get('apikey')==='k1'&&s1.o.headers.get('authorization')==='Bearer t'&&!s1.o.headers.get('host'),'method, body and headers kept (host left out)');
 expect(r1.status===201&&r1.headers.get('access-control-allow-origin')==='*'&&(await r1.text())==='{"ok":1}','Supabase\'s answer passed back unchanged');
 const n=seen.length;const r2=await W.fetch(new Request('https://dme-proxy.example.workers.dev/somewhere/else'));expect(r2.status===404&&seen.length===n,'other paths refused, not forwarded');
 for(const p of ['/auth/v1/token?grant_type=password','/storage/v1/object/dme-uploads/a.jpg','/functions/v1/dme-push'])await W.fetch(new Request('https://dme-proxy.example.workers.dev'+p));
 expect(seen.length===n+3,'sign-in, files and functions forwarded');
 const r3=await W.fetch(new Request('https://dme-proxy.example.workers.dev/rest/v1/fail'));expect(r3.status===502,'502 when Supabase cannot be reached');
})();
