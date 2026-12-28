# Changelog

## [1.5.5] - {PR_MERGE_DATE}

- New "Device Approval" command: when the Admin Console enables Device Approval, joining-but-unauthorized devices surface as an approval queue — review each in full detail and approve it from Raycast through the same API the Admin Console uses (respects the extension's Write Protection default). Denying or removing a device stays in the Admin Console, since the Tailscale API's single-device delete isn't available through `tscli`.
- First-run setup guard: when `tscli` is missing, points to a bad path, or is unauthenticated, the affected commands and the menu bar now open a guided checklist instead of a raw CLI error — copyable install/upgrade/credential commands (including the correct Homebrew tap), a Re-detect button, a jump to extension preferences, and links to this extension's setup guide and the tscli README. The tscli version baseline (≥ 0.12.0) is verified by **Run Doctor**. Widgets and the menu bar point cold-start users to the same guide.
- Corrected the install hint: tscli is not in homebrew-core — it needs `brew tap jaxxstorm/tap` first.
- Listing screenshots refreshed for the current UI.
- Approving a device from its detail view now returns to the refreshed approval queue instead of closing the window.
- Queue refreshes bypass the local cache and honestly report failure when the Tailscale API can't be reached (previously loaded data stays on screen) instead of claiming success.
- The approval queue's empty state no longer flashes while the first load is still in progress.
- The setup checklist's actions now all carry icons for a consistent look.
- A failed approval-queue refresh now shows the standard failure toast with the underlying error.

## [1.3.2] - 2026-12-24

- Fixed extension icon: the listing shipped an earlier render of the new design; this update delivers the final version with the bolder shield outline and larger device-grid dots.

## [1.3.1] - 2026-12-24

- New "Edit Machine Name" action on device rows and in device detail — the Admin Console rename, from Raycast: auto-generate the MagicDNS label from the device's OS hostname or set a custom name; input is trimmed and lowercased, then invalid names (spaces, dots, bad characters, too long) are rejected before anything is sent, with a live preview of the resulting MagicDNS address.
- Device detail now shows the machine name, FQDN and OS hostname as separate identity rows.
- New extension icon: cobalt rounded tile with a bold white shield and a device grid — instantly recognizable as tailnet management.
- Listing screenshots refreshed for the current UI.

## [1.2.3] - 2026-12-22

- The "This machine" marker now uses a dedicated icon that keeps the same connected-state language as other devices (filled green disc = online, hollow grey ring = offline, monitor silhouette = this machine) across the device lists, device detail and the widget.
- Opening All Devices / My Devices / Device Detail, or a Status refresh, now also updates the widgets on the next 1-minute render tick instead of waiting a full background cycle; widgets keep their regular self-refresh (at most every 2 minutes at the default cadence) either way.
- Raycast API and toolchain updates; clearer Setup steps in the listing docs.

## [1.2.0] - 2026-12-21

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