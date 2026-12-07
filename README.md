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
2. Also run `0002_whatsapp.sql`, `0003_staff_and_rate_limit.sql`, `0004_who_and_where.sql`, `0005_edit_delete.sql`, `0006_hq_photos.sql`, `0007_phone_check.sql`, `0008_stats_and_pass.sql`, `0009_family_details.sql`, `0010_edit_response.sql`, `0011_same_person.sql` and `0012_area.sql` (before deploying the app). Create the **first** super admin by hand (Authentication → Users, then the `insert into staff` line at the bottom of `0001_init.sql`). After that, add volunteers inside the app: `/admin` → **Volunteers** (name, email, temporary password, role). That tab uses the `manage-staff` function below.
3. Copy `.env.example` to `.env.local` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public anon key only; never the service_role key).
4. In Netlify set the same two variables. The `_redirects` file makes `/admin` work.

## Event-day checklist

**A week before**

- Stop deploying. A new version reaches a gate phone only after the app is closed and reopened.
- Super admin → Volunteers: one login per volunteer.
- Test one full round on two real phones: scan, admit, airplane mode, scan again, back online, check the Dashboard.

**The day before, on good wifi, on every gate phone**

1. Open `/admin` on the final domain, sign in, tap **Install app**.
2. Give the phone its own gate name (Gate 1, Gate 2, …).
3. Check "Guest list N ✓" and that N matches the Dashboard.
4. Allow the camera, then close the app, turn on airplane mode, open it again and scan one pass.
5. Charge fully; carry power banks.

**During the event**

- Scans work offline and upload by themselves. Badge: `✓ Synced` or `N pending`.
- Dashboard → Sync health lists every phone; "More inside than registered" shows a pass admitted at two gates.
- A phone that cannot upload: tap **Save unsent scans to a file**, move the file to a phone with internet, and a super admin uses Dashboard → **Import a backup file**. Importing twice is safe.
- Keep a printed or CSV guest list (Guests → Download CSV) as the last fallback.

**After**

- Open every gate phone with internet until it shows `✓ Synced`, before anyone uninstalls or clears it.
- Download the CSV.

## Member photos

Super admin → Guests: open a guest → **Download photo**, or **Select photos** → **Download ZIP** (200 photos per ZIP). Registrations keep a 1600px copy in the private `photos` bucket; walk-ins, registrations made before `0006` and failed uploads only have 800px. Deleting a guest removes the photo. The cleanup SQL below does not: empty the bucket in Supabase → Storage before launch.

## Corrections

Members can change their own response until 26 December 2026 (**Edit your response** on the form: WhatsApp number + chapter). The WhatsApp number cannot be changed there. The date is in `0010_edit_response.sql` and `src/EditResponse.tsx`.

Super admin → Guests → open a guest: **Edit**, **Resend WhatsApp** (not needed after an edit: the QR code stays the same and the gate shows the latest counts) or **Delete**. Gate phones pick up edits and deletions within 5 minutes when online.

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
2. **Hostinger DNS** for `webito.ai`: add `CNAME  pbn-sparsh  →  <your-site>.netlify.app`, then add the domain in Netlify (HTTPS is automatic).
3. **Supabase** → Authentication → URL Configuration: Site URL `https://pbn-sparsh.webito.ai`.
4. **WhatsApp**: switch `WAPANEL_BASE_URL` and `WAPANEL_API_KEY` secrets to production (see above) and redeploy `send-whatsapp`.
5. **Remove test data** in the SQL editor before launch:
   ```sql
   delete from entries where reg_id in (select id from registrations where company = 'ZZ-TEST');
   delete from registrations where company = 'ZZ-TEST';
   delete from devices;
   delete from rate_hits;
   ```
6. Rotate any token that was ever pasted in chat (WAPANEL docs-MCP token, API keys).
