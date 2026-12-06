// DME&T Office: second address for the database.
// Some mobile networks in Pakistan block supabase.co. This small program runs on Cloudflare (free) and
// forwards the app's requests to the Supabase project, so the app works on those networks too.
// It forwards only the Supabase paths the app uses, only to this one project, and keeps nothing.
// Paste all of this into the Cloudflare Worker (Edit code → select all → paste → Deploy).
const TARGET = "https://znpaeycsmaivwfdpbpkt.supabase.co";
const PATHS = ["/auth/v1/", "/rest/v1/", "/storage/v1/", "/functions/v1/"];

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "") {
      return new Response("DME&T Office: the second address is working.", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    if (!PATHS.some(p => url.pathname.startsWith(p))) return new Response("Not found", { status: 404 });
    const headers = new Headers(request.headers);
    headers.delete("host");
    const init = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") { init.body = request.body; init.duplex = "half"; }
    let res;
    try { res = await fetch(TARGET + url.pathname + url.search, init); }
    catch (e) { return new Response(JSON.stringify({ message: "Supabase could not be reached" }), { status: 502, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } }); }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
};
