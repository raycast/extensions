# xCloud

Manage your [xCloud](https://xcloud.host) servers and sites from Raycast.

## Set Up

1. In xCloud, open **Profile → [API Tokens](https://app.xcloud.host/user/api-tokens)** and create a token.
2. Choose what the token may do:

   | Permission | Needed for |
   | --- | --- |
   | `read:servers`, `read:sites` | Every list, health, to-dos, alerts and the menu bar |
   | `write:sites` | WordPress login, cache, deploys, backups and updates |
   | `write:servers` | Restarting services and rebooting |

   Fixing or changing a to-do needs both write permissions. To use several teams, select them all when you create the token.
3. Copy the token. xCloud shows it only once.
4. Open any xCloud command in Raycast and paste the token.

If you sign in to xCloud at your hosting provider's own address, enter that address as **Dashboard URL** in the extension preferences.

## Plans

The extension is free, but it needs an xCloud account, and some features need a paid [xCloud plan](https://xcloud.host/pricing/):

- Backups
- Server monitoring, which server health and resource alerts use
- The WordPress Updates Manager
- Vulnerability scanning
- One-click WordPress login, on some plans

On the free plan these may show no data, or xCloud may answer that you need to upgrade.

## Commands

| Command | What it does |
| --- | --- |
| Search Sites | Open a site, log in to WordPress, purge caches, deploy, back up, and see updates, vulnerabilities and events |
| Search Servers | See health, restart services, reboot, ping, connect via SSH and list the sites on a server |
| View To-Dos | See what needs attention, and fix, snooze or ignore it |
| View Alerts | See alerts about downtime, resources, deploys, backups, SSL and security |
| Switch Team | Choose the team the other commands work with |
| Show Fleet Status | Keep server problems, to-dos and alerts in the menu bar |

With Raycast AI you can also ask, for example, `@xcloud is any server low on disk space?` Raycast asks you before anything is changed.

## SSH

SSH opens in the app you choose as **Terminal App**. The app must support `ssh://` links, as Terminal and iTerm do. For a server that does not use port 22, set the port in `~/.ssh/config`.

## Privacy

The extension talks only to xCloud. Raycast stores your token, and nothing is sent to analytics services.
