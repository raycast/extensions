# Validation report — development preview

## Current status

The canonical public repository is https://github.com/emaba/raycast-display-manager. Six commands are implemented, with Undo deferred. The correction at `fcf8cac` passed the desktop checks described below and stock CI on ARM and Intel. After reviewing the final evidence and limitations, the owner authorized stable local installation, public repository visibility and Store submission on December 1, 2026. Store approval remains external to this project.

The owner reported a Comet window remaining on the built-in display and an unexpectedly wide, short frame. A temporary controlled single-window test validated a manually prepared, maximized source window before any mutation, then recorded numeric AX/WindowServer geometry throughout the transfer and afterward. An invalid starting frame aborted the transfer test. The regression passed and the temporary probe was removed from the shipped source/UI. Earlier automatic fixture-restoration attempts are diagnostic observations, not successful transfer tests.

## December 1 findings

The live Apple Silicon/Pro session has PA279CRV as display 1, 3008 × 1692 logical points, with work area `(0,30,3008,1662)`. The built-in display is display 2 at `(-2056,182,2056,1329)`. Its work area varies by one point with menu-bar state, observed as `(-2056,220,2056,1291)` and `(-2056,221,2056,1290)`.

- The owner clarified that fullscreen means maximized within the usable work area, not native fullscreen in a separate Space.
- Static inspection found sequential fixed waits, repeated expensive display metadata reads, and top-left mapping that lost centering when actual sizes differed.
- Geometry now recognizes maximized windows, preserves centering independently per axis, clamps normal sizes after rounding, and avoids cumulative size truncation on repeated round trips.
- AXPosition sometimes returns `cannotComplete` after moving Firefox even when the same WindowServer window ID has arrived. An earlier rollback caused the visible bounce-back observed by the owner. Post-write verification now follows that operation-local WindowServer ID instead of requiring AXPosition readback.
- Moom runs on the owner's Mac. The owner accepted later external-manager adjustments, but this does not establish Moom as the cause of the malformed geometry. The owner manually closed Moom; the malformed-frame restoration behavior reproduced without it.
- Rapid size/position writes returned success while the visible size stayed 3008 × 638. Detailed readback showed a size request taking effect in AX, followed by the position write restoring the prior dimensions. This is a request-ordering defect, not proof that the app refused resizing.
- Separating diagnostic fixture writes allowed a verified starting frame of `(-2056,221,2056,1290)`. With the earlier transfer implementation, moving that valid maximized source requested `(0,30,3008,1662)` but ended at `(118,142,2838,1596)`, reproducing the transfer defect from a valid source.
- The transfer implementation now separates shrink, move, destination resize and final positioning. Each write waits for visible geometry to settle before the next write. Rollback uses the same ordering. Polling is shared; it does not add a fixed wait for every window.
- A regression test models an acknowledged asynchronous resize canceled by a following position write. It reproduces the failure with immediate writes and passes with the phased implementation.

Automatic fixture restoration was removed from the probe so preparation cannot be confused with the transfer under test. The owner then prepared the source window; the phased implementation passed three controlled Comet transfers, each validating the actual starting frame before mutation.

## Controlled Comet regression passed

The final controlled retest used U28E590 as display 1, with work area `(0,30,3136,1734)`, and the built-in display at `(-2056,467)` with work area near `(-2056,505,2056,1291)`. This differs from the earlier PA279CRV arrangement; do not describe the two hardware setups as a controlled performance comparison. Moom was absent from the running-app inventory during the final controlled cycle.

| Direction       | Verified starting WindowServer frame | Verified final frame    | Result         |
| --------------- | ------------------------------------ | ----------------------- | -------------- |
| 2 → 1           | `(-2056,506,2056,1290)`              | `(0,30,3136,1734)`      | moved:verified |
| 1 → 2           | `(0,30,3136,1734)`                   | `(-2056,506,2056,1290)` | moved:verified |
| 2 → 1, repeated | `(-2056,506,2056,1290)`              | `(0,30,3136,1734)`      | moved:verified |

