# PulseBar for Raycast

View live macOS system health, AI coding usage & quotas, 9-point local diagnostics, and rebuildable project build artifacts right from Raycast.

- **100% local & private**: zero telemetry, zero network calls from the extension.
- **Read-only by default**: `purge-preview` runs with `--dry-run` and never deletes files.
- **Requires PulseBar** (`brew install --cask gaecoli/tap/pulsebar`).

## Commands
- **System Status**: `pulsebar status`
- **AI Usage & Quotas**: `pulsebar ai`
- **System Doctor**: `pulsebar doctor`
- **Purge Preview**: `pulsebar purge --dry-run`

## Submitting to Raycast Store
1. Install dependencies & verify locally:
   ```bash
   cd integrations/raycast-store
   npm install && npm run build && npm run lint
   ```
2. Fork `https://github.com/raycast/extensions`.
3. Copy this folder into `extensions/pulsebar/` in your fork.
4. Open a PR against `raycast/extensions` (CI will verify build & lint automatically).
