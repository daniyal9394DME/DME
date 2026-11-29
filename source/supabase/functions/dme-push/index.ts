// DME&T Office: sends phone notifications (web push).
// Supabase runs this every minute (see Settings → Notifications in the app). Each run asks the database what is
// new for each device (dme_push_pending, from sql/10_push.sql), sends it, and records what was sent (dme_push_done).
// Secrets (Supabase → Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL and the project's secret key (SUPABASE_SECRET_KEYS, or the older SUPABASE_SERVICE_ROLE_KEY) are provided by Supabase. Calling it only sends what is due; it takes no input.
import webpush from "npm:web-push@3.6.7";

export async function run(env: Record<string, string | undefined>, push = webpush, f = fetch) {
  // the newer secret keys (sb_secret_...) first; the older service-role key if that is all there is
  let key = "";
  try { const k = JSON.parse(env.SUPABASE_SECRET_KEYS || "{}"); key = k.default || Object.values(k)[0] as string || ""; } catch { key = ""; }
  if (!key) key = env.SUPABASE_SERVICE_ROLE_KEY || "";
  const url = env.SUPABASE_URL;
  if (!url || !key) return { error: "SUPABASE_URL or the project's secret key is missing" };
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return { error: "Add the VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY secrets" };
  push.setVapidDetails(env.VAPID_SUBJECT || "mailto:dme@ric.example", env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  const rpc = (name: string, body: unknown) => f(`${url}/rest/v1/rpc/${name}`, {
    // a newer secret key goes in "apikey" only; the older key is a token and also goes in Authorization
    method: "POST", headers: { apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const r = await rpc("dme_push_pending", {});
  if (!r.ok) return { error: `dme_push_pending: ${r.status} ${await r.text()}` };
  const list = await r.json() as { endpoint: string; sub: unknown; nid: string; title: string; body: string; url: string }[];
  const done: { endpoint: string; nid: string; ok: boolean; gone?: boolean }[] = [];
  for (const n of list) {
    try {
      await push.sendNotification(n.sub as never, JSON.stringify({ title: n.title, body: n.body || "", url: n.url || "./", tag: n.nid }), { TTL: 86400, urgency: "normal" });
      done.push({ endpoint: n.endpoint, nid: n.nid, ok: true });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      done.push({ endpoint: n.endpoint, nid: n.nid, ok: false, gone: code === 404 || code === 410 });
    }
  }
  if (done.length) await rpc("dme_push_done", { p: done });
  return { sent: done.filter((d) => d.ok).length, failed: done.filter((d) => !d.ok).length };
}

// The app's "Check the function" and "Send me a test" buttons call it from the browser, which needs these headers.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
export async function handle(req: Request, env: Record<string, string | undefined>, push = webpush, f = fetch) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const out = await run(env, push, f);
  return new Response(JSON.stringify(out), { status: "error" in out ? 500 : 200, headers: { ...CORS, "Content-Type": "application/json" } });
}

// @ts-ignore Deno is there when Supabase runs it
if (typeof Deno !== "undefined") Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
