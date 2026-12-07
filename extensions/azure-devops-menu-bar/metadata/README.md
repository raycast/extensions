# Store screenshots

The final images must be captured on macOS with Raycast. Do not publish the fixture as a screenshot or substitute generated UI. Run `npm ci`, then `npm run dev:demo` from the repository; it creates and watches an isolated development extension with no PAT preferences, no polling, no event HUDs and synthetic content. Its temporary path is printed. The source checkout's demo module always exports `undefined`; the fixture is copied only into the separate development build and is additionally gated on `environment.isDevelopment`.

1. Assign a hotkey to Raycast's **Capture Window** command. In its preferences pick a high-contrast wallpaper that will be the same for all three shots. Quit or hide unrelated apps and unrelated menu-bar items; ensure no identifying menu-bar details are visible.
2. Launch the isolated development commands in Raycast and compose each shot below. Press the Capture Window hotkey and enable **Save to Metadata**. Capture the opened menu bar popover for the overview if supported by your Raycast build; if Capture Window cannot capture the popover, use the live **Pipelines** window with the extension's menu indicator visible if possible and confirm an acceptable menu-bar overview with the Store reviewer. Do not composite or retouch other apps into the capture.
3. Copy the saved PNGs from the demo's `metadata/` to this `metadata/` directory and use these names:

   | File                | Composition                                                                  |
   | ------------------- | ---------------------------------------------------------------------------- |
   | `menu-bar.png`      | Menu-bar overview with review count, actionable requests and pipeline states |
   | `pull-requests.png` | PR evidence showing a repository/assignment filter and matching rows         |
   | `pipelines.png`     | Actionable requests and recent build results in the Pipelines list           |

4. Verify all three are **2000 × 1250**, **16:10**, PNG. Inspect them for accidentally visible account, tenant, network or device data. `npm run check:store` validates file presence and dimensions. Stop the demo watcher and remove the isolated demo from Raycast when done.
