# 86HC Hong Kong Company KYB Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Search HK Company** command covering 3.94M+ Hong Kong entities via the 86hc.com REST API (zero-key guest mode supported).
- Added **Check W-8BEN-E BRN/UBI** command to verify a Hong Kong counterparty's 8-digit BRN/UBI as the official IRS `Form W-8BEN-E` Foreign TIN, strictly isolated from legacy 7-digit `CR No.` (ceased at `3352767` on `2023-12-26`).
- Added **Check Form NAR1 Deadline & Late Fees** command to inspect 42-day statutory deadlines, Cap. 622K higher registration fee tiers (`HK$ 105–3,480`), and IRD `BRC` renewal fees.
- Added macOS and Windows cross-platform support and optional `hkq_live_...` API key preference.
