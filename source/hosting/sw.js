// RIC DME&T Office: lets the app install and open quickly. Records are never cached here;
// they always come live from Supabase.
const V="dme-v120";
const SHELL=["./index.html","./config.js","./net.js","./register.html","./manifest.webmanifest","./icon-192.png","./icon-512.png"];
// the libraries (this site's copies and the CDN's) are kept in their own store, which an update does not empty,
// so after an update the app does not have to download them again on a slow network
const LIB="dme-lib-1",LIBS=["./lib-supabase.js","./lib-qrcode.js","./lib-xlsx.js"];
self.addEventListener("install",e=>{e.waitUntil(Promise.all([caches.open(V).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))),
 caches.open(LIB).then(c=>Promise.all(LIBS.map(u=>c.match(u).then(m=>m||c.add(u).catch(()=>{})))))]).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x!==LIB).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
const keep=(store,r,res)=>{if(res&&(res.ok||res.type==="opaque")){const c=res.clone();caches.open(store).then(x=>x.put(r,c))}return res};
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);
 if(r.method!=="GET"||u.hostname.endsWith("supabase.co")||u.pathname.includes("/rest/v1/")||u.pathname.includes("/auth/v1/")||u.pathname.includes("/storage/v1/")||u.pathname.includes("/functions/v1/"))return;
 const lib=u.origin!==location.origin||/\/lib-[a-z]+\.js$/.test(u.pathname);
 // libraries and fonts: the kept copy first, refreshed in the background
 if(lib){e.respondWith(caches.open(LIB).then(c=>c.match(r)).then(m=>m||caches.match(r)).then(m=>{const net=fetch(r).then(res=>keep(LIB,r,res)).catch(()=>m);return m||net}));return}
 // the app's own pages and settings: the newest from the network, but if it has not answered within 4 s the copy
 // kept on the device (the app then says when a newer version is ready); the network copy still replaces it
 const nav=r.mode==="navigate";
 e.respondWith(new Promise(done=>{let sent=false;const send=x=>{if(!sent&&x){sent=true;done(x)}};
  const kept=caches.match(r,{ignoreSearch:nav}).then(m=>m||(nav?caches.match("./index.html"):null));
  const t=setTimeout(()=>kept.then(send),4000);
  fetch(r).then(res=>{clearTimeout(t);if(res.ok)keep(V,r,res);send(res)}).catch(()=>{clearTimeout(t);kept.then(m=>{send(m||Response.error())})})}))});

// phone notifications: show them, and open the app on the right page when one is tapped
self.addEventListener("push",e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():""}}
 e.waitUntil(self.registration.showNotification(d.title||"DME&T Office",{body:d.body||"",tag:d.tag||undefined,renotify:!!d.tag,data:{url:d.url||"./"},icon:"icon-192.png",badge:"icon-192.png"}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const u=new URL((e.notification.data&&e.notification.data.url)||"./",self.registration.scope).href;
 e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>{const c=cs.find(x=>x.url.split("#")[0]===u.split("#")[0])||cs[0];
  if(c){c.postMessage({dmeGo:u.split("#")[1]||"overview"});return c.focus()}return clients.openWindow(u)}))});
