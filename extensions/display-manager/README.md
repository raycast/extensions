# Display Manager

Move, swap and gather groups of windows across connected macOS displays. Maximized windows fill the destination work area. Ordinary windows can shrink to fit and preserve their horizontal and vertical centering independently.

## Setup

1. Connect at least two displays in extended mode.
2. Run **List Displays** to find their display numbers.
3. Run a window command using those numbers, such as 1 and 2.
4. If macOS requests Accessibility access, review the requesting app in **System Settings > Privacy & Security > Accessibility**, enable it and retry. On macOS 27, this permission is called **Device Control and Data Access**.

Display 1 is the primary screen. Other displays are ordered left to right, then top to bottom. Reconnecting or rearranging screens can change the numbers. Mirroring may expose only one logical display, which cannot be used for transfers.

List Displays can refresh the display information. If loading fails, it shows a persistent error and a **Retry** action. Listing displays does not require Accessibility access. First-use permission attribution for window moves still needs testing across macOS/Raycast configurations.

## Commands

| Command                              | Arguments                     | Behavior                                                                             |
| ------------------------------------ | ----------------------------- | ------------------------------------------------------------------------------------ |
| Move All Windows                     | From Display, To Display      | Move eligible on-screen windows between two numbered displays.                       |
| Move All Windows to Next Display     | None                          | Move windows from the focused window's display to the next display, wrapping around. |
| Move All Windows to Previous Display | None                          | Move windows from the focused window's display to the previous display.              |
| Swap Displays                        | First Display, Second Display | Exchange the original groups of windows on two displays.                             |
| Gather All Windows                   | To Display                    | Gather eligible on-screen windows from the other displays.                           |
| List Displays                        | None                          | Show display numbers, names, dimensions, coordinates, work areas and identifiers.    |

Arguments use Raycast's normal command fields. Assign global shortcuts in **Raycast Settings > Extensions**.

Next/Previous uses the previously focused application's window to choose the source display. If that window cannot be identified, use **Move All Windows** with explicit display numbers.

## Preferences

| Preference                                    | Default | Behavior                                                                                                              |
| --------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------- |
| Preserve relative window position             | Enabled | Preserve placement and recognize centering independently on each axis. Disable to center both axes.                   |
| Scale window size proportionally              | Enabled | Scale width and height to the destination display. Disable to preserve logical size.                                  |
| Keep windows within the destination work area | Enabled | Shrink and position windows within the area available around the Dock and menu bar, where the application permits it. |
| Show successful operation summaries           | Enabled | Show the result after a command. Errors, skips and warnings are always reported.                                      |

Maximized means filling the usable work area. A maximized window requests the entire destination work area regardless of the size-scaling preference.

## Eligibility and limitations

- Commands cover on-screen, standard, movable windows in visible applications. Raycast, system/background apps, minimized windows and hidden apps are excluded. Inactive Spaces and native fullscreen Spaces are unsupported.
- Some applications impose minimum sizes or refuse moves. Another window manager can also change the result. The extension reports geometry differences and does not continually enforce a layout.
- Windows that cannot be identified unambiguously, including some completely covered windows, are skipped. Counts distinguish moved, failed, skipped and constrained results; zero failures does not mean every window moved.
- A window changed before its transfer starts is skipped. Disconnecting or rearranging displays stops further writes; windows already transferred stay where they arrived.
- Transfers are not atomic and can take several seconds for many windows or slow applications. Concurrent commands are rejected until the current operation finishes.
- Undo is unavailable. Stage Manager, Raycast Free, physical Intel desktop behavior and three-display wrapping remain unverified. ARM and Intel compilation checks do not prove every desktop configuration.
- Window moves use public macOS APIs rather than Raycast's Pro-only Window Management API. No external window manager, Homebrew installation or background service is required.

Display coordinates are logical points measured from the primary display's top-left. Negative coordinates are valid. Mode pixels describe the render buffer and can exceed the physical panel resolution under scaling.

## Privacy

The extension does not read window titles, document contents, screen images or credentials. Its runtime code uses no networking, telemetry or cloud service and does not request Screen Recording access. Diagnostic logs contain application names, numeric geometry and operation results.

## Source

Source code, development instructions and validation evidence are available in the [project repository](https://github.com/emaba/raycast-display-manager).
