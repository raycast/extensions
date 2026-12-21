# WP Engine Sites

Search the WP Engine installs you have access to and jump straight to the User Portal, the live site, wp-admin or SSH.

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
| Copy SSH Login              | `⌘⇧C` | `Ctrl+Shift+C` |
| Copy Install Name           | `⌘⌥C` | `Ctrl+Alt+C`   |
| Copy Primary Domain         |       |                |
| Copy CNAME                  |       |                |
| Refresh Sites               | `⌘R`  | `Ctrl+R`       |

**Copy SSH Login** copies `<install>@<install>.ssh.wpengine.net` for WP Engine's [SSH Gateway](https://wpengine.com/support/ssh-gateway/). Add your SSH key in the User Portal first.