Each probe refused an invalid starting frame, used the production transfer session, and sampled both APIs after completion. The settled size remained correct in delayed samples through roughly 1.5 seconds after transfer. A one-point menu-bar/work-area difference is within verification tolerance. The first run's transfer sampling interval was about 1.36 seconds; probe readbacks and deliberate diagnostic sample waits are not a benchmark of bulk operation time. Only Comet was mutated by these probes.

## Final geometry and mixed-app checks

Four freshly launched disposable windows were checked before the operation: a maximized frame exactly matching the primary work area, a horizontally centered window, a vertically centered window, and an ordinary 2300 × 1500 window larger than the destination. After Swap, the fixture's own AppKit readback verified:

| Fixture                | Settled built-in-display frame | Check                                                            |
| ---------------------- | ------------------------------ | ---------------------------------------------------------------- |
| Maximized              | `(-2056,506,2056,1290)`        | Fills the usable work area.                                      |
| Horizontal center only | `(-1323,595,590,447)`          | Horizontal center exact; vertical placement remains independent. |
| Vertical center only   | `(-1958,965,524,372)`          | Vertical center exact; horizontal placement remains independent. |
| Large ordinary window  | `(-1997,635,1508,1117)`        | Both dimensions reduced; every edge contained.                   |

Later desktop reports exposed three identical maximized Firefox frames. The original ambiguity skip was therefore a real omission. Public same-frame hit testing now identifies the exposed window, revalidates that exact association before writing, and revisits remaining original IDs after front windows move. It never binds an unmatched tiny CG overlay to a differently sized AX parent. Passes are bounded and preserve original source routes for Swap.

| Later operation                           | Moved / failed / skipped / constrained | Native time | Interpretation                                                                     |
| ----------------------------------------- | -------------------------------------- | ----------- | ---------------------------------------------------------------------------------- |
| Next, before the ambiguity correction     | 39 / 0 / 6 / 1                         | 9395 ms     | Zero failures did not mean all windows moved; unresolved windows were skipped.     |
| Previous, before the ambiguity correction | 39 / 0 / 3 / 0                         | 5512 ms     | Same distinction applies.                                                          |
| Residual Move 1 → 2                       | 6 / 0 / 0 / 0                          | 3726 ms     | Three Firefox, two TextEdit and one Claude window transferred.                     |
| Final Swap 1 ↔ 2                          | 42 / 0 / 2 / 0                         | 11050 ms    | One system-dialog exclusion and one transient ambiguity were reported, not hidden. |
| Final Gather to 1                         | 42 / 0 / 1 / 0                         | 9668 ms     | The excluded record was a nonmodal AXSystemDialog belonging to ChatGPT.            |

A following attempt to move residual display-1 windows found no windows in scope. After the final Gather, the test app was quit and Moom was reopened. A fresh read-only inspection then found **zero eligible and zero skipped application records on display 2**. All three Firefox CG records were on display 1; a static inspection can mark the occluded pair ambiguous without implying they remain on the wrong screen.

The 42-window totals include the four disposable test windows. The temporary Comet-specific probe was removed from the shipped source/UI after recording the regression. Its local reference patch and numeric reports are retained outside the extension checkout. The six product commands remain unchanged.

An experiment with a 150 ms AX setter timeout caused two TextEdit failures. The reliable 500 ms per-window setter timeout was restored. Bulk operations remain app-dependent: the final 42-window Gather took about 9.7 seconds, and the final Swap about 11.1 seconds. No instant-transfer or controlled percentage-speedup claim is made.

## Intermediate desktop measurements

These results preceded the latest animation-ordering fix and are historical evidence, not proof of the final revision. Moom was active. Counts are moved/failed/skipped/constrained.

