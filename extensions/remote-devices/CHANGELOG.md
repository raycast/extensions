# Changelog

## [Initial Release] - {PR_MERGE_DATE}

- Unified launcher for Windows App / RDP (saved `.rdp` / `.rdpw` profiles and generated host profiles), RustDesk, AnyDesk, SSH, VNC / Screen Sharing, and custom remote URLs.
- Automatic read-only discovery of `.rdp` / `.rdpw` files from a chosen folder and non-wildcard hosts from `~/.ssh/config`.
- Save multi-protocol device nicknames with tags, pins, usernames, and optional ports; includes quick-connect with protocol overrides and recent connection history on macOS and Windows.
- Parse `host:port` addresses before custom URL schemes, keep Custom URL overrides for built-in links, launch SSH config aliases by alias, include saved RustDesk ports, and show an error when an `.rdp` profile or folder cannot be read.
