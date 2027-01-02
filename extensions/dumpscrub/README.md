# DumpScrub

Scrub PII, credentials, and tokens from your clipboard 100% locally inside Raycast before pasting logs, SQL inserts, or JSON payloads into tickets or chats.

## Features

- **Zero-network local engine**: Runs completely offline with zero external dependencies.
- **Supported detectors**:
  - Email addresses
  - IPv4 and IPv6 addresses
  - JWTs (`eyJ...`) and `Bearer` tokens
  - API keys (`sk-`, `sk-ant-`, `ghp_`, `gho_`, `AKIA...`, `xox[baprs]-`)
  - Database connection URI passwords (`postgres://`, `mysql://`, `mongodb://`, `redis://`)
  - Luhn-validated credit card numbers (ignores random non-Luhn digit strings)
  - US SSNs and phone numbers
- **Two redaction modes**:
  - **Pseudonymize (default)**: Deterministic format-preserving replacements (for example `alice@acme.com` -> `user_7f3a@redacted.invalid`) so repeated occurrences keep join consistency and SQL/JSON stays valid.
  - **Mask**: Explicit tags such as `[REDACTED_EMAIL]` and `[REDACTED_API_KEY]`.
- **Optional desktop handoff**: Open `DumpScrub.app` for multi-gigabyte dump files if installed locally.

## Commands

- **Scrub Clipboard PII**: No-view command that reads your clipboard, scrubs detected entities locally, copies the result back, and shows a brief HUD summary.
- **Preview & Scrub Clipboard**: Interactive detail view showing entity counts, safely truncated previews, live `Pseudonymize` / `Mask` toggle, copy, and paste actions.

## Privacy

All scanning and redaction run locally in memory. Nothing is sent over the network or logged to disk.
