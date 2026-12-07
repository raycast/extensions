# Store screenshots

The final images must be captured on macOS with Raycast. Do not publish the fixture as a screenshot or substitute generated UI. Run `npm ci`, then `npm run dev:demo` from the repository; it creates and watches an isolated development extension with no PAT preferences, no polling, no event HUDs and synthetic content. Its temporary path is printed. The source checkout's demo module always exports `undefined`; the fixture is copied only into the separate development build and is additionally gated on `environment.isDevelopment`.

1. Assign a hotkey to Raycast's **Capture Window** command. In its preferences pick a high-contrast wallpaper that will be the same for all shots. Quit or hide unrelated apps and unrelated menu-bar items; ensure no identifying menu-bar details are visible.
2. Launch the isolated development commands in Raycast and compose each shot below. Press the Capture Window hotkey and enable **Save to Metadata**. For the optional setup screenshot, open an unconfigured non-demo command and leave all account and credential fields empty. The demo has no required preferences, so it does not show the setup form.
3. Copy the saved PNGs from the demo's `metadata/` to this `metadata/` directory and use these names:

   | File                | Composition                                                                   |
   | ------------------- | ----------------------------------------------------------------------------- |
   | `menu-bar.png`      | Menu-bar overview with review count and actionable pipeline requests          |
   | `pull-requests.png` | PR evidence showing a repository/assignment filter and matching rows          |
   | `pipelines.png`     | Actionable requests and recent build results in the Pipelines list            |
   | `setup.png`         | Optional empty preferences onboarding form with connection and PAT scope help |

4. Verify all captures are **2000 × 1250**, **16:10**, PNG. Inspect them for accidentally visible account, tenant, network or device data. `npm run check:store` validates required file presence and dimensions, but does not check padding or background consistency. Stop the demo watcher and remove the isolated demo from Raycast when done.

The current list views and setup form were captured with Capture Window. Capture Window did not capture the menu-bar popover, so `menu-bar.png` was cropped from a normal synthetic-demo capture and proportionally enlarged onto a 2000 × 1250 canvas using the original wallpaper. Its size and padding pass the upstream image validator, but its background does not pass the cross-image consistency check. A replacement capture or reviewer guidance may be required.
