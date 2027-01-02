# Dwork for Raycast

A native Raycast command for registered Dwork development workspaces on macOS.
The extension is independent of Noctalia, Docker Desktop and the optional Dwork
tray; Dwork CLI remains the authority for lifecycle operations and ownership.

## Requirements

- macOS with Raycast and a locally installed Dwork CLI 0.7.0 or newer.
- Any Docker/Compose environment required by your own workspace configuration.
  Host-only workspaces are supported without Docker.
- Node.js 22.22.2 or newer and npm for building the extension from source.

## Setup

Install [Dwork CLI](https://dwork.hayyaun.ir/) first (version 0.7.0 or newer).
After installing the extension, search for **Manage Workspaces** in Raycast.
Installing or opening this extension does not change registered workspaces or
start or stop workloads.

For contributors building this directory from source on macOS:

```sh
npm ci
npm run dev
```

For a distribution bundle, run `npm run build` and test it inside Raycast.

Raycast-discovered executables default to `~/.local/bin/dwork`,
`/opt/homebrew/bin/dwork`, `/usr/local/bin/dwork`, then absolute entries in its
existing PATH. For a different installation, enter its absolute executable path
in the extension preference **Dwork Executable**. No shell is invoked.

## Workflow

The native list opens immediately while the read-only inventory loads. Search by
workspace name or path; each list row shows observed status, owned container
counts when available, known-active / total host services when reported, tracked
task counts, and protection badges. A plus sign marks host service counts with
unavailable or unrecognized states; these are not treated as inactive. Unknown
container counts are not displayed as zero. The list is a snapshot, not an
application-readiness check. Refresh it from the action panel.

- **Switch Workspace and Open Folder:** review the current Dwork plan, answer
  its prompts, then re-read the registration and open the same successfully
  activated project in Finder if its name and path still match.
- **Start Workspace:** starts only that saved workspace; other workspaces stay
  running. Review the CLI plan first.
- **Switch Workspace:** applies Dwork's normal outgoing-workspace shutdown
  policy. Protected workloads still follow Dwork's own lock policy.
- **Stop Workspace:** stops only eligible workloads owned by that selected
  registration, with the CLI's actual shutdown confirmation.
- **Open Workspace Folder:** opens an existing project without running Dwork.
- **Refresh Workspaces:** re-read the registered inventory and Docker observation.

The operation view displays actual CLI output, not a local imitation of the
plan. All activation requests include `--confirm-plan`, even when the YAML
configuration disables confirmation. The extension creates a unique private
temporary directory for each operation and relays the exact prompt ID only when
the user chooses Approve or Decline from the visible plan. Dwork rechecks its
own ownership and locks. No approvals are cached; later task/browser prompts
require separate user actions. Leaving the view declines unanswered prompts;
previously approved work may continue. If the frontend exits unexpectedly, the
CLI's default-deny prompt timeout still applies. Check status before retrying an
interrupted action.

## Verification

```sh
npm run typecheck
npm test
```

The adapter tests run using Node's built-in test runner and synthetic CLI
fixtures; no registered projects or Docker workloads are changed. Raycast's
native UI and Store build must be verified on macOS. See
[Raycast List](https://developers.raycast.com/api-reference/user-interface/list),
[Detail](https://developers.raycast.com/api-reference/user-interface/detail),
[Action Panel](https://developers.raycast.com/api-reference/user-interface/action-panel)
and [manifest](https://developers.raycast.com/information/manifest).
