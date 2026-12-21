# POWR

A single-user, offline-first workout log. It is a Progressive Web App: plain HTML, CSS and ES2022 modules, with no build step and no runtime dependencies. All data lives on your phone in IndexedDB. After the first load the app makes no network requests.

The repository root is the deployable site. Every URL is relative, so it works at `/` or under a subpath such as `/powr/`.

## Install it on your phone (hosting option A, recommended)

A service worker, and therefore offline use, only runs on a **secure origin** (HTTPS, or `localhost` on the same device). The supported way to get one on both iPhone and Android is to put these static files on any free HTTPS static host once. The host only serves files. It never sees workout data, because POWR sends nothing anywhere.

### A1. Cloudflare Pages (uses `_headers` for the CSP and cache rules)

1. On your computer, run `node scripts/stamp.mjs` (this is only needed if you changed any file).
2. In the Cloudflare dashboard go to **Workers & Pages → Create → Pages → Upload assets** (Direct Upload).
3. Name the project (for example `powr`). Upload the repository folder. `node_modules/`, `tests/` and `docs/` are not needed but do no harm.
4. Open the `https://<project>.pages.dev/` address on your phone.

### A2. GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. Open `https://<user>.github.io/<repo>/` on your phone.

GitHub Pages ignores `_headers`. The same Content Security Policy is also set by a `<meta http-equiv>` tag in `index.html`, so it still applies there. A `.nojekyll` file is included so that every file is served as-is.

### Then, on the phone

- **iPhone (Safari):** tap **Share → Add to Home Screen**, then **open POWR from the Home Screen icon** and log workouts only there. Data in a Safari tab and data in the installed app are stored separately.
- **Android (Chrome):** browser menu → **Install app** / **Add to Home screen**, then open it from the icon.
- Open POWR once while online, then check **Profile → Settings → Offline status**. It should show *Service worker: active* and *Cached files: N / N*. From then on it works in airplane mode.

### Other hosting options

| Option | How | Notes |
|---|---|---|
| B. LAN with HTTPS | `node scripts/serve.mjs --cert cert.pem --key key.pem --port 8443`, then install your local CA on the phone | The origin is the LAN host. If its IP changes, the phone can no longer reach its data, so use a reserved IP or a hostname. |
| C. Android, on the phone itself | Run a static server in Termux and open `http://localhost:PORT` | `localhost` counts as a secure context. The Termux workflow itself has not been verified. |
| D. Plain `http://192.168.x.x` | — | **Not supported.** It is not a secure context, so there is no service worker and no offline use. The app shows a banner saying so. |

## Your data and backups (please read)

- Data is stored **per origin** (the exact scheme, host and port). If you move the app to another address, the new address starts empty. To move: **Settings → Data → Export backup (JSON)** at the old address, then **Import backup** at the new one.
- Browsers may delete website data under storage pressure. POWR asks for persistent storage, and installed apps are treated better, but **the only real safety net is a backup file**. POWR reminds you after 10 workouts or 14 days without a backup.
- Backup procedure: **Profile → Settings → Data → Export backup (JSON)**. Save the file somewhere off the phone (Files/Drive/email to yourself). **Import backup** validates the file, shows what it contains, and offers **Merge** (newer edits win) or **Replace all**. It stores a pre-import snapshot first, so you can undo the import with one tap.
- **Export sets (CSV)** gives one row per set for spreadsheets.

## Development

```
node scripts/stamp.mjs                 # REQUIRED after changing any shipped file: rebuilds the precache list and version
node scripts/serve.mjs --port 8080     # local server (http://localhost:8080 is a secure context on this machine)
npm test                               # unit tests (node:test, no dependencies)
npm install && npm run test:e2e        # end-to-end tests (Playwright + Chromium; dev only)
```

- `scripts/stamp.mjs` writes `js/build-info.js` and the `BUILD` block in `sw.js`. Never edit the file list or version by hand. Changing `sw.js` bytes is what makes browsers notice an update.
- Updates are never applied during a workout. When a new version is waiting, POWR shows **Update ready** after the workout is saved or cancelled.
- If an update ever breaks the app, open `#/recovery` (also under **Settings → About → Recovery**). It unregisters the service worker and clears app caches without touching workout data, and it works offline.

Layout: `index.html`, `manifest.webmanifest`, `sw.js`, `_headers`, `css/`, `js/` (`store/`, `domain/`, `ui/`, `screens/`, `util/`), `fonts/` (Inter and IBM Plex Mono, SIL OFL 1.1, licence texts included), `icons/`, `svg/` (brand assets, verbatim), `scripts/`, `tests/`, `docs/` (`DECISIONS.md`, `DEVICE-TEST.md`).

## Known limitations

- **No background rest-timer alarm.** A web app cannot reliably make a sound after the screen locks or the app is backgrounded. POWR keeps the screen awake during a workout where Screen Wake Lock is supported. If you come back late, it shows “Rest finished 0:42 ago” instead of a late alarm.
- Data is per origin and per install (see above). On iPhone, Safari-tab data and Home Screen app data are separate.
- iOS: no install prompt, no vibration, the ring/silent switch may mute sounds, and the Home Screen icon is captured at install time (remove and re-add the app to refresh it).
- Some behaviour can only be confirmed on real phones. See `docs/DEVICE-TEST.md`.
