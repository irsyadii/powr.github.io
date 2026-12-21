# Device test script (run by the owner on real phones)

Automated tests run headless Chromium on Linux. They cannot prove anything about iOS Safari, Android keyboards, screen locks or speakers. Run this once on each phone after deploying (hosting option A), and again after major updates. Mark each line ✅ / ❌ and add notes.

Phones: **iPhone (Safari, Home Screen app)** and **Android (Chrome, installed app)**. Record the model and OS version for each.

## 1. Install and offline
- [ ] Open the HTTPS URL. First run appears (3 steps). Step 3 shows Offline readiness with *Service worker: active* and *Cached files N / N*.
- [ ] iOS in a Safari tab: step 3 shows the Add to Home Screen steps and the "stored separately" warning.
- [ ] Install, then open from the icon. Settings › Offline status shows *Installed (standalone): Yes*.
- [ ] Splash and status bar are dark. No white flash on launch. Icon matches the brand (iOS: no transparent corners).
- [ ] Turn on airplane mode, force-quit, relaunch: the app opens and all four tabs work.
- [ ] In airplane mode, start a workout, add an exercise, log sets, finish and save. History shows it.

## 2. Workout survives everything (N4)
- [ ] Mid-set, with weight typed but not checked, force-quit and relaunch: you land in the workout and the typed value is still there.
- [ ] Lock the phone for 2 minutes, then unlock: the elapsed time is correct and the sets are intact.
- [ ] Reboot the phone mid-workout, then relaunch: the workout is restored.

## 3. Rest timer, sounds, wake lock
- [ ] Check a set: the rest dock appears and counts down from the exercise's rest. −15 / +15 / Skip work.
- [ ] Screen stays on while the workout is active (wake lock). If not, a one-time "Keep the screen on…" notice appears.
- [ ] At zero with the app on screen: the tone plays at Timer Volume and the dock flashes. Android also vibrates.
- [ ] Lock the phone during a rest and unlock after it ends: there is no late alarm, and the dock shows "Rest finished m:ss ago".
- [ ] Settings › Sounds: each volume (High/Normal/Low/Off) and each timer sound previews. iOS: note what the silent switch does.
- [ ] Next set is a drop set: checking does not start a timer. Superset: only the last exercise's set starts it.

## 4. Keyboard accessory bar
- [ ] Focus a weight field: the decimal keypad opens and the bar sits directly above it (−2.5, +2.5, Next, Done). No page zoom.
- [ ] Next moves weight → reps → next set's weight. Done closes the keyboard.
- [ ] Reps field: numeric keypad, steps of 1.
- [ ] The active screen does not jump when the keyboard opens or closes.
- [ ] Rotate to landscape and back: the layout stays usable.

## 5. Accessibility
- [ ] Set the system text size to the largest (iOS Larger Text / Android Font size). Finish, Add Exercise and the set checks remain visible and tappable.
- [ ] VoiceOver (iOS) / TalkBack (Android) on the active screen: each set row announces exercise, set number and field. The check announces "Complete set N" / "Mark set N not done". Set options open and close and focus returns.
- [ ] Android system Back closes an open sheet first, then sub-screens, then leaves the app.

## 6. Data safety
- [ ] Settings › Data › Export backup: iOS shows the share sheet (or a download). Save to Files. Android downloads or shares. Note which path happened.
- [ ] Import that file on the other phone (Merge): the counts match and History matches.
- [ ] Import with Replace all, then "Restore data from before the last import": the original data returns.
- [ ] Settings › Data shows persistent storage status. Request it and note the result. Repeat after a week of use.
- [ ] Leave the installed app untouched for 8+ days, then open it: all data is still there.
- [ ] Safari tab compared with the installed app on iOS: a workout logged in one does not appear in the other (expected).
- [ ] Low storage: fill the phone nearly full and log a workout. If saving fails, the red "Could not save — export your data now" banner appears and Export works.

## 7. Updates
- [ ] With a workout in progress, deploy a new version (change any file, run `node scripts/stamp.mjs`, redeploy) and bring the app to the foreground: **no reload**. A banner says the update applies after the workout.
- [ ] Save the workout: an "Update ready" toast appears. Reload applies it. Settings › About shows the new build id.
- [ ] Settings › About › Recovery in airplane mode: the kill switch runs and workout data is still there after relaunching online.

## 8. Performance (mid-range phone)
- [ ] Cold start from the icon in airplane mode feels under 1 s.
- [ ] Import a large backup (for example `node tests/fixtures/generate.mjs 1000 > big.json`). History scrolls smoothly and Profile stats load.
- [ ] Checking a set feels instant.
