# Review of the transfer correction

## Assessment

| Dimension        | Rating                             | Evidence and limits                                                                                                                                                                                        |
| ---------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security/privacy | Good within reviewed scope         | Public APIs; no title/content/image/credential reads; exact live AX references and operation-local CG IDs. No new dependency, service or networking path.                                                  |
| Correctness      | Verified for covered cases         | Real Comet maximized transfers in both directions, four independent geometry fixtures, Firefox overlap recovery, final Gather and 21 transfer scenarios. Broader desktop coverage is still a release gate. |
| Performance      | Bounded, with material app latency | Shared polling, four-app concurrency, no repeated AX preflight geometry, lightweight topology checks and per-app timings. The final 42-window Gather still took about 9.7 seconds.                         |
| Maintainability  | Good                               | Geometry intent, transfer transitions and native adapters are separate. Six thin command entry points remain; temporary app-specific instrumentation was removed.                                          |

## Positive observations

- `WindowPlacement.swift:14` makes maximization and independent centering explicit. Actual accepted sizes are used for final positioning; nearest-point rounding avoids cumulative truncation.
- `WindowTransfer.swift:144` separates writes with visible settling phases. The animation-cancellation regression reproduces the former failure and verifies the fix. Setter acknowledgment is never treated as proof of movement.
- `WindowTransfer.swift:104` requires the destination to have strictly greater overlap than other displays. A 50/50 spanning frame cannot count as successful arrival.
- `WindowEngine.swift:186` uses exposed rectangles, PID and exact AX-reference membership for hit testing. Only same-frame candidates are eligible for mutation, preventing a tiny unmatched overlay from selecting its larger AX parent.
- `WindowEngine.swift:388` revalidates exposed-point identity before the first write. `WindowEngine.swift:453` retains the original ID/frame/route scope across discovery passes, avoiding reverse transfers during Swap.
- The file lock excludes overlapping commands. AX references are serialized within each app; tests verify the four-app concurrency cap and no same-app concurrency. No window is reassociated by title or geometry after writing.

## Remaining non-blocking findings and release gates

1. **P2 — Some visibility/identity cases remain conservative.** `WindowEngine.swift:237` can defer or skip windows that have no unambiguous same-frame association or exposed point. Fully occluded cases covered by an excluded/unmoving window and exotic transparent/custom windows are not universally solved. Keep skipped counts visible and retain this limitation; do not broaden mutation using guessed identities or private window-ID APIs.
2. **P2 — Deep stacks and slow app replies remain costly.** `WindowEngine.swift:461` may rediscover pending records across bounded passes. App-local writes remain serialized for safety. Profiling identifies real costs, but a universal fast-transfer claim is unsupported. An aggressively shorter timeout produced TextEdit failures and was not retained.
3. **Validation — Store readiness is separate.** Raycast Free, physical Intel runtime, Stage Manager, inactive Spaces, three-display wrapping and permission edge cases remain unverified. ARM/Intel CI compilation alone cannot establish those behaviors. Owner review remains required before public/Store publication.

No unresolved critical defect was identified in the reviewed correction paths. This is a scoped review and evidence report, not a guarantee for every macOS application/window type.
