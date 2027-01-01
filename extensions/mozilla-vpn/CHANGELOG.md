# Mozilla VPN Connect Changelog

## [Mozilla VPN 2.41 Support] - {PR_MERGE_DATE}

- Fixed VPN commands hanging forever and piling up in the background
- Fixed the menu bar getting stuck, and not updating after changes made in the main window
- Added connecting, switching and error states, which used to show as "off"
- Failed connections are now reported instead of shown as successful
- Fixed opening the server list changing your selected server at random
- Changing server while connected now reconnects to the new server
- Added multi-hop: connect to one city via another from the server list or the AI tool
- Fixed multi-hop locations showing as "Unknown", and multi-hop turning off when changing server
- Countries and cities are now in one searchable list
- The AI tool now asks before switching server while connected
- Country flags no longer load from a third-party website
- Removed the separate VPN details page, since the main list shows the same information

## [AI Tools & Menu Bar] - 2026-10-07

- Added AI tool to connect, disconnect, check status/IP, list countries/cities/servers and change server
- Added VPN Status menu bar command
- Added Manage Mozilla Account action
- Switched IP lookup to HTTPS (ipwho.is with ipify fallback)

## [Icon Fix] - 2025-06-16
- Icon was named incorrectly
- Fixed a possible vulnerability
- updated Changelog

## [Update Version] - 2025-06-13

- Ability to change servers from interface
- Ability to see details about the vpn connected to, ip and geo location
- You can refresh the vpn to get the latest details

## [Initial Version] - 2025-06-13
