# DumpScrub Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added `Scrub Clipboard PII` no-view command for one-shot local clipboard redaction.
- Added `Preview & Scrub Clipboard` command with entity counts, safe redacted preview, and live `Pseudonymize` / `Mask` mode switching.
- Added pure TypeScript zero-network detector covering emails, IPv4, IPv6, JWTs, Bearer tokens, API keys, DB URI passwords, Luhn-validated credit cards, US SSNs, and phone numbers.
