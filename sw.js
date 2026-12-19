/* Replaces the DME&T Office service worker at the old address: it empties the old stored copies,
   removes itself and sends open pages to ricdme.github.io. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 try{for(const k of await caches.keys())await caches.delete(k)}catch(_){}
 try{await self.registration.unregister()}catch(_){}
 const L=await self.clients.matchAll({type:"window"});
 for(const c of L){try{const u=new URL(c.url);const p=u.pathname.replace(/^\/DME(?=\/|$)/i,"")||"/";c.navigate("https://ricdme.github.io"+p+u.search+u.hash)}catch(_){}}
})()));
