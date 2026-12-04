# Sparsh 2027 — Offline registration PWA

Plain HTML, CSS, and vanilla JavaScript. No frameworks and no build step. Both pages share one IndexedDB database (`sparsh2027`).

## Pages

- `index.html` — public multi-step registration (no admin links)
- `admin.html` — PIN-protected desk dashboard, check-in, CSV/JSON export, sync

Default admin PIN is `2027`. Change `ADMIN_PIN` at the top of `admin.js` before you share the site.

## Google Drive + Sheets backup

Registrations stay in IndexedDB so the PWA works offline. When the device is online, photos can be copied to Google Drive and rows to Google Sheets — including if local IndexedDB fails.

1. Open [script.google.com](https://script.google.com) → **New project**. Name it `Sparsh 2027 Backup`.
2. Paste the contents of `google-backup.gs` over the stub file. Keep `BACKUP_KEY` the same as in `backup.js`.
3. **Deploy → New deployment → Web app**. Execute as **Me**. Who has access: **Anyone**.
4. Copy the web-app URL into `GOOGLE_SCRIPT_URL` at the top of `backup.js`.
5. Submit a test registration while online. The first request creates a spreadsheet named **Sparsh 2027 Backup** and a Drive folder named **Sparsh 2027 Photos** in that Google account.
6. Admin **Sync** pushes any unsynced local records and suggestions to the same Sheet/Drive.

Photos are stored as files in Drive. The Sheet stores the Drive file URL, not the image bytes.

## Library files (required for QR)

The app **must not** load these from a CDN at runtime. They are already in `lib/` if you cloned this folder. If you need to fetch them again, download these two files and keep these names:

1. **QR generator** (public registration pass)  
   https://cdn.jsdelivr.net/npm/qrcode@1.5.1/build/qrcode.min.js  
   Save as: `lib/qrcode.min.js`

2. **QR scanner** (admin camera check-in)  
   https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js  
   Save as: `lib/jsQR.js`  
   (A minified `jsQR.min.js` from the same package is fine if you rename it to `jsQR.js`.)

`sw.js` caches both files so the app keeps working offline after the first visit.

## Local preview

Serve the folder over HTTP (required for the service worker, camera, and IndexedDB on some browsers):

```bash
npx --yes serve .
```

or

```bash
python -m http.server 8080
```

Open `http://localhost:8080/` for registration and `http://localhost:8080/admin.html` for the desk.

## Netlify deploy

1. Create a free account at [netlify.com](https://www.netlify.com/).
2. Drag this whole project folder onto [app.netlify.com/drop](https://app.netlify.com/drop), **or** in the Netlify UI choose **Add new site → Deploy manually** and upload the folder.
3. Leave the publish directory as the folder root (the directory that contains `index.html`). There is no build command.
4. After deploy, open the site once online so the service worker can cache everything. Camera check-in needs HTTPS, which Netlify provides automatically.
5. Optional CLI: `npx netlify-cli deploy --dir . --prod`

Change `ADMIN_PIN` in `admin.js` before making the URL public.
