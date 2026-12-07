// RIC DME&T Office: lets the app install and open quickly. Records are never cached here;
// they always come live from Supabase.
const V="dme-v105";
const SHELL=["./index.html","./config.js","./net.js","./register.html","./manifest.webmanifest","./icon-192.png","./icon-512.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);
 if(r.method!=="GET"||u.hostname.endsWith("supabase.co")||u.pathname.includes("/rest/v1/")||u.pathname.includes("/auth/v1/")||u.pathname.includes("/storage/v1/"))return;
 // the app's own pages and settings: newest from the network, cached copy when offline
 if(u.origin===location.origin){e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res}).catch(()=>caches.match(r).then(m=>m||caches.match("./index.html"))));return}
 // libraries and fonts from CDNs: cached copy first, refreshed in the background
 e.respondWith(caches.match(r).then(m=>{const net=fetch(r).then(res=>{if(res.ok||res.type==="opaque"){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res}).catch(()=>m);return m||net}))});

// phone notifications: show them, and open the app on the right page when one is tapped
self.addEventListener("push",e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():""}}
 e.waitUntil(self.registration.showNotification(d.title||"DME&T Office",{body:d.body||"",tag:d.tag||undefined,renotify:!!d.tag,data:{url:d.url||"./"},icon:"icon-192.png",badge:"icon-192.png"}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const u=new URL((e.notification.data&&e.notification.data.url)||"./",self.registration.scope).href;
 e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>{const c=cs.find(x=>x.url.split("#")[0]===u.split("#")[0])||cs[0];
  if(c){c.postMessage({dmeGo:u.split("#")[1]||"overview"});return c.focus()}return clients.openWindow(u)}))});
