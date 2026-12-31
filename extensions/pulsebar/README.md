# PulseBar for Raycast

View live macOS system health, AI coding usage & quotas, 9-point local diagnostics, and rebuildable project build artifacts right from Raycast.

- **100% local & private**: zero telemetry, zero network calls from the extension.
- **Read-only by default**: `Purge Preview` runs with `--dry-run` and never deletes files.
- **Requires PulseBar** (`brew install --cask gaecoli/tap/pulsebar`).

## Commands

- **System Status**: Show live macOS CPU, memory, disk, network, battery, and AI snapshot (`pulsebar status`).
- **AI Usage & Quotas**: Show today's AI token usage, estimated spend, and provider quotas (`pulsebar ai`).
- **System Doctor**: Run PulseBar's 9-point read-only local health and privacy check (`pulsebar doctor`).
- **Purge Preview**: Preview rebuildable project build artifacts without deleting anything (`pulsebar purge --dry-run`).

## Installation

Install the native macOS PulseBar app (which bundles the `pulsebar` CLI) via Homebrew:

```bash
brew install --cask gaecoli/tap/pulsebar
```

Or download the latest release from [github.com/gaecoli/pulsebar/releases](https://github.com/gaecoli/pulsebar/releases).
