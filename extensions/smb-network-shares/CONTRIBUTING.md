# Contributing

## Set up a development environment

1. Install Node.js 22.22.2 or newer and Raycast on macOS.
2. Clone the repository and run `npm install`.
3. Run `npm run dev` to load the extension in Raycast.

The Menu Bar command must be enabled in Raycast to test its menu bar interface. SMB mounting and Bonjour discovery require a reachable SMB server on the local network or VPN.

## Validate changes

```bash
npm run lint
npm run build
```

If you change the native mount helper, rebuild it on macOS with Xcode Command Line Tools using `npm run build:native`.

## Pull requests

Keep changes focused and describe the user-visible behavior, how it was checked, and any network or macOS requirements. Never include server credentials, private addresses, or personal configuration files in a change.
