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

1. Enter your password and six-digit code (if enabled), then press Return.
2. Once connected, point your app’s SOCKS5 proxy to `127.0.0.1:21080` or your configured port.
3. Press **⌘ R** to refresh the status. Select **Disconnect Proxy** when finished.

Failed attempts keep your input in the open form. Passwords and codes are cleared on success and never saved to disk. Browser SSO and push approvals are unsupported.
