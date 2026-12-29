# WP Engine Sites

Search the WP Engine installs you have access to, open sites and admin pages, copy SSH logins, and purge caches for individual environments.

> **Note:** WP Engine is a paid managed WordPress hosting service with no free tier. You need an active WP Engine plan to use this extension. See [WP Engine's pricing](https://wpengine.com/plans/).

## Preferences

- **API Username** (required): the API User ID from WP Engine's [API Access](https://my.wpengine.com/api_access) page. Click **Generate Credentials** there; if API access is off, an account owner has to enable it first.
- **API Password** (required): the API Password shown with that User ID. WP Engine shows it only once, so copy it right away.

The list only contains installs your WP Engine user can access. See the [WP Engine API docs](https://developers.wpengine.com/docs/managed-hosting-platform/api) for more on API access.

## Commands

### Search Sites

Lists your installs grouped per account, with environment, WordPress/PHP version and multisite status. Search by install name, domain, CNAME, account or environment. The list is cached, so it opens instantly and refreshes in the background.

| Action                      | macOS | Windows        |
| --------------------------- | ----- | -------------- |
| Open WP Engine Installation | `↵`   | `Enter`        |
| Open Site                   | `⌘O`  | `Ctrl+O`       |
| Open WP Admin               |       |                |
| Purge Cache                 |       |                |
| Copy SSH Login              | `⌘⇧C` | `Ctrl+Shift+C` |
| Copy Install Name           | `⌘⌥C` | `Ctrl+Alt+C`   |
| Copy Primary Domain         |       |                |
| Copy CNAME                  |       |                |
| Refresh Sites               | `⌘R`  | `Ctrl+R`       |

**Copy SSH Login** copies `<install>@<install>.ssh.wpengine.net` for WP Engine's [SSH Gateway](https://wpengine.com/support/ssh-gateway/). Add your SSH key in the User Portal first.

**Purge Cache** requests a purge of all caches for the selected installation after you confirm. WP Engine processes the request in the background, so the success message means the request was accepted, not that the purge has finished.
