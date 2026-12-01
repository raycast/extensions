# Display Manager for Raycast

Move groups of macOS windows between connected displays, keeping their relative positions and sizes. Uses public AppKit, Accessibility and Core Graphics APIs through [Raycast's official Swift bridge](https://github.com/raycast/extensions-swift-tools).

Move, swap and gather eligible windows using six commands. Maximized windows fill the destination work area; ordinary windows preserve the selected position/size policy and can shrink to fit. See [VALIDATION.md](VALIDATION.md) for verified results and [TESTING.md](TESTING.md) for the broader acceptance matrix. The canonical public source is [emaba/raycast-display-manager](https://github.com/emaba/raycast-display-manager). Store availability is subject to Raycast review.

## Commands

| Command                              | Root Search arguments         | Behavior                                                                                                              |
| ------------------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Move All Windows                     | From Display, To Display      | Move eligible on-screen windows between two numbered displays.                                                        |
| Move All Windows to Next Display     | None                          | Move windows from the focused window's display to the next display, wrapping around.                                  |
| Move All Windows to Previous Display | None                          | Same, in reverse order.                                                                                               |
| Swap Displays                        | First Display, Second Display | Exchange two groups from one pre-move snapshot.                                                                       |
| Gather All Windows                   | To Display                    | Gather eligible on-screen windows from every other display.                                                           |
| List Displays                        | None                          | Show numbers, names, logical dimensions, video-mode pixel dimensions, coordinates, work areas, session IDs and UUIDs. |

Assign global hotkeys in Raycast Settings > Extensions. Commands with arguments use Raycast's native Root Search argument fields. Run List Displays first; enter positive display numbers such as `1` and `2`.

Display 1 is the primary screen. Other displays are ordered left to right, then top to bottom, with the session display ID as a tie breaker. Numbers are deterministic for an unchanged configuration; reconnecting or rearranging screens can change them. Video-mode pixels describe the render buffer, which can exceed the physical panel resolution under scaling. Coordinates are logical points with the primary display's top-left as origin. Negative coordinates are valid. Mirroring may expose only one logical display, which cannot be used for transfers.

Next/previous closes the Raycast window, waits briefly for the previous app to regain focus and reads its focused Accessibility window. It never falls back to the mouse pointer. If focus cannot be resolved, use the explicit source/destination command. No app activation or window-raise action is used by the native engine.

## Preferences

| Preference                 | Default | Behavior                                                                                            |
| -------------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| Preserve relative position | Enabled | Preserves relative placement and centering independently on each axis. Disable to center both axes. |
| Preserve relative size     | Enabled | Scales width and height independently; disable to preserve logical size.                            |
| Keep within display bounds | Enabled | Requests a size/position within the work area, accounting for Dock and menu bar.                    |
| Show successful summaries  | Enabled | Shows counts in a HUD. Errors, skipped windows and warnings are always reported.                    |

Maximized means filling the usable work area, not native macOS fullscreen in a separate Space. A maximized source window requests the entire destination work area, independently of the size-scaling preference. Ordinary windows retain the selected size policy and shrink when needed to fit with bounds enabled. Centering is recognized independently on each axis and reapplied using the size the app actually accepts.

Applications can impose minimum sizes, refuse moves or resize asynchronously. An unambiguous initial same-process AX/WindowServer association identifies the live reference. After writing, the same operation-local WindowServer ID verifies the visible destination and geometry. Verification does not depend on apps continuing to answer AXPosition after the move. An AX read failure alone never transfers an arrived window back to its source.

Shrink, move, resize and final positioning run as separate phases, waiting for visible geometry to settle so a position write cannot cancel an in-progress resize. A post-arrival size request and one position correction handle app size constraints. A geometry difference is reported as constrained. If an app or another window manager refuses containment, the transfer remains on the destination and the bounds refusal is reported; the extension does not repeatedly fight external adjustments. Only an unverified destination triggers best-effort rollback, using the original live AX reference and checking WindowServer geometry. Later Moom or other window-manager changes are not overridden persistently.

Up to four apps can answer independently, with requests within one app serialized and one shared polling delay. Operations are not atomic. Concurrent commands are rejected by the extension's file lock. Local logs include operation, discovery and transfer durations plus aggregate time spent on each app's window APIs.

## Eligibility and limitations

- Only on-screen standard, movable, non-minimized windows belonging to regular, visible apps are eligible. Raycast and system/background apps are excluded.
- Matching uses PID and bounds conservatively. Same-frame windows can be disambiguated through a public exposed-point hit, revalidated before writing. Occluded candidates are revisited after front windows move, retaining the original IDs/routes for Swap. Still-unresolved records are skipped. Multiple windows in one app can be moved.
- Counts cover on-screen records on source displays. Minimized, hidden and inactive-Space windows are outside that scope, rather than included in the skipped total. Uninspectable source records are skipped and reported.
- Inactive Spaces are unsupported. No Space-switching/private WindowServer APIs are used. Identical geometry across Spaces can cause conservative skips. Public APIs do not provide a robust Space-membership guarantee; test this limitation on your configuration.
- Stage Manager is unverified. Some off-stage windows may be omitted or exposed differently. Do not assume all windows in a Stage Manager group are covered.
- Disconnecting a screen or changing work areas during a transfer stops further moves and produces a warning. Already moved windows remain where they were transferred.
- Ordinary maximized windows remain eligible, including when Dock/menu auto-hide makes the work area equal the display bounds. Only geometry matching full display bounds while differing from the work area is treated as likely native fullscreen. This public-geometry heuristic cannot identify fullscreen state exactly; a manually sized borderless window can be indistinguishable, and auto-hidden system UI can make fullscreen detection unavailable. The undocumented `AXFullScreen` attribute is not used.
- Fullscreen and minimized inclusion preferences are deliberately absent: reliable behavior has not been demonstrated.
- Undo is not exposed. Cross-process identity and safe restoration have not been established with the chosen public APIs. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Privacy and permissions

Window moves require macOS Accessibility permission. On the first attempt, review the requesting application in System Settings > Privacy & Security > Accessibility (called Device Control and Data Access on macOS 27), enable it and retry. Helper permission attribution still needs validation inside Raycast; do not assume permission granted to a terminal also covers Raycast. List Displays does not require Accessibility.

No screen images, window titles, document content, credentials, telemetry, networking or cloud service are used by this extension's runtime code. Screen Recording is not requested; confirm that window bounds metadata is sufficient on the tested macOS version. The operation lock is the only persistent native runtime file. No external window manager, Homebrew installation or background service is required.

The implementation never imports Raycast's Pro-only `WindowManagement` API. This supports the design goal of Raycast Free compatibility; testing under a Free account is still required. Native Swift support does not guarantee Store approval.

## Development and installation

Requires macOS 13+ within Raycast's supported versions, Raycast, Node.js 24 LTS/npm and Xcode with a Swift 6 toolchain compatible with the locked Swift bridge dependencies. The official bridge documents Xcode 16.3+; current dependency compatibility must be established by the build. Xcode is for building/development, not an intended dependency for Store users.

From the project folder, these commands work in fish:

```fish
npm ci
npm test
npm run lint
npm run build
npm run typecheck
npm run dev
```

`npm run dev` registers the extension for development in Raycast. Alternatively use Raycast's Import Extension command and select this folder. To replace the watched development output with an optimized local build, stop the development process and run `npx ray build -e dist` without the project's `-o dist` override; the default CLI output updates the locally registered extension. The watch process is not required for subsequent use. This remains a locally managed installation until replaced with the Store version.

`swift:../swift` imports trigger the official CLI's native compilation and generated interfaces. Do not add `@main` or `main.swift` to the Swift executable target; those belong to the bridge generator. Keep both `package-lock.json` and `swift/Package.resolved` committed.

In development builds, List Displays performs a read-only eligibility inspection and offers Inspect Window Eligibility in its Actions menu. Reports contain application names and numeric bounds, never window titles or contents. Local logs also retain operation counts, skip reasons and geometry differences for diagnosis.

The bridge version pinned here omits Swift input dependencies from its TypeScript generator build command, which can leave generated interfaces stale after changing exported functions. The prebuild/predev hooks invalidate only the generated interfaces while retaining compiled dependencies. After changing exported Swift signatures during a running watch session, restart `npm run dev`, or run `npm run refresh:swift` before the next rebuild.

The GitHub Actions workflow builds and checks both macOS ARM and Intel runners. CI cannot prove desktop Accessibility behavior, inactive Spaces behavior, or a Free subscription's runtime behavior.

## Release process

Keep this repository as the canonical source. Record tested scenarios and remaining limitations in [TESTING.md](TESTING.md) and [VALIDATION.md](VALIDATION.md), prepare real Store screenshots and verify author/profile metadata. The owner reviewed the final evidence and authorized local installation, public repository visibility and Store submission on December 1, 2026. A standalone source repository is separate from the required submission PR in [raycast/extensions](https://github.com/raycast/extensions).

Submit through the publish script or an equivalent pull request to the official repository. Store acceptance is subject to [Raycast's guidelines](https://manual.raycast.com/extensions-guidelines) and [technical review](https://developers.raycast.com/basics/prepare-an-extension-for-store). Native calls use public APIs and the official bridge. Raycast Free runtime remains unverified; the extension does not import the Pro-only Window Management API.

## License

MIT. See [LICENSE](LICENSE).
