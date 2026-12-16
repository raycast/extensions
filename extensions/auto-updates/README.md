<img src="assets/logo.png" width="64" height="64" alt="">

# Auto Updates

A Raycast extension that finds and installs app updates, inspired by [Latest](https://github.com/mangerlahn/latest).

| Source                                                  | By hand                                       | Auto-update                         |
| ------------------------------------------------------- | --------------------------------------------- | ----------------------------------- |
| Homebrew casks and formulae                             | Installs                                      | Installs                            |
| Apps that update themselves (Sparkle, electron-updater) | Installs, quits and reopens the app if needed | Installs, unless the app is running |
| App Store                                               | Opens the App Store page                      | Left to macOS                       |

Apple requires an administrator password for App Store updates started by other apps. To automate them, turn on automatic updates in the App Store settings.

## Commands

- **Updates** lists every update. Enter on the first row installs everything that is ready. Apps that are open and App Store apps are updated from their own row. `⌘O` opens the release notes.
- **Auto-Update Apps** turns on daily updates in the background. The menu next to the search field in **Updates** turns them on and off.

Homebrew packages without an app show their website's icon, which Raycast's favicon service loads by domain.

## Safety

A downloaded app replaces the installed one only if its checksum or Sparkle signature is valid, its code signature satisfies the installed app's designated requirement, and its version is newer.

macOS may ask to let Raycast manage other apps. Allow it in System Settings, Privacy & Security, App Management.

## Not covered

- Apps without a recognizable updater, such as Chrome.
- Updates that ship as `.pkg` installers. The extension opens the app instead.

## Development

```sh
npm install
npm run dev
npm test
```
