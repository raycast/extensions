# OpenConnect Proxy

Route selected macOS apps through an AnyConnect VPN using a local SOCKS5 proxy. System routes and proxy settings stay unchanged.

## Setup

Install the dependencies with [Homebrew](https://brew.sh/):

```sh
brew install openconnect ocproxy python
```

Open **Manage OpenConnect Proxy** in Raycast and set these preferences once.

| Preference              | Description                                                    |
| ----------------------- | -------------------------------------------------------------- |
| VPN Gateway             | Required. HTTPS URL, e.g. `https://vpn.example.com:8443/team`. |
| Username                | Required. Your VPN login name.                                 |
| Authentication Group    | Optional. Leave blank to use the default group.                |
| SOCKS5 Port             | Local port from 1024 to 65535. Defaults to `21080`.            |
| Ask for a one-time code | On by default. Turn off for password-only login.               |

## Usage

1. Sign in with your password and one-time code (if enabled).
2. Point your app’s SOCKS5 proxy to `127.0.0.1:21080` or your configured port.
3. Add **OpenConnect Proxy** in **Manage Widgets** to connect or disconnect from Raycast’s root search.

**Disconnect Proxy** keeps the session cookie and connection details in macOS Keychain. Reconnect with one click until the gateway requires a new login. Passwords and codes are never saved.

If the local proxy stops responding, the extension tries to recover with the saved session up to twice in five minutes. Manual disconnects stay offline.

Use **⌘ K → Sign out** to remove the saved session and request gateway logout. When disconnected, this briefly reconnects to log out. Browser SSO and push approvals are unsupported.
