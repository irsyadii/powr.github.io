# POWR: decisions, deviations and risks

This file records every place where POWR departs from the brief or had to choose, and why. Tags: **[V]** verified in the brief, **[D]** decision, **[K]** needs a device test, **UNVERIFIED** means a fact I could not check.

## 1. Architecture

- **Vanilla ES2022 modules, zero runtime dependencies (N6).** A small `h()` helper builds the DOM, and all text is set as text (no `innerHTML`). The active-workout screen renders once and then patches nodes in place, keyed by exercise and set ids. A focused input is never overwritten (§8.2). I did not vendor Preact/htm because it would add a pinned dependency and checksum upkeep for no real gain at this size.
- **One store** (`js/store/state.js`) with `subscribe(selector, fn)`. **All IndexedDB writes go through `js/store/repo.js`.** Domain modules (`js/domain/*`) are pure, have `// @ts-check` and JSDoc, and have no DOM or IndexedDB access. They are unit-tested in Node.
- **Data loading:** settings, exercises, routines, folders, measurements, derived records and the draft are loaded at boot (all small). Workouts are not. The History tab pages through the `startedAt` index (30 at a time). Screens that need every workout (stats, calendar, exercise charts) load them on demand and cache them until the next write.
- **Records** are derived and kept in the `records` store as a cache. They are rebuilt from scratch for every exercise a save, edit, delete or import touches, using one full scan. That costs about 1 s for 1,000 workouts on a desktop (measured), and it happens only when saving, never while logging. Live PR checks compare against this cache plus the current workout, and the cache also supplies the PREVIOUS column.
- **Classic (non-module) service worker.** Module service workers are not assumed on every target browser. `scripts/stamp.mjs` rewrites a marked `BUILD` block inside `sw.js` itself, so any content change changes `sw.js` bytes, and that is what browsers compare to detect an update. The same data is written to `js/build-info.js` for the page.
- **Hash routing.** Sheets (`<dialog>` + `showModal()`) push their own history entry, so Android Back closes the sheet first. A history depth counter lets the in-app Back control know whether `history.back()` stays inside the app.

## 2. Problems found in the brief and what I did

