# Sparsh 2027 — Final Plan (for approval, no code changed yet)

## 0. Goal
~1500 people. Registration form → QR pass + WhatsApp thank-you → gate scanning that works with very poor/no internet → live analytics → reusable next year.

## 1. Stack
| Part | Choice |
|---|---|
| Frontend | React + TypeScript + Vite, PWA plugin (offline/installable) |
| Backend | Supabase: PostgreSQL, Auth, Storage (photos), Edge Functions (TypeScript) |
| Hosting | Static hosting (Netlify or Cloudflare Pages), HTTPS, custom subdomain (e.g. pbn-sparsh.webito.ai) via CNAME |
| Charts | Recharts (light) |
| WhatsApp | Provider API called from an Edge Function (token in server secrets, never in the browser) |
Clean URLs (`/admin`, no `.html`). No Next.js, no custom Node server.

## 2. Guest form
1. Screen 1 (opens directly, mandatory): Full name, WhatsApp number, Chapter (dropdown; city auto-fills), Company, Professional photo. Optional: Email.
2. Screen 2: "Will you attend?" Yes / No.
   - No → saved as declined, thank-you screen, decline WhatsApp template.
   - Yes → Screen 3.
3. Screen 3: Adults count, Kids count (+/−), Food counts: how many Jain and how many Regular (must add up to adults + kids, so catering numbers are exact), Special requirement (optional).
- Language: Gujarati with common words kept in English (Chapter, WhatsApp, Submit…). Gujarati font bundled for offline use. I draft the translation, you review it.
- Chapters (13, city auto-fills): Surat — SRT Alpha, Beta, Gamma, Delta, Epsilon, Omega, Sigma, Ethos; Ankleshwar — ANK Alchemist, Benzene, Carbon; Vapi — Oxygen; Navsari — Salt.
- Edits after submit: not allowed in the app; guests contact the Sparsh team, who can edit from the admin panel.
4. Review → Submit → success page with QR pass + download, WhatsApp thank-you.
5. Suggestion box stays on the page as it is.
- Guest form needs internet only at the moment of Submit. While filling, the entered data is kept on the phone (draft), so if the network drops nothing is lost; Submit simply says "Internet needed, try again".
- Phone number is unique (server-enforced); a repeat shows "already registered" and offers to resend the pass.
- Photo is compressed on the phone before upload (full image for records + 200px thumbnail for gate lists).

## 3. QR code and check-in matching
- **QR content:** only the registration code, e.g. `SP27-K7M4Q9XT2B` (no name/phone inside). Replace the current 6-character client-generated code (a collision across devices is possible today) with a longer unguessable code (10 random characters). The database creates and stores it when the form is submitted, and the QR pass is shown after the server confirms, so the code is always unique.
- A short human-readable form of the code is printed under the QR for manual entry.
- **At the gate:** scan → look up the code in the guest list stored on the gate phone → show photo, name, chapter, adults/kids registered, how many already admitted.
- **Admit:** buttons "Admit all (e.g. 2 adults + 1 kid)" or adjust counts for partial entry. Each admit creates an `entries` row: unique scan id, registration id, adults_in, kids_in, gate/device, scan time (device) + server receive time.
- **Re-scan:** shows "Already admitted 2 of 3 at 6:42 pm, Gate 1" and lets the rest be admitted later. Admitting more than registered is blocked unless a volunteer overrides with a reason (flagged).
- **Unknown code:** "Not found" + manual search by name/phone on the local list.
- Cross-gate duplicates (two offline gates admitting the same pass) are detected on sync and flagged in the dashboard; earliest scan counts first.
- **Walk-in registration at the gate (needed):** gate phones get a short form (name, WhatsApp, chapter, company, photo from camera, adults/kids/food) that works offline. The pass code is created on the gate phone with the gate's own prefix (e.g. SP27-G3-xxxxxx) so two gates can never clash, the person is admitted immediately, and the record syncs later (WhatsApp pass goes out after sync). If the same phone number was registered elsewhere, the clash is flagged on sync for the super admin to merge.
- Device clocks can be wrong: the app stores both device and server time and warns if a device clock is off.

