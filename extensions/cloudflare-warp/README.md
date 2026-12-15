# Cloudflare WARP

Manage the installed Cloudflare WARP client from Raycast on macOS. Open WARP once to complete setup. If you installed the CLI elsewhere, set **warp-cli Executable Path** in extension preferences.

## Commands

- **Show WARP Status** displays connection state and reason, mode, preferred protocol, public IP, country, Cloudflare data center, local IPv4 and IPv6, interfaces, gateways, DNS servers, and tunnel statistics when available. Press Return to copy a value or ⌘R to refresh.
- **WARP Menu Bar** refreshes every 30 seconds and after Connect, Disconnect, or Toggle Connection. Running Connect while already connected refreshes the menu without reconnecting. Enable it in Raycast Settings → Extensions if hidden. Click the shield to connect, disconnect, copy network details, open the full status view, or switch networks and profiles.
- **Connect WARP**, **Disconnect WARP**, and **Toggle Connection** request a connection change. Assign hotkeys in Raycast Settings for quick access.
- **Switch Virtual Network** and **Switch MDM Profile** reconnect if WARP was connected before the switch.
- **Browse WARP CLI** reads the installed CLI's help. Select a command group and drill down to a command. For example, select `tunnel` → `protocol` → `set` and enter `MASQUE` as the argument. Review the command before running it.

## Shield colors

Click the shield → **Switch Mode** and select a mode. A colored checkmark shows the current setting. Switching while disconnected leaves WARP disconnected.

Hover over the shield to see the connected mode. Traffic and DNS use green for UDP DNS, blue for DNS over HTTPS, and purple for DNS over TLS. DNS-only connections use cyan for HTTPS and pink for TLS. Yellow indicates a SOCKS5 proxy and teal indicates traffic only. The shield turns gray when disconnected and orange while connecting or when status is unavailable.

## CLI usage

Use **Run Custom Command** for any command path, including commands your version omits from help. Enter `dns stats` without the executable name. Put global options such as `--json` in **Global Options**. Quote values with spaces, such as `"Office Wi-Fi"`. The extension passes arguments directly to the executable without shell expansion.

The runner allows two minutes and up to 8 MiB per output stream. Use **Copy Command for Terminal** for interactive, privileged, long-running, or streaming commands. Account restrictions and managed device policies still apply. Command arguments and output may contain sensitive data. Review them before copying.

## Privacy

Opening or refreshing **Show WARP Status** requests [Cloudflare trace](https://www.cloudflare.com/cdn-cgi/trace) to show the public IP and route seen by Cloudflare for that request. This can differ from the client's connection state with split tunneling or proxy mode. Disable **Public IP** in preferences to skip the lookup. Background menu bar refreshes only query the local CLI.

## Development

Use `npm ci` and `npm run dev` to load the extension. Run `npm run build`, `npm run lint`, and `node --test tests/*.test.mjs` (Node 24).
