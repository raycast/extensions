# BUSY Control

Control your [BUSY Bar](https://busy.app) from Raycast. Launch apps, start timers, change the display, and send text, images, animations, and sounds.

BUSY Control talks directly to the BUSY Bar on your local network. It has no cloud service and no analytics.

> BUSY Control is a community extension. It is not made or supported by the BUSY Bar manufacturer.

![BUSY Dashboard in Raycast. It shows the live front display of the BUSY Bar and the device status.](media/dashboard.png)

## Commands

| Command | What it does |
| --- | --- |
| **BUSY Dashboard** | Shows the front display, current app, timer, brightness, volume, battery, and firmware. Refreshes every 3 seconds. |
| **Launch BUSY App** | Finds and starts an app that is installed on the BUSY Bar. |
| **Manage BUSY Apps** | Shows app details and the running app. Launches, quits, and restarts apps. |
| **Control Display** | Controls the timer, brightness, volume, and display mode. |
| **Send to BUSY** | Sends text, images, animations, and sounds. |
| **Test BUSY Connection** | Checks device access and firmware compatibility. Lets you copy a test report. |

## Requirements

- macOS and Raycast
- A BUSY Bar on the same network, or connected with USB
- For Wi-Fi: HTTP access turned on, with a password

## Set Up

1. Open the web interface of your BUSY Bar and turn on Wi-Fi access. Set a password. The [HTTP API guide](https://docs.busy.app/bar/dev/http-api) shows each step.
2. Open a BUSY Control command in Raycast.
3. Enter the **Device Address** and select **Continue**. Try `busybar.local` first. If it does not work, use the IP address that the BUSY Bar shows in its Wi-Fi settings.
4. Open **Raycast Settings > BUSY Control** and enter the Bar's HTTP **Password**. The first-launch form only asks for the address. Leave the password empty for USB.
5. Run **Test BUSY Connection**.

With USB, the address is `10.0.4.20` and no password is necessary.

If you have more than one BUSY Bar, use an IP address, because `busybar.local` can point to any of them. Automatic discovery is not included.

### Preferences

| Preference | Description |
| --- | --- |
| Device Address | Hostname or IP address. You can add a port. |
| Password | The HTTP access password. Raycast keeps it in encrypted storage. |
| Request Timeout | 3, 5, 10, or 20 seconds. The default is 5. |

To replace or clear the HTTP password, edit **Password** in **Raycast Settings > BUSY Control**.

## Firmware Compatibility

| Firmware | HTTP API | Support |
| --- | --- | --- |
| 1.6.2 or later | 29.1.0 or later | All features |
| 0.9.2 up to, but not including, 1.6.2 | 23.0.0 up to, but not including, 29.1.0 | The running app is not shown. App control can be missing on early versions. |
| Earlier | Before 23.0.0 | Not supported |

**Test BUSY Connection** shows the support level of your device.

## Send to BUSY

- **Text**: basic Latin characters only, because the BUSY Bar fonts have no other characters. Long text scrolls.
- **Images**: PNG, JPEG, GIF (first frame), HEIC, TIFF, BMP, and WebP. The extension resizes them to fit 72 by 16 pixels.
- **Animations**: animations that are part of the firmware, or your own `.anim` file.
- **Sounds**: sounds that are part of the firmware, or a WAV, MP3, M4A, AAC, AIFF, or CAF file of 15 seconds or less.

The BUSY Bar does not accept content during a BUSY or CUSTOM session. Stop the timer first.

Sent content is shown above apps. When you launch an app from BUSY Control, the content that you sent is removed.

## Troubleshooting

| Message | What to do |
| --- | --- |
| BUSY Bar Is Offline | Make sure that the BUSY Bar has power and is on the same network. If you use `busybar.local`, try the IP address. |
| BUSY Bar Did Not Respond | Wake the BUSY Bar and try again. On a slow network, increase **Request Timeout**. |
| Check Device Password | Use the Bar's HTTP password (4 to 32 letters or digits). Check for extra characters. |
| Password Rejected | Enter the HTTP access password again. It is not your BUSY account password. |
| BUSY Bar Is Occupied | Stop the active session or quit the app that uses the display. |
| Not Supported by This Firmware | Update the BUSY Bar firmware. |

If macOS asks if Raycast can find devices on your local network, select **Allow**. You can change this in **System Settings > Privacy & Security > Local Network**.

## Security

- The password is a Raycast password preference. The extension does not write it to files, logs, error messages, or notifications.
- The BUSY Bar API uses HTTP without encryption. Other people on the same network can possibly read the traffic. Use a network that you trust, or use USB.
- The extension sends requests only to the address that you enter, and does not follow redirects.
- File conversion uses the macOS tools `sips` and `afconvert`. Temporary files are deleted after conversion.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Development

You need Node.js 22.22.2 or later.

```sh
npm ci
npm run dev        # Install in Raycast and rebuild on change
npm run typecheck
npm run lint
npm test
npm run build
```

After `npm run dev` stops, the extension stays installed.

| Folder | Contents |
| --- | --- |
| `src/api` | HTTP client and one method for each endpoint |
| `src/services` | Device operations and their rules |
| `src/commands` | Raycast commands |
| `src/components` | Shared views and hooks |
| `src/preferences` | Address and password validation |
| `src/types` | Response schemas |
| `src/utils` | Conversion and formatting |
| `tests` | Automated tests |

Raycast needs one file for each command in `src`. Those files only export the command from `src/commands`.

The client uses `node:http` because BUSY Bar firmware adds spaces to the `Content-Length` header, and `fetch` in Node.js rejects such responses. The official `@busy-app/busy-lib` uses `fetch`.

### Tests

`npm test` uses a mock server and needs no device. You can also run the device tests on a BUSY Bar or on the BUSY Bar Emulator:

```sh
npm run test:device
```

The command asks for the address and the password. It does not show or save the password. The results go to `evidence/device-test.json`, which Git ignores.

The device tests change the display and play sounds. At the end they stop the timer and try to restore the brightness, the volume, and the running app, also when a test fails.

## Contributing

Issues and pull requests are welcome. Run the type check, lint, tests, and build before you open a pull request. Do not include device addresses, passwords, or serial numbers in issues, tests, or screenshots.

## License

[MIT](LICENSE)
