# Open Dev Tools

100% offline-first local developer utilities for macOS, powered by the native **Open Dev Tools** app and `odt` CLI (built with Blood & SwiftUI, zero network access).

## Commands

- **Fix Connection String**: Paste or edit DB connection strings (or individual host/port/database/user/password fields) with live auto-fix, an optional mask toggle (`⌘⇧M`), and concealed URI / `.env` / CLI / Prisma / JDBC / SQLAlchemy / `libpq` / JSON exports.
- **Secret Scrubber**: Paste logs, curl commands, or configs to redact API keys, tokens, PEM keys, and database credentials live before copying or pasting into Slack, tickets, or AI chats.
- **Decode JWT / Auth Header**: Paste JWTs or `Authorization: Basic` / `Bearer` headers to inspect headers, live expiry status, and claims offline with redacted previews and opt-in reveal / concealed copy.
- **Kubernetes Secret Codec**: Paste a `kind: Secret` YAML manifest with automatic `data:` / `stringData:` detection and masked-by-default decoded previews (`ConfigMap`s are safely left untouched).
- **Open Native App Tool**: Jump straight to any tool in the native Open Dev Tools macOS app.
- **Auto Detect Clipboard**: Explicitly classify your current clipboard offline and open the best matching tool in Open Dev Tools.

## Requirements

This extension requires the free, open-source **Open Dev Tools** macOS app (macOS 15+, Apple Silicon):

```bash
brew tap jack2000-dev/tap
brew install --cask open-dev-tools
```

Or download the `.dmg` directly from [GitHub Releases](https://github.com/jack2000-dev/open-dev-tools/releases). If `odt` is installed in a custom location, configure **Custom odt Binary Path** in Extension Preferences.

> **First Launch (Unsigned Open-Source Build):** Open Dev Tools is ad-hoc signed without a paid Apple Developer ID. If macOS Gatekeeper blocks the app or `odt` on first run, open **System Settings → Privacy & Security → Open Anyway**, or run `xattr -dr com.apple.quarantine /Applications/OpenDevTools.app`.

## Privacy

- All parsing and redaction runs locally via the native `odt` binary with zero network sockets.
- Tools open clean and empty (never scraping your clipboard unexpectedly), with an optional `⌘⇧V` Paste from Clipboard action when you want it.
- Decoded Kubernetes secrets and JWT/Basic auth claims are masked by default for screen-share safety, while Fix Connection String provides an opt-in mask toggle (`⌘⇧M`) and Redacted URI export.
- Sensitive copies use Raycast's concealed clipboard flag so clipboard history managers skip them.
