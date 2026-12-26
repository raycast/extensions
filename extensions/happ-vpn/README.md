# Happ VPN for Raycast

Control **Happ Proxy Utility** (`Happ`) directly from Raycast on **Windows** — connect and disconnect silently without popping open the client window, switch countries across subscriptions, and test real server latency.

## Requirements

- Windows with Raycast for Windows
- [Happ Desktop](https://www.happ.su/) (`Happ.exe`) installed

## Commands

- **Connect Happ VPN** (`no-view`): Connects VPN via Happ while keeping the Happ client minimized or hidden in the system tray.
- **Disconnect Happ VPN** (`no-view`): Disconnects VPN via Happ without bringing the client window to the foreground.
- **Select Happ Country** (`view`):
  - Automatically groups servers by Happ subscriptions with a subscription dropdown filter.
  - Supports importing servers from clipboard (`Copy JSON` or `VLESS` / `VMess` / `Trojan` / `SS` links) and adding custom servers.
  - Normalizes Russian country and city names from Happ subscriptions into English (`Сингапур` → `Singapore`) while allowing search in both English and Russian simultaneously.
- **Test Happ Ping** (`view`):
  - Parallel direct-NIC TCP latency test across all countries (bypasses local TUN interception even while VPN is active).
  - One-click **Connect to Lowest Ping** directly from the test screen, plus native Happ `lowestdelay` auto-ping for provider-protected subscriptions.
  - `1-RTT` persistent HTTPS keep-alive probe for the active tunnel (`cp.cloudflare.com` and `www.gstatic.com`).
- **Happ VPN Control** (`view`): Unified dashboard for connection status, active subscription and country, routing toggle (`happ://routing` / `happ://routing/off`), and Happ window management (`happ://open` / `happ://close`).

## Preferences

- **Custom Happ Executable Path**: Optional path to `Happ.exe` if installed in a custom location.
- **Subscription URL**: Optional V2Ray/Xray subscription URL(s) to pre-load server hosts and countries (`https://...` or `Label=https://...`).