## 4. Offline gate app
- Installed once on good wifi (Add to Home Screen) 1–2 days before the event; guest list + thumbnails (~30 MB for 1500) downloaded then. Readiness screen: "Guest list 1500/1500 ✓, updated <time>".
- Scanning, lookup and check-in run entirely on the phone. No network needed.
- Guest list refresh and photos are fetched only on good connections, never on the critical path.
- Screen wake lock while scanning; persistent storage requested; warnings against clearing browser data / private mode.

## 5. Sync
- Auto-sync triggers: after every scan, when internet returns, every 30 s with backoff, on app open. Idempotent (unique scan ids), so retries never double count.
- Gate phone: always-visible badge "✓ Synced" / "12 pending" (red if pending >10 min).
- Super admin "Sync Health" panel: per device — last heard, pending count (via tiny heartbeat with scan sequence number), silent-device alert. Banner on the dashboard: "Data may be incomplete: Gate 2 has ~12 scans pending."
- Dashboard counts only synced data; the gate phone shows its own local count.
- Safeguards: one gate lead per gate, "End of event check" button, "Download unsynced scans" file (share via WhatsApp, super admin imports), two phones at busy gates, hotspot/mobile data for gate leads.
- Remaining risk: a phone lost/broken before sync loses its unsynced scans.

## 6. Admin and roles
- Real login (no hardcoded PIN). Roles: Super admin (everything), Gate volunteer (scan only, no personal data export).
- Row-level security: the public can only insert registrations/suggestions; reading is for logged-in admins.
- Photos in private storage, shown via short-lived links.

## 7. Analytics dashboard (live)
Registered / attending / declined / arrived; adults vs kids (registered vs arrived); Jain vs Regular; chapter-wise registered vs arrived and chapters with zero arrivals; city-wise; arrivals per 15 minutes with peak time and gate-wise load; duplicate/override flags; WhatsApp sent/failed; per-gate sync health; CSV export. Data is stamped with an `event_id` so next year reuses the same system and can compare years.

## 8. WhatsApp
- Edge Function triggered on submit; separate templates for attending and declined; status (sent/failed) stored with retries; failures visible in admin with a resend button.
- Template `sparsh_2027_entry_pass` (gu): image header = the guest's QR image, body variable `{{contact_name}}`. The Edge Function draws the QR image, stores it, and sends it as the image header. (Decided from the approved template; replaces the earlier PDF idea.)
- Still needed from you: provider, approved template names, variables.

## 9. Security checklist
Remove hardcoded PIN and public backup key; retire the old Google Apps Script endpoint; server-side validation and rate limiting on the public form; photo type/size limits; HTTPS only; secrets only in server environment; keep dependencies updated; manual backups (CSV/DB export) before, during and after the event; delete test data before launch; privacy note on the form (photo + phone use).

## 10. Phases (estimates, not measured)
| Phase | Work | Time |
|---|---|---|
| 1 | New project scaffold (React/TS/Vite), form flow, QR pass | 1–1.5 days |
| 2 | Supabase schema, security rules, offline queue, hosting + domain | 1–2 days |
| 3 | Admin login, offline gate app, check-in, sync + Sync Health | 2–3 days |
| 4 | Dashboard and analytics | 1–1.5 days |
| 5 | WhatsApp integration | 0.5–1 day (after provider details) |
| 6 | Security pass, low-network field test, event-day checklist | 1–1.5 days |

## 11. Decisions made
- Event date 3 Jan 2027; 5–8 gate devices. Hosting Netlify; `webito.ai` DNS is at Hostinger (add one CNAME for the subdomain).
- Supabase Free plan with manual backups (Pro is optional, only for automatic backups/no pausing). Photos + QR images ~500 MB estimate vs 1 GB storage limit, so photos are resized to ~800 px.
- Existing test data is deleted before launch.
- Gujarati form with common English words; no edits after submit (contact Sparsh team).

## 12. Still open
1. WhatsApp provider, template names/text, variables (you said you will send).
2. Food: confirm "Jain count + Regular count" instead of one choice for the whole party.
3. Walk-ins: same fields as the main form? Who is allowed to register them (any gate volunteer)?
4. Volunteer names/phones for logins (later).
5. Template for declined guests (none yet: they get no message).
