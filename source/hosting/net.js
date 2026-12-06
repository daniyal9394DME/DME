// DME&T Office: second address for the database (the Cloudflare forwarder in source/proxy/worker.js).
// The app uses Supabase directly; when a network blocks it (some mobile networks), it switches to this address.
// Empty = Supabase only.
window.DME_PROXY = "https://ricdmet.amsmedicaleducation.workers.dev";
