# Patchbay

Search the keys in your local [patchbay](https://github.com/pathorsAI/patchbay) vault from Raycast and copy or paste a secret without the value ever passing through Raycast.

## Requirements

This extension drives the `pb` command-line tool, which keeps the secrets in your macOS keychain. It needs `pb` 0.8.0 or later. If `pb` is missing or too old, the extension shows a **Copy Install Command** action; the same command is here:

```bash
tag=$(curl -fsSL https://api.github.com/repos/pathorsAI/patchbay/releases/latest | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p')
mkdir -p ~/.local/bin
curl -fsSL "https://github.com/pathorsAI/patchbay/releases/download/$tag/pb-$tag-aarch64-apple-darwin.tar.gz" | tar xz -C ~/.local/bin pb
```

On an Intel Mac, use `x86_64-apple-darwin`. Then add a key with `pb key add <id> --env NAME` (it asks for the value without echoing it), or use the patchbay panel from the [latest release](https://github.com/pathorsAI/patchbay/releases/latest). If `pb` lives somewhere other than `~/.local/bin`, `/opt/homebrew/bin` or `/usr/local/bin`, set **pb Path** in the extension preferences.

**Paste Value** sends ⌘V to the app you were in, which needs Raycast to have Accessibility access (System Settings → Privacy & Security → Accessibility). Without it the value is still copied.

## How it works

- The list comes from `pb key list --json`, which returns metadata only (id, env name, provider, label, purpose, last 4 characters, expiry).
- **Copy Value** runs `pb key copy <id> --clear-after <secs>`. `pb` reads the secret from the macOS keychain and writes it straight to the pasteboard, marked as concealed so clipboard managers skip it. The extension never sees the value.
- **Paste Value** does the same copy, closes Raycast and sends ⌘V to the frontmost app.

## Search syntax

| Token | Meaning |
| --- | --- |
| `env:DATABASE_URL` | env name contains the text |
| `p:cloudflare`, `provider:cloudflare` | provider contains the text |
| `exp:30` | expires within 30 days (already expired included) |
| anything else | every word must appear in id, label, env, provider or purpose |

Results are ranked: exact env match, then env prefix, then id prefix, then the rest. The command takes an optional `query` argument, so you can type the alias, press Tab and start searching.

## Actions

| Action | Shortcut |
| --- | --- |
| Copy Value | ⏎ |
| Paste Value | ⌘⏎ |
| Copy Variable Name | ⌘E |
| Copy `pb key run` Snippet | ⌘R |
| Copy Key ID | ⌘I |
| Toggle Details | ⌘D |
| Refresh | ⌘⇧R |

## Preferences

- **pb Path**: absolute path to `pb`. Empty means auto-detect `~/.local/bin/pb`, `/opt/homebrew/bin/pb`, `/usr/local/bin/pb`.
- **Clear Clipboard After**: Never, 30s, 45s (default) or 90s. The clipboard is only cleared if it still holds the secret.

## Development

```bash
npm install
npm run dev      # ray develop
npm run build
npm run lint
npm test         # unit tests for src/search.ts
```
