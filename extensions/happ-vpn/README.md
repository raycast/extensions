# Happ VPN for Raycast

Control **Happ Proxy Utility** (`Happ`) directly from Raycast on **Windows** and **macOS** — connect and disconnect silently without popping open the client window, switch countries across subscriptions, and test real server latency.

## Requirements

- [Happ Desktop](https://www.happ.su/) installed on Windows or macOS

## Commands

- **Connect Happ VPN** (`no-view`): Connects VPN via Happ while keeping the Happ client minimized/hidden in the background on Windows.
- **Disconnect Happ VPN** (`no-view`): Disconnects VPN via Happ without bringing the client window to the foreground.
- **Select Happ Country** (`view`):
  - Automatically groups servers by Happ subscriptions with a subscription dropdown filter.
  - Supports importing servers from clipboard (`Copy JSON` or `VLESS` / `VMess` / `Trojan` / `SS` links) and adding custom servers.
  - Displays country names in **English** by default (even if named in Russian inside Happ) and switches to **Russian** automatically when Raycast uses Russian (configurable in preferences).
  - Supports searching in both English and Russian simultaneously.
- **Test Happ Ping** (`view`):
  - Parallel direct-NIC TCP latency test across all countries (bypasses local TUN interception even while VPN is active).
  - One-click **Connect to Lowest Ping** directly from the test screen, plus native Happ `lowestdelay` auto-ping for provider-protected subscriptions.
  - `1-RTT` persistent HTTPS keep-alive probe for the active tunnel (`cp.cloudflare.com` and `www.gstatic.com`).
- **Happ VPN Control** (`view`): Unified dashboard for connection status, active subscription and country, routing toggle (`happ://routing` / `happ://routing/off`), and Happ window management (`happ://open` / `happ://close`).

## Preferences

- **Display Language**: `Auto (Raycast Language)`, `English`, or `Русский`.
- **Custom Happ Executable Path**: Optional path to `Happ.exe` (Windows) or `Happ.app` (macOS) if installed in a custom location.
- **Subscription URL**: Optional V2Ray/Xray subscription URL(s) to pre-load server hosts and countries.

## Platform Notes

- **Windows**: Full support for silent/minimized connect & disconnect, subscription discovery, server/country switching, direct-NIC ping tests, and native `lowestdelay` auto-ping.
- **macOS**: Supports Connect, Disconnect, Routing, Window control, `1-RTT` ping, and custom/subscription-URL server latency tests via `happ://` deep links and `scutil`.

## Development

```bash
npm install
npm run dev
npm run build
npm run lint
```
