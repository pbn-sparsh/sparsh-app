# Sparsh 2027 — Registration, gate check-in and analytics

React + TypeScript + Vite PWA, Supabase (Postgres + Auth) backend. Plan and decisions: [PLAN.md](PLAN.md). The earlier plain-JS prototype is in `legacy/` for reference only.

## Run locally

```bash
npm install
npm run dev      # http://localhost:8080  (guest form)  and  /admin  (desk)
npm run build    # type-check + production build + service worker
```

Without Supabase keys, `npm run dev` uses a **dev-only local backend** (this browser's IndexedDB; desk password `sparsh2027`). Production builds never use it: without keys they show "not configured".

## Connect Supabase

1. Create a Supabase project. In the SQL editor run `supabase/migrations/0001_init.sql`.
2. Also run `0002_whatsapp.sql`, `0003_staff_and_rate_limit.sql` and `0004_who_and_where.sql` (before deploying the app). Create the **first** super admin by hand (Authentication → Users, then the `insert into staff` line at the bottom of `0001_init.sql`). After that, add volunteers inside the app: `/admin` → **Volunteers** (name, email, temporary password, role). That tab uses the `manage-staff` function below.
3. Copy `.env.example` to `.env.local` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public anon key only; never the service_role key).
4. In Netlify set the same two variables. The `_redirects` file makes `/admin` work.

## Event-day basics

- Before the event, on good wifi: open `/admin` on each gate phone, sign in, tap **Download** (guest list), then Add to Home Screen. Check "Guest list N ✓".
- Scans work offline; they upload automatically when a connection is available. The badge shows `✓ Synced` or `N pending`. The Dashboard → Sync health lists every device.

## WhatsApp (WAPANEL)

Template: `sparsh_2027_entry_pass` (Gujarati, `gu`, image header, one body variable `{{contact_name}}`). After a registration is saved, the `send-whatsapp` Edge Function draws the guest's pass (photo, name, chapter, counts, QR, code; `card.ts`, text shaped with HarfBuzz so Gujarati is correct) as an image — falling back to a plain QR card if that fails — stores it in the public `passes` bucket under an unguessable name, and calls WAPANEL `POST /developer/send-template` (`x-api-key`) with that image as the header and the guest's name as `contact_name`.

1. Run `supabase/migrations/0002_whatsapp.sql`.
2. Deploy: `supabase functions deploy send-whatsapp --no-verify-jwt` (the function checks its own secret or a super-admin login).
3. Set secrets (the API key goes here, never in chat or in git):
   ```bash
   supabase secrets set WAPANEL_API_KEY=... WEBHOOK_SECRET=<long random> \
     WA_TEMPLATE_ATTENDING=sparsh_2027_entry_pass WA_LANGUAGE=gu \
     WAPANEL_BASE_URL=https://<production api host>/api
   ```
   Optional: `WA_TEMPLATE_DECLINED=<name>` (without it, declined guests get no message), `WA_BODY_VARS=contact_name:fullName`, `WA_NAMED_PARAMS=false` if WAPANEL expects positional values.
4. Supabase dashboard → Database → Webhooks: new webhook on `registrations` INSERT, type Supabase Edge Function → `send-whatsapp`, add header `x-webhook-secret: <same WEBHOOK_SECRET>`.
5. Admin Dashboard → WhatsApp shows sent / pending / failed with a retry button.

Not verified against WAPANEL yet: whether it wants the image header and the named `contact_name` inside `components` exactly as sent (its docs only say "Meta components array"). The first real test message decides; if it fails, the error text is saved on the registration and shown by the retry button.

## Volunteers and spam protection

- Deploy once: `supabase functions deploy manage-staff --no-verify-jwt` (it checks for a super-admin login itself; the service key stays on the server).
- `0003` adds a rate limit inside `submit_registration`: 10 submissions per IP per 10 minutes and 300 per minute overall (error `rate_limited`, shown to the guest as "try again in a few minutes"). Turnstile/CAPTCHA is not added; if bots still get through, add it in front of the form.

## Go live checklist

1. **Netlify**: connect the repo; build `npm run build`, publish `dist`. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key only, never service_role).
2. **Hostinger DNS** for `webito.ai`: add `CNAME  pbnsparsh  →  <your-site>.netlify.app`, then add the domain in Netlify (HTTPS is automatic).
3. **Supabase** → Authentication → URL Configuration: Site URL `https://pbnsparsh.webito.ai`.
4. **WhatsApp**: switch `WAPANEL_BASE_URL` and `WAPANEL_API_KEY` secrets to production (see above) and redeploy `send-whatsapp`.
5. **Remove test data** in the SQL editor before launch:
   ```sql
   delete from entries where reg_id in (select id from registrations where company = 'ZZ-TEST');
   delete from registrations where company = 'ZZ-TEST';
   delete from devices;
   delete from rate_hits;
   ```
6. Rotate any token that was ever pasted in chat (WAPANEL docs-MCP token, API keys).
