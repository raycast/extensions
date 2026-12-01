# Architecture

## Responsibilities

The six TypeScript commands define Raycast entry points, validate display numbers, close Raycast to restore focus, invoke the official Swift bridge and present operation summaries. No Pro-only WindowManagement API or external runtime dependency is used.

The native code has three responsibilities:

- `WindowEngine.swift` adapts public AppKit, Accessibility and Core Graphics APIs, enumerates displays and candidates, builds routes, runs the operation lock and reports results. Blocking AX calls run off the main actor; AppKit display access stays on the main actor.
- `WindowPlacement.swift` expresses geometry intent: maximized work-area filling, proportional/absolute sizing, containment and independent horizontal/vertical centering. It recalculates positioning from the size an application accepts.
- `WindowTransfer.swift` coordinates bounded requests and verification through a small injectable access protocol. It has no application names, AX objects, Raycast dependency or desktop access. Deterministic tests exercise actual transition behavior, delays, errors and concurrency.

`Geometry.swift` contains shared rectangle operations, the documented limits of the native-fullscreen geometry heuristic and exposed-region calculations used by read-only diagnostics. There is no networking or background service in the extension.

## Identification and verification

A window must initially have an unambiguous same-process AX/WindowServer association: either a unique frame match or an exposed-point hit returning one of the same-frame AX candidates. A hit never substitutes a differently sized parent window for an unmatched CG record. The operation retains that exact live AX reference and the corresponding public CG window ID. It never relocates a mutation target using a title or a fresh geometry search after writing.

After a write, WindowServer bounds for that same ID and PID verify the actual destination and final geometry. AXPosition can temporarily stop answering after a display transition, including in Firefox. Treating that read error as a failed transfer caused visible bounce-back in desktop testing. Verification therefore does not require AX readback after writing. Discovery reads AX geometry once. Before mutation the same CG ID, PID and original frame are checked again. An exposed-point association is also revalidated against current z-order and the exact AX reference; a changed association receives no writes.

The placement first requests the intended frame. Shrink, move, destination resize and final positioning are separate phases. Each waits for visible geometry to settle before the next write, since an immediate position write can cancel an acknowledged but still animating resize. Constrained sizes get extra settling time before positioning. One final position correction uses actual accepted dimensions, preserving independent axis centering and containment where possible. Exact frames and constrained frames are reported separately. An app/window-manager refusal to fit is explicit and does not undo an otherwise verified transfer. An unverified destination can trigger best-effort rollback, checked against the same WindowServer ID. A closed/hidden window receives no further writes.

The operation polls windows together and permits up to four apps to answer concurrently. Each app's references remain serialized. The immutable AX reference wrapper is explicitly Sendable only under that dispatch rule; a concurrency test checks the rule and concurrency cap. There is no unbounded task creation, retry loop or per-window fixed sleep.

A lightweight display/work-area comparison stops pending operations after topology changes. One WindowServer snapshot serves each polling pass; expensive display names, UUIDs and mode data are not refreshed per window. Timing logs distinguish discovery, transfer and aggregate per-app API waits.

## Geometry and external managers

“Maximized” means matching the usable source work area within a small point tolerance. It requests the destination work area even when proportional scaling is disabled. Normal windows follow the existing size preference, shrink if containment is enabled and retain centering independently per axis. Nearest-point rounding avoids accumulating truncation on repeated monitor round trips; sizes are clamped after rounding.

The owner runs Moom and explicitly accepted later adjustments by other managers. The extension requests its intended geometry and reports the observed result; it does not persistently enforce a layout or modify another manager's settings. The wide, short Comet-frame regression was reproduced without Moom. Rapid size/position writes canceled pending animation; phased writes passed three controlled maximized Comet transfers in both directions. Moom's presence was not treated as an explanation for the defect.

Native macOS fullscreen uses separate Spaces and remains outside the feature scope. A narrow full-display-versus-work-area heuristic is used only where public geometry distinguishes it; no undocumented AXFullScreen attribute is used.

## Conservative eligibility limits

Only standard, movable, non-minimized on-screen windows belonging to regular visible apps are included. Exposed identical geometries can be resolved through public hit testing, with PID, same-frame membership and exact AX-reference checks. Fully occluded candidates are deferred while front windows move. Discovery passes retain the original CG IDs, frames and routes so a moved window cannot be swapped back accidentally. Exposed ambiguous windows are handled before ordinary incoming windows can cover them. Remaining unresolved candidates are skipped; no window raising, app activation or private ID accessor is used. Current-desktop AX/WindowServer association omissions have been observed and remain a limitation, not evidence that the owner's windows belong to inactive Spaces. Inactive Spaces and Stage Manager are not promised.

Development diagnostics use the same public AXUIElementCopyElementAtPosition/AXWindow association checks. Three stacked maximized Firefox windows were initially skipped; exposed-point discovery plus subsequent passes moved them successfully. A static read-only inspection can still show occluded candidates as ambiguous because it does not move the windows that cover them. This is distinct from a command's final skipped count.

## Undo remains deferred

The official CLI starts a new helper process for each invocation. An operation-local AX reference or CG window ID does not establish safe identity for a later Undo command. PID, titles and saved bounds can repeat, and application-provided AXIdentifier values have not been established as unique lifetime identifiers for arbitrary apps. The private `_AXUIElementGetWindow` accessor is excluded. No placeholder Undo command or unvalidated persistent helper is added.

## Build and privacy

The official Swift bridge is pinned with a lockfile. Its generator omits Swift input dependencies from generated interface commands; prebuild/predev hooks invalidate only generated interfaces while retaining compiled dependencies. The legacy ApplicationServices import is marked pre-concurrency for Swift 6 C constants.

Runtime code uses public AppKit/NSScreen, ApplicationServices/AXUIElement, Core Graphics and a POSIX advisory file lock. It does not read window titles, document text, screenshots, credentials or private keys. Logs contain app names, numeric bounds, counts, API error statuses and timing only. No external runtime window manager, Homebrew installation, network service or persistent helper is required.

## References

- https://github.com/raycast/extensions-swift-tools
- https://developers.raycast.com/api-reference/window-management
- https://developers.raycast.com/information/manifest
- https://developer.apple.com/documentation/applicationservices/axuielement
- https://developer.apple.com/documentation/coregraphics/cgwindowlistcopywindowinfo(_:_:)
- https://developer.apple.com/documentation/applicationservices/kaxidentifierattribute