| Operation   | Counts         | Total native time | Notes                                                                                                                                               |
| ----------- | -------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gather to 1 | 36 / 0 / 3 / 4 | 6060 ms           | A subsequent inspection found no eligible records on display 2 at that moment; Firefox was on display 1.                                            |
| Next        | 40 / 0 / 3 / 6 | 7639 ms           | Included four disposable geometry windows.                                                                                                          |
| Previous    | 39 / 1 / 1 / 4 | 7968 ms           | Comet exceeded the target edge and an earlier rollback attempted to return it. The owner subsequently reported it remaining on the built-in screen. |

Do not claim a speedup percentage: no controlled timing baseline was recorded for the original sequential implementation. App API waits, discovery and total transfer time are now logged separately. Up to four apps can answer concurrently while requests within one app remain serialized.

## Earlier desktop evidence

On November 27, with U28E590 as display 1 and the built-in display as display 2, the owner confirmed an initial two-window transfer. A later cycle logged Swap 28/0/7, Next 2/0/7, Previous 2/0/7 and Gather 28/0/0 (moved/failed/skipped), with remaining geometry differences. The owner confirmed the built-in display was empty after that Gather. A subsequent diagnostic Swap logged 29/0/6. Those observations do not describe the current hardware or the current source revision.

The owner later reported a Preview window remaining after Gather. That run classified one Preview record as nonstandard. Role/subrole/modal/settable-status diagnostics were added. On December 1, three ordinary Preview windows were eligible and transferred in intermediate runs; the exact formerly skipped window has not been reproduced. Do not mark the original subrole case fixed solely from those later normal-window transfers.

## Association limits

Initial same-process CG/AX matching remains conservative. Earlier current-desktop snapshots had five unmatched and two ambiguous Firefox records; those exact exclusions did not persist unchanged in the later setup. A later snapshot found two identical small ChatGPT records. Public read-only hit testing associated the exposed front record; the fully occluded one had no exposed point. The validated same-frame exposed-point path is now used for mutation with a second identity check, while unmatched frames remain excluded. Fully occluded unresolved records and unsupported window roles remain limitations, not evidence that the owner's apps were on inactive Spaces.

## Automated and build evidence

- Current tests: two argument cases; 23 focused geometry assertions plus 372 preference/bounds combinations; 21 transfer scenarios, including independent centering, minimum sizes, containment refusal, delayed visible readback, rollback, closed/minimized windows, display changes, shared polling, capped app concurrency and animation cancellation.
- The final correction at `fcf8cac` passed local tests, lint, bridge-generated TypeScript checks and an official SwiftPM release build with the real macros/generated entry point.
- Stock CI at `fcf8cac81156b2d3d46bbeaf8dc8ff1642cb4ee9` passed on both `macos-26` (ARM) and `macos-26-intel`: lint, tests, distribution build, type checking and artifact upload. Run: https://github.com/emaba/raycast-display-manager/actions/runs/46753957826. These checks verify compilation and the automated scenarios; they do not establish physical Intel desktop behavior.
- Historical commit `02c0afb`: stock Raycast build, lint, type checking, tests and artifact upload passed on ARM and Intel: https://github.com/emaba/raycast-display-manager/actions/runs/46058266566. This does not certify the latest correction.
- The headless task process returns no interactive NSScreen entries and lacks desktop AX trust. Actual desktop proof must come from the Raycast session.

## Remaining gates

Stock CI is complete at the reviewed source commit. The test app is closed, Moom is restored, and no application windows were detected on the built-in screen at the final inspection. The owner approved proceeding with the disclosed limitations. Raycast Free, physical Intel runtime, Stage Manager, inactive Spaces, permission attribution/first-use behavior, three-display wrapping and the wider monitor/app matrix remain unverified; publication authorization does not turn these into passed tests.

The owner stopped the development watcher. The optimized distribution artifact from the successful ARM CI job was installed into the existing local registration; all 16 payload files were verified byte-for-byte, and the universal native helper was made executable. List Displays then launched successfully in Raycast with both connected displays. A backup of the preceding local installation is retained outside this repository. Store installation and updates will replace this locally managed setup after approval.
