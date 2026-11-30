# Product roadmap

v1.1.0 adds Generate Developer Secret. The later releases below are the approved direction. They are not authorized for implementation until a later approval.

The long-term command list stays at eleven:

1. Offline Password Generator
2. Quick Random Password
3. Quick Memorable Password
4. Quick PIN
5. Check Password Strength
6. Bulk Generate Passwords
7. Manage Password Profiles
8. Generate from Profile
9. Generate Developer Secret
10. Hash & Encode
11. Inspect JWT

## v1.2.0 — Productivity

Favorites, pins, per-mode default profiles, profile import and export, policy presets including a Wi-Fi passphrase profile, bulk output formats, password policy validation, visibility preferences, and a shortcut to the existing bulk generator.

Profile revisions today use a SHA-256 compare-and-swap inside one store instance. Before relying on that for import, verify what happens when two Raycast commands write the same profile document. The check is not an atomic filesystem transaction.

CSV export needs two explicit formats: one that preserves exact values, and one that is safe to open in a spreadsheet. A format that claims to preserve exact values must not silently change a password. Spreadsheet-safe output may prefix cells that start with `=`, `+`, `-`, or `@`, and that transformation has to be labeled.

## v1.3.0 — Advanced generators

Pattern passwords, recovery codes, memorable word-length bounds, capitalization styles, and PIN digit exclusions or sampling without replacement. Wi-Fi belongs in v1.2 as a profile, not as a new generator.

Additional word lists and pronounceable passwords stay gated. A language is added only after its source, license, uniqueness, Unicode behavior, and entropy are verified. Hebrew and Arabic also need right-to-left rendering to be checked in Raycast. A pronounceable generator ships only with a fixed syllable inventory whose entropy is the exact sum of its draws.

## v1.4.0 — Hash, encoding, and JWT inspection

Local SHA-256, SHA-384, SHA-512, SHA3-256, and SHA3-512, streaming file checksums, encode and decode, and local JWT inspection. Decoding a JWT is not signature verification. MD5 and SHA-1 are not part of this release. Remote key fetch is out of scope.

## Platform evaluation

Windows support is an evaluation, not a promise. It depends on the Raycast Windows APIs, clipboard behavior, file selection, and a test on that platform. Do not add `windows` to `platforms` until that passes. A port by itself does not require v2.0.0.

Password history, vaults, stored TOTP secrets, sync, breach checks, external generation, clipboard expiration, background processes, and analytics stay out of every release.
