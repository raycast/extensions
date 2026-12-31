# Fan Control for Raycast

Control your Mac's fan RPM straight from Raycast — view live fan speed, set a manual RPM target, apply quiet/full profiles, or hand control back to macOS.

Works on **Apple Silicon** (verified path: M4). Powered by [smctl](https://github.com/leaperone/smctl), the open-source SMC control CLI.

## How it works

Raycast extensions run in a sandboxed Node runtime and cannot talk to hardware directly. Writing fan targets to the SMC (System Management Controller) also requires root. This extension delegates both problems to `smctl`:

```
Raycast extension (TypeScript)
        │  execFile
        ▼
smctl CLI  ──XPC──►  smctld (root LaunchDaemon)  ──IOKit──►  SMC (fan keys)
```

- **Reads** (`smctl sensors --json`) need no daemon and no root — fan RPM and temperatures always work.
- **Writes** (`smctl fan set`, `smctl fan profile`) go through the `smctld` daemon, installed once with `sudo`.

smctl ships a thermal safety guard: if temperatures climb too high while fans are under manual control, it forces fans back to system control. Fans also return to macOS control if the daemon is stopped or uninstalled.

## Setup

1. Install smctl:

   ```sh
   brew install leaperone/smctl/smctl
   sudo smctl daemon install
   ```

2. Install the extension (development mode):

   ```sh
   npm install
   npm run dev
   ```

   Raycast will pick up the extension automatically while `ray develop` is running. Use `npm run build` for a production build.

## Commands

| Command | What it does |
|---|---|
| **Control Fans** | List of fans with live actual/target RPM and % of maximum, supported range, and control mode. Actions: set manual RPM (per fan or all), quiet profile, full speed, back to auto. |
| **Set Fan Speed** | Quick command — type an RPM as argument, applies to all fans. Validates against the hardware range. |
| **Set Fans to Auto** | One keystroke to return fan control to macOS. |
| **Toggle Fan Speed** | One keystroke to switch between macOS control and full speed. If any fan is in manual mode it returns to auto; otherwise it applies the profile set in the command preferences (Full Speed by default, or Quiet). Its subtitle in Raycast shows the current state and the next one, e.g. `Auto · 31% → Max`. |

## Widgets

| Widget | What it shows |
|---|---|
| **Fans** | One gauge per fan in Root Search: actual RPM as a share of the fan's maximum, and its control mode (green for auto, orange for manual). The tooltip shows the target RPM. A click opens Control Fans. A second action switches all fans between auto and the widget's Manual Profile, like Toggle Fan Speed. The card refreshes every minute, and every few seconds while it is visible. |

## Preferences

- **smctl Path** — override the binary location if it's not in `/opt/homebrew/bin` or `/usr/local/bin`.
- **Manual Profile** (Toggle Fan Speed, and the Fans widget) — profile the toggle applies when leaving auto: Full Speed (default) or Quiet. Each has its own setting.

## Troubleshooting

- **"smctl is not installed"** — run `brew install leaperone/smctl/smctl`.
- **"smctld is not running"** — writes need the daemon: `sudo smctl daemon install` (check with `smctl daemon status`).
- **Fans stuck in manual mode you didn't set** — another fan tool (or a previous `smctl fan set`) left a manual target. Use *Set Fans to Auto*.

## License

MIT