1. **The CSP contradicts the inline critical style.** `style-src 'self'` blocks `<style>html{background:#0B0B0C}</style>`, which §8.2 also requires. I added that one style's hash (`'sha256-PGG9…lsc='`) to `style-src`. Every other inline style is still blocked. The alternative (dropping the inline style) risks a white flash on launch, which the brief forbids.
2. **`_headers` only works on Cloudflare Pages.** GitHub Pages ignores it, so the same CSP is also delivered by `<meta http-equiv="Content-Security-Policy">` in `index.html`. `frame-ancestors` cannot be set by a meta tag, so it is only in `_headers`.
3. **Epley at 1 rep.** Applying `w × (1 + 1/30)` to a single reports a 1RM 3.3 % above the weight actually lifted. POWR treats a single as its own 1RM, uses Epley for 2–12 reps, and shows n/a above 12. This is stated in About.
4. **"Greedy largest-first" plate loading is not always correct.** With only 15s and 10s, greedy cannot make 20 per side (15 + ?), but 10 + 10 can. POWR uses an exact reachability search on integer gram units, then picks plates largest-first among exact solutions. Every example in §6.3 gives the result the brief expects (tested). For an unreachable load it shows the closest achievable total below, as specified.
5. **First session and PRs.** "Strictly greater than the previous best" is undefined when there is no previous best. If the first session counted, every newly used exercise would flood the summary with PRs. Decision: the **first session of an exercise sets the baseline and is not a PR**. Live PRs follow the same rule.
6. **Session-total PRs while logging.** "Best session volume" and "Most session reps" fire once, at the moment the running total first passes the saved best. They do not fire again on every later set.
7. **Set Records** (heaviest weight per rep count) are shown in the Records tab. They are not counted as PR events, because a rep count that was never performed before would otherwise always be a "record".
8. **Assisted bodyweight:** no weight-based PRs [V]. **Weighted bodyweight:** weight-based PRs use the added load. **Duration:** "Longest time" (the brief notes that Hevy's own page is inconsistent).
9. **Warm-up ladder:** ties round down. Steps that would reach the working weight are dropped, and so are steps that repeat the previous weight (for example 50 % of 30 kg rounds to the bar). Without that, light working weights would get bar × 10, bar × 5, bar × 3.
10. **Backup reminder when you have never backed up.** "≥ 14 days since lastBackupAt" is undefined with no backup at all. POWR counts from the oldest saved workout instead: it reminds after 10 workouts or 14 days.
11. **Inputs are 48 px tall** (the brief's 52 px row allows it). Everything on the active screen has a hit area of at least 48 × 48, as N8 requires. This is checked automatically, including hit areas extended with `::before`.
12. **The shell is over budget.** The §12.4 target is ≤ 250 KB uncompressed. Measured: 326 KB uncompressed and 106 KB gzip (`npm run test:e2e` prints the exact numbers). The excess is readable source plus JSDoc types. Meeting the target would need a minifier, which N5 rules out. It is downloaded once and precached. **Not met; recorded here rather than hidden.**
13. **Exercise picker default sort is "Recent"**, so the lifts you actually do come first. A–Z is one tap away.
14. **Exercise notes "offered again next time":** the notes of an exercise's latest session are stored on the library exercise (`lastNotes`) and pre-filled when you add that exercise again. Seed exercises are not marked "user-modified" by this.
15. **Swipe-left delete** applies only to touch and pen input (not mouse) and only when the gesture starts outside an input. Deleting with Undo is always available in Set options.
16. **Sheets close instantly** (no exit animation). A modal `<dialog>` keeps the page inert until it is removed, so an exit animation would swallow the user's next tap. The entrance animation stays (opacity/translate, disabled under reduced motion).
17. **Time entry for duration sets** uses the numeric keypad: `130` means 1:30 (the last two digits are seconds). `1:30` also works. iOS numeric keypads have no colon.
18. **Updates:** the update toast appears only when no workout is in progress, and applying it requires a tap (the brief says "show a toast", not auto-apply). `clients.claim()` runs only on first install, so the first visit becomes controlled and works offline at the next launch.

## 3. Deliberate deviations from Hevy (as the brief requires)

1. No social features, feed, follows, Strava, watch, coaching, photos, video, private flag or sharing. Hevy's Home feed is replaced by **History** (your own workouts).
2. **Exercises** is its own tab (Hevy nests it under Profile).
3. Formulas and counting rules are POWR's own (§2 above and Settings › About › "How numbers are calculated"). The UI never attributes anything to Hevy.
4. Nothing is limited: routines, custom exercises, history range and charts are all unlimited.
5. The exercise detail page has a **Notes** tab instead of a How-to tab, because POWR has no demo media.
6. **Warm-up calculator** is included (Hevy's is Pro-only).

## 4. Data model notes

- Weight is stored as unrounded kilograms. `100 lb → 45.359237 kg → displays 100` is tested for several values.
- `tzOffsetMin` is stored per workout, and calendar days use the stored offset. Editing a workout's start time re-derives the offset from the device for the new time.
- Seed exercise ids are stable (`seed-<seedId>`), so backups merge across devices. `SEED_VERSION` lets later versions add seeds without overwriting ones the user edited (`userModified`).
- The draft may carry `targetRepsMin/Max` (from a routine's rep range) and `timer`. Both are stripped when saving.
- Export contains the source stores plus settings. `records` is never exported. Import validates against a whitelist (unknown keys are dropped, prototype-pollution keys reject the file), checks references, then merges or replaces, then rebuilds all records.
- The error log is a ring buffer in `meta.errorLog` (last 50).

## 5. Things marked UNVERIFIED

- The Termux workflow for hosting option C.
- That GitHub Pages serves `.webmanifest` with a manifest MIME type. Chromium accepts a manifest served with other types, but this has not been checked on the actual host.
- Web Audio behaviour with the iPhone ring/silent switch, and whether `navigator.audioSession` would help. Not used.
- `navigator.share({ files })` for JSON on iOS standalone, compared with the download fallback. Both paths exist and need the device test.
- `visualViewport`-based positioning of the keyboard accessory bar on iOS and Android keyboards. It degrades to a bar at the bottom of the layout viewport.
- Screen Wake Lock in an installed iOS web app on versions earlier than 18.4. The brief says it is unsupported, and POWR then shows its one-time notice.

## 6. Fonts

Inter (variable, Latin subset, weights 500 and 600 used) and IBM Plex Mono 500 (Latin) are self-hosted as WOFF2, taken from the Fontsource npm packages (`@fontsource-variable/inter` 5.3.2, `@fontsource/ibm-plex-mono` 5.3.2). Both are licensed under SIL OFL 1.1. The licence texts are in `fonts/` and are viewable under Settings › About › Licences.

## Fix: "response served by service worker has redirections" on Cloudflare Pages

- **Cause.** Cloudflare Pages' pretty URLs answer `/index.html` with a 308 to `/`. The precache followed it and stored a response with `redirected: true`. Serving that response for a navigation is refused by the browser, so the app failed to open after the tab was closed.
- **Fix (sw.js).** Every precached response is rebuilt into a fresh `Response` (body, status, headers) when it was redirected, and responses are cleaned again when served, which also covers caches written by the old worker. Precaching is still all-or-nothing: everything is fetched before anything is stored.
- **Build hash.** `stamp.mjs` now also hashes the worker's own logic (minus the generated BUILD block), so a change to `sw.js` alone gets a new cache name.
- **Test.** `tests/e2e/redirect.e2e.mjs` runs the dev server with `--pretty-urls`, which returns a 308 like Cloudflare does. It asserts there are no redirected cache entries and that reopening the app works both online and offline. It fails against the previous sw.js and passes now.

## Visual polish pass (after first review)

Checked against screenshots of 14 screens at 360 and 390 px. What changed:

- **Icons.** Sizes now follow a 16, 20 and 24 px scale (stray 14, 18 and 22 px sizes were removed). Stroke width scales with size (2.25, 2 and 1.75), so every icon renders at about the same line weight. The "more" dots use a heavier stroke so they no longer look like specks.
- **Type.** Body text is weight 450 instead of 500. Tab-root titles are 26 px at weight 700 with tight tracking. Pushed-page titles are 19 px, and section titles are 20 px, so titles now have a clear hierarchy. Large text uses negative letter-spacing.
- **Alignment.**
  - Headers are 60 px high, with even top and bottom padding and a 12 px right inset, so action buttons no longer sit against the edge.
  - Title rows inside cards no longer get double padding.
  - The rest-timer buttons now centre their labels; before, they were left-aligned.
  - Stat tiles align their values on one baseline.
  - The History header no longer shows a plate mark, which the other tab headers didn't have.
- **Banners.** The message takes the first row and the actions sit right-aligned below it, instead of wrapping onto four lines at 360 px.
- **Charts.** The y-axis uses round tick values (40, 60, 80…) instead of values like 48.38, and axis labels use `--text-2`.
- **Copy and format.** Durations now read "1h 05m", so they fit stat tiles at 360 px. Durations under an hour still read "45 min". The routine editor's label is now "Folder" (singular), and Folder and Notes are stacked vertically.
- **Checks.** All §9 rules still hold. The PR test still confirms tap targets are at least 48 px on the active screen. axe found 0 violations on all 14 screens.
