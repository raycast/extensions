# Network Shares Changelog

## [Welcome Screen and Public Documentation] - {PR_MERGE_DATE}

- Update Raycast API, utilities, and matching TypeScript types for the current Raycast runtime
- Global **Try Alternate Addresses** preference controls whether connection attempts use saved alternate routes; enabled by default
- Setup automatically fills a unique matching Tailscale peer as the alternate address; existing or manually chosen alternates are preserved and remain editable
- Shares Status and the menu bar open **Edit Server** for the display name, primary address, and alternate address
- Setup resumes a draft automatically for five minutes; expired drafts are cleared and Discard Setup is available throughout the wizard
- Setup draft duration is configurable in preferences; `0` disables draft persistence and clears any saved draft
- Setup can clear saved server/share config in Raycast and the optional config folder while preserving Keychain passwords
- Each server tries its configured primary SMB address before optional alternate addresses; Shares Status and mount results identify the route in use
- Manual server setup accepts an IP or hostname as either primary or alternate; display names are no longer treated as connection addresses
- Reachability checks SMB/TCP 445 directly so VPNs that block ICMP still work
- Menu Bar status: `N online • M/T shares`; HardDrive icon only (no `NS` / Needs Attention)
- Menu Bar: spinner + `Mounting…` / `Unmounting… n/total` during mount/unmount from the menu
- Menu Bar / Search / Shares Status / Browse: folder navigation is primary; Reveal in Finder is secondary
- Menu Bar: mount/status actions only (in-menu folder trees rolled back — Raycast MenuBarExtra OOM on large shares)
- Search Shares / Shares Status: Browse Share via Action.Push + Open Folder submenu
- Add the Network Shares icon and concise setup guidance to the first-run Welcome screen
- Replace private development notes with public contribution instructions and expand setup, authentication, and troubleshooting documentation

## [Initial Version] - 2026-09-20

- Shares Status: online/offline, IP, mounted paths, free space; per-share mount/unmount
- Setup wizard: Bonjour discovery, per-server credentials (Keychain), share multi-select, alternate/Tailscale hosts
- Mount All Shares / Mount Shares with animated per-share progress toasts
- Unmount All Shares (host-aware)
- Optional config folder for syncing config.json (no passwords)
