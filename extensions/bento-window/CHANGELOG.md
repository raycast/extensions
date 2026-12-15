# Bento Window Changelog

## [Single-Pass Concurrent Tiling & Reliability] - {PR_MERGE_DATE}

- **Single-pass concurrent Swift helper.** Collapsed the multi-process helper calls into a single `executeTile` invocation with per-PID concurrent AX probing, moving, and in-process readback — cutting core source lines by over 50% and roughly halving warm tiling latency
- **Per-display toggle snapshots.** Snapshots are now keyed by stable display ID (`CGDirectDisplayID`, plus app name in Auto Tile), so tiling a second monitor never clobbers the first monitor's restore point
- **More reliable matching & window filtering.** Upgraded CG↔AX window matching to exact minimum-weight maximum-cardinality matching with deterministic per-PID ID sorting (preventing same-bounds invisible overlay windows from flipping IDs), added per-app 0.4 s AX timeouts, native `AXFullScreen` and dialog/floating subrole filtering, narrow-portrait menubar correction, and readback-verified error handling for apps with minimum-width constraints (such as Chromium-based browsers)
- **Lightweight HUD feedback.** Switched status messages to `showHUD` so global-hotkey invocations surface clear feedback (including partial failure and 10-window truncation counts), while keeping the actionable Accessibility settings toast when permission is missing
- **5-window layout.** Updated the 5-window grid to a 4-column 50/50 split (`2×2` small tiles on the left, half-screen main tile on the right) to match the documented layout

## [Much Faster Tiling] - 2026-09-25

- **Tiling is about 4× faster.** Every window read and move used to go through System Events via AppleScript, which handles one request at a time at roughly 30 ms each — ten windows took close to four seconds and visibly landed one by one. Windows are now read and moved by a small Swift helper that calls the Accessibility API directly, so the same nine-window grid goes from about 3.7 s to under 0.8 s, and restoring drops from 3.5 s to about 0.5 s. Nothing changes in how you use it or in the permissions it needs

## [No Pro Required & Portrait Grids] - 2026-09-13

- **Works without a Raycast Pro subscription.** Bento Window used to depend on the Pro-gated Window Management API, which left every command unavailable on a free account. It now enumerates windows through CGWindowList and moves them through the Accessibility API instead, so anyone can use it. It needs Accessibility permission for Raycast — System Settings → Privacy & Security → Accessibility — and the first run offers a shortcut straight there if the permission is missing
- **Portrait displays now get portrait grids.** The layouts were tuned for landscape screens, so two windows on a portrait display used to become two slivers side by side. Each layout is now measured against its own transpose and the better-fitting one wins: two windows stack, 6 becomes 2×3 instead of 3×2, and landscape screens keep the exact layouts they had
- **Fixed:** windows that cannot be resized or moved — fixed-size utility windows, dialogs, floating panels — no longer take a grid slot and leave a hole in it. They are now filtered out before the layout is picked, so the grid is built from the windows that can actually fill it
- **Fixed:** Auto Tile no longer gives up on the first configured app that happens to have a window on screen. If every window of that app is fixed-size, it moves on to the next configured app; with no apps configured, it picks the frontmost window that can actually be tiled
- **Fixed:** apps whose main window sits under an invisible overlay window with the very same bounds (Lark/Feishu draws its watermark that way) never moved: the overlay was picked as the target and silently ignored the resize. Only windows that can actually be resized and moved are considered when the target is located
- **Fixed:** a window could stop a few dozen pixels short of its slot, at an in-between size, when its app had `AXEnhancedUserInterface` switched on by some assistive client — macOS then animates every frame change, and the position write landed on a half-finished resize. The flag is now turned off for the duration of the move and restored afterwards, the same way Rectangle and yabai handle it
- **Fixed:** the grid now fills in slot order — the top row left to right, then the next — instead of one app at a time, which made the tiles appear to land at random
- **Fixed:** two windows of the same app sitting almost on top of each other could swap grid slots, which defeated the creation-order sorting
- **Fixed:** on a multi-display setup the tiled desktop is now the one your pointer is on. It used to be inferred from the window stacking order, which with per-display Spaces regularly picked a screen you weren't working on
- **Fixed:** tiles could overlap or leave a hairline gap when the grid didn't divide the screen evenly

## [Toggle, Stable Order & Excluded Apps] - 2026-08-14

- Toggle: running the same command again restores every window to its original position. If you have dragged windows out of the grid, the same press snaps them back into place instead — and one more press still returns to the original layout
- Windows are now sorted by creation order before grid placement, so the same set of windows always lands in the same slots across repeated invocations
- New Excluded App Names preference — listed apps are never tiled, even by Auto Tile All

## [Initial Release] - 2026-08-13

- Tile multiple windows of the same app into bento‑box grids
- Auto‑adapts layout to window count: 2 (halves), 3 (left two + right big), 4 (2×2), 5 (left 2×2 + right big), 6 (3×2), 7 (4×2 last wide), 8 (4×2), 9 (3×3), 10+ (5×2)
- Two commands: Auto Tile (single app's windows) and Auto Tile All (every tileable window on the active desktop)
- Comma‑separated app priority list with auto‑detect fallback (empty = use focused window's app)
- Targets the desktop the windows are on when multiple desktops are active (multi‑display setups)
- Configurable gap, default 0 for flush tiles
