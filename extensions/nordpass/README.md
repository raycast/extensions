# NordPass

Search your NordPass vault, paste credentials directly into active text boxes, copy secrets concealed, unlock/lock/sync your vault, and generate passwords or passphrases — powered by the official NordPass CLI (`np`).

## Prerequisites

1. **Install the official NordPass CLI (`np` v1.1.0+):**
   ```bash
   curl -fsSL https://downloads.npass.app/cli/install.sh | bash
   ```
   Alternatively, see NordPass's official CLI installation documentation for Homebrew tap instructions.
2. **One-time browser sign-in:**
   ```bash
   np signin
   ```
   *(If you open **Search Vault** before signing in, the extension provides a one-click **Open Sign-In in Terminal** action. Once signed in, enter your Master Password to complete setup and let `np signin` exit.)*
   - Note: The NordPass CLI requires a Master Password to unlock your vault. Business SSO-only accounts without a Master Password are not supported by `np`.
   - NordPass CLI automatically locks the vault after 15 minutes of inactivity.

## Commands

| Command | Mode | Description |
| --- | --- | --- |
| **Search Vault** | View | Search items, filter by type, paste/copy credentials and custom fields, reveal/hide details, unlock/lock/sync |
| **Generate Password** | View | Generate 6 passwords or passphrases (works even while locked), paste or copy concealed |
| **Lock Vault** | No-View | Immediately locks the NordPass CLI vault |
| **Sync Vault** | No-View | Syncs vault data with NordPass servers |

## Key Shortcuts (in Search Vault)

| Shortcut | Action |
| --- | --- |
| `↵` | Paste primary secret into active text box (configurable in Preferences) |
| `⌘ U` / `⌘ ⇧ U` | Copy / Paste username |
| `⌘ T` / `⌘ ⇧ T` | Copy / Paste TOTP code (when present) |
| `⌘ O` | Open URL in default browser |
| `⌘ I` | Inspect & paste/copy any field (cards, identities, servers, DBs, SSH keys, custom fields) |
| `⌘ ⇧ D` | Toggle item detail pane |
| `⌘ ⇧ R` | Reveal / Hide secrets |
| `⌘ R` | Refresh vault list |
| `⌘ ⌥ S` | Sync vault |
| `⌘ ⇧ L` | Lock vault |

## Preferences

- **NordPass CLI Path** (optional): Override the `np` binary location. Leave blank to auto-detect `~/.local/bin/np`, `/opt/homebrew/bin/np`, `/usr/local/bin/np`, or `PATH`.
- **Account Email** (optional): Pass `--account <email>` when using multiple NordPass accounts.
- **Primary Action**: Choose whether `↵` pastes directly into the active app (**Paste into Active App**, default) or copies to the clipboard (**Copy to Clipboard**).

## Security

- Spawns `np` directly with `shell: false` (no shell interpolation).
- Sends Master Password solely over `stdin` using `np unlock --password-stdin`.
- Copies secrets with `{ concealed: true }` so Raycast's clipboard history skips them (third-party clipboard manager behavior varies).
- Masks secret previews with a fixed-length mask (`••••••••`) to avoid leaking secret length.
- Fetches item details strictly by ID (`--id-only`) and stores them only in an in-memory cache cleared on lock, sync, refresh, or unmount.
- Escapes shell arguments and AppleScript strings when launching Terminal for `np signin` or `np consent`.

## Troubleshooting

- **NordPass CLI not found:** Install `np` using the command above or set **NordPass CLI Path** in extension preferences.
- **Privacy consent required:** On first run, `np` prompts interactively for telemetry consent (`np consent`). Use the **Run Privacy Consent in Terminal** action once, answer both prompts, and refresh.
- **Another `np` process is still running (`CLI_BUSY`):** Close or finish any open Terminal window running `np` (for example, `np signin` waiting for input) and retry in Raycast.
