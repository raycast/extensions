# Changelog

## [1.2.0] - {PR_MERGE_DATE}

- New "Copy SSH" and "Copy Mosh" actions on device rows — copies `ssh <host>` / `mosh <host>` for the device's Tailscale IPv4. The optional "SSH User" preference prepends a username (`ssh user@<ip>`).
- The current host is now visually marked as "This machine" in the device lists, device detail and the devices widget, with an "Unbind This Machine" action to undo the binding.

## [Initial Version] - 2026-12-20

- Device list/search (all or my devices), device detail with subnet routes and posture attributes, copy IP / MagicDNS name.
- Device writes: enable advertised routes, expire device keys, bulk cleanup of disconnected devices (dry-run preview + typed confirmation).
- Tailnet management: DNS, access keys, policy/ACL edit with pre-edit archive and rollback, settings, contacts, users, webhooks, OAuth apps.
- Multi-tailnet switching; menu bar status; Tailscale Status and Tailnet Devices widgets.
- Optional read-only Surge data-plane badges (P2P / relay / latency) from this machine's perspective.
- Write Protection: write-type API calls blocked by default, runtime toggle, destructive confirmations.
- Report Issue / Feedback: privacy-safe, copy-only diagnostic context for GitHub issues/PRs.
- Run Doctor: binary, credentials, scope and self-device diagnostics.