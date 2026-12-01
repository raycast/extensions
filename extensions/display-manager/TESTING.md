# Testing

See [VALIDATION.md](VALIDATION.md) for dated evidence and unresolved findings. Historical checks do not certify a later source revision.

## Automated checks

```fish
npm ci
npm test
npm run lint
npm run build
npm run typecheck
```

The geometry tests compile as standalone Swift. The transfer suite uses an injectable desktop adapter and virtual clock, including delayed WindowServer updates and setters that acknowledge before completing animations. The concurrency test checks both the four-app cap and serialization within each app. No test reads a user's window contents.

`npm run build` must compile the real Swift package and generated bridge. Engine-only compilation or TypeScript transpilation is not an equivalent check. CI runs lint, tests, official Raycast distribution build and type checking on macOS ARM and Intel. CI has no representative interactive desktop.

Local restricted builds use project-contained compiler caches. The official SwiftPM release build can be checked separately when the task terminal cannot run the stock Raycast Xcode workflow. With Swift Build, `-debug-info-format none` avoids an environment-denied dSYM step; this workaround does not replace the stock CI gate. The interactive development watcher has built the real helper and generated interfaces inside the owner's Raycast session.

## Recorded Comet regression

The temporary development probe validated a manually prepared, maximized source window before mutation, then recorded numeric AX/WindowServer geometry through the production transfer session and after completion. A malformed source aborted the transfer test. Three runs passed in both directions. The Comet-specific UI/native instrumentation was removed after the fix; the local reference patch and reports are outside the extension checkout.

The permanent headless regression models a resize acknowledged before animation completes, then canceled by an immediate position write. It proves that the phased transfer waits for visible completion. Other cases cover independent axis centering, shrinking, position retry, invalidated exposed-point identity and rejection of an equal split between displays.

For a new desktop reproduction, prepare and verify the source geometry independently, record actual destination bounds and delayed readback, and change one external condition at a time. An attempted restoration of an already malformed window is not a valid test of maximization preservation.

## Desktop acceptance

Record Raycast/macOS version, account type, display arrangement, app names, expected/actual numeric geometry, counts and timings. Use disposable windows before mixed-app tests. Keep document contents, titles and credentials out of evidence.

- [ ] List Displays: compare names, numbers, UUIDs, logical points, mode pixels, origins and work areas.
- [ ] Move, Swap, Gather, Next and Previous: verify route selection, snapshot routing, arrival and final screen state with the final source revision.
- [ ] Next/Previous: pointer on a different display from the focused window; Root Search and hotkey invocation; three-display wrap.
- [ ] Maximized work-area windows remain maximized on the destination. Ordinary windows shrink when needed and preserve horizontal-only, vertical-only and two-axis centering.
- [ ] Test size/position preferences, bounds disabled and notifications disabled; warnings must remain visible.
- [ ] Finder, Preview, native apps, browsers, Electron and Office; fixed/minimum sizes; multiple same-app windows; identical and spanning geometries.
- [ ] App animations: one setter must not cancel an in-progress resize/move. Check actual settled geometry, not only AX success codes.
- [ ] Moom or another manager: report constraints and later adjustments without persistent enforcement or bounce-back for an AX read error.
- [ ] Closed/minimized/hidden window, unresponsive app, concurrent commands, disconnected display and changed Dock/work area. Check partial summaries and rollback verification.
- [ ] Different scaling, portrait, negative/above-primary layouts, identical monitors, reconnect/primary change, mirror mode and one display.
- [ ] Ordinary maximization versus distinguishable native fullscreen; inactive-Space identity limits; Stage Manager off/on.
- [ ] First-use Accessibility grant/denial and requesting-app attribution; window bounds without Screen Recording.
- [ ] Actual Raycast Free and Pro; physical Apple Silicon and Intel runtime within supported macOS versions.

## Publication gates

- [x] Final native correction passes stock ARM/Intel CI and relevant desktop regression tests; see the exact commit/run in VALIDATION.md.
- [x] Outstanding limitations were disclosed and the owner authorized proceeding.
- [x] Undo remains deferred unless safe cross-invocation identity/lifecycle is demonstrated.
- [ ] Recheck current author/profile, slug, distinct value and Store requirements; capture real screenshots without private content.
- [x] Owner reviewed the final evidence and authorized public visibility and Store submission on December 1, 2026.
