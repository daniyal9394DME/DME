# Second address for the database (Cloudflare forwarder)

Some mobile networks block `supabase.co`, so the app, the feedback and registration forms cannot reach the database on mobile data. `worker.js` is a small program that runs free on Cloudflare and forwards the app's requests to Supabase. The app (`p80.js`), the PGT registration page and `check.html` use it on their own when Supabase does not answer. They go back to Supabase directly when it works.

## Set up (once, about 15 minutes)
1. Make a free account at **dash.cloudflare.com** (email and password).
2. Open **Workers & Pages** → **Create** → **Start with Hello World** → name it `ricdmet` → **Deploy**.
3. Press **Edit code**. Select all the code, delete it, and paste all of `worker.js`. Press **Deploy**.
4. Copy the address it shows, for example `https://ricdmet.yourname.workers.dev`.
5. Test it on a phone **on mobile data**: open that address. It should say "DME&T Office: the second address is working."
6. Put the address in `source/hosting/net.js` (`window.DME_PROXY = "https://…";`), rebuild with `--deploy` and publish.
7. Open `check.html` on the site. On a network that blocks Supabase it shows "Second address (net.js) … works"; on other networks it says "works too".

## Own web address (optional, recommended)
1. Cloudflare → **Domain registration** → **Register domains**. Search for the name (for example `ricdmet.org`) and buy it (about USD 10 a year, by card).
2. **Workers & Pages** → `ricdmet` → **Settings** → **Domains & Routes** → **Add** → **Custom domain** → `api.ricdmet.org` → **Add domain**.
3. Put `https://api.ricdmet.org` in `net.js` instead of the workers.dev address.

## Notes
- Free plan: 100,000 requests a day. The app uses the forwarder only on networks that block Supabase.
- It forwards only to this one Supabase project and only the paths the app uses (`/auth/v1/`, `/rest/v1/`, `/storage/v1/`, `/functions/v1/`). It keeps nothing.
- Emails from Supabase (password reset links) still point at supabase.co: open them on Wi-Fi.
- The fingerprint bridge on the office computer uses Supabase directly (the office network is not blocked).
