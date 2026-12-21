# network-drive

List the available drive of a specified IP address (via SMB), mount and unmount those drives.

## Widgets

**Network Drives** lists the SMB shares from the server in your preferences that are mounted on this Mac, with the folder where each is mounted. It reads the local mount table only, so it does not contact the server and does not list shares that are not mounted. Shares that Finder hides, such as Time Machine backups, are left out.

Shares are matched by the name or address in the Domain / IP preference. A share mounted under another name for the same server (for example from the Finder sidebar when the preference holds an IP address) is not listed.

- **Open in Finder** (primary action on a share) opens the mounted folder.
- **Open List Network Drive** opens the command, where you can see every share on the server and mount it.
- **Unmount** (titled with the share name) unmounts the share with `diskutil unmount` (never forced).
