# 86HC Hong Kong Company KYB

Verify Hong Kong legal entities, validate **8-digit Business Registration Numbers (`BRN` / `UBI`)** for IRS `Form W-8BEN-E`, and check **Form `NAR1`** Annual Return deadlines directly from Raycast on **macOS** and **Windows**.

Powered by the official **86hc.com REST API** (`https://www.86hc.com/wp-json/hkquery/v1/mcp/*`), covering **3.94M+** live and dissolved Hong Kong entities under the Companies Ordinance (Cap. 622) and Business Registration Ordinance (Cap. 310).

## Commands

| Command                                  | Purpose                                                                                                                                                        | Detail Credits                |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------- |
| **Search HK Company**                    | Search Hong Kong entities by English name, official Chinese name, 8-digit `BRN / UBI`, `BRC` number (e.g. `66820292-000-10-26-2`), or legacy 7-digit `CR No.`. | 0 (shared daily search quota) |
| **Check W-8BEN-E BRN/UBI**               | Verify a counterparty's 8-digit `BRN / UBI` for IRS `Form W-8BEN-E` Part I, Line 9b (Foreign TIN), plus a FinCEN CDD documentary checklist.                    | 1 profile lookup per check    |
| **Check Form NAR1 Deadline & Late Fees** | Compute incorporation anniversary, 42-day `Form NAR1` statutory deadline, Cap. 622K higher registration fees (`HK$ 105–3,480`), and IRD `BRC` renewal fees.    | 0 (100% free endpoint)        |

## Statutory Identifier Separation (`BRN / UBI` vs. Legacy `CR No.`)

| Identifier          | Format                                       | Status Under Hong Kong Law                                      | IRS `Form W-8BEN-E` Line 9b    |
| :------------------ | :------------------------------------------- | :-------------------------------------------------------------- | :----------------------------- |
| **`BRN / UBI`**     | 8 digits (e.g. `66820292`)                   | Active Unique Business Identifier from `2023-12-27` (Cap. 310)  | **Yes — Official Foreign TIN** |
| **Legacy `CR No.`** | 7 digits (up to `3352767`) or `F` + 7 digits | Ceased issuing for local companies on `2023-12-26` at `3352767` | **No — Do not enter as TIN**   |

BRC branch suffixes (such as `66820292-000-10-26-2`) are automatically normalized to the 8-digit `BRN`. Entities incorporated on or after `2023-12-27` have no legacy numeric `CR No.`; the extension leaves `CR No.` clearly marked as not issued rather than copying the `BRN`.

## Cap. 622K Private Company `Form NAR1` Fee Schedule

| Delivery Timing                      | Statutory Fee (`HKD`) | Classification                   |
| :----------------------------------- | :-------------------- | :------------------------------- |
| Within 42 days after anniversary     | `HK$ 105`             | Standard registration fee        |
| More than 42 days to 3 months        | `HK$ 870`             | Higher registration fee (Tier 1) |
| More than 3 months to 6 months       | `HK$ 1,740`           | Higher registration fee (Tier 2) |
| More than 6 months to 9 months       | `HK$ 2,610`           | Higher registration fee (Tier 3) |
| More than 9 months after anniversary | `HK$ 3,480`           | Higher registration fee (Tier 4) |

Late delivery incurs a **higher registration fee** under Cap. 622K Schedule 1. Separately, failure to deliver may lead to prosecution and a court **statutory fine** under Cap. 622 s.662(6) (up to Level 5, `HK$ 50,000`, plus a daily default fine of `HK$ 1,000`).

## Zero-Key Access & Optional API Key

The extension works immediately with no account required:

- **Zero-Key Guest Mode**: `15` searches/day and `3` full company profiles/day per IP.
- **Free Personal API Key**: Sign in free at [86hc.com/en/user?tab=mcp#mcp](https://www.86hc.com/en/user?tab=mcp#mcp) to generate a personal `hkq_live_...` key (`50` searches/day and `20` full profiles/day, reset at `00:00 HKT`).
- **Optional Paid Query Credits**: For higher volume, 100 permanent credits (`HK$ 100`, unlocking `300` searches/day) are available externally on `86hc.com`.

## Preferences

- **86HC API Key (Optional)**: Stored locally in Raycast encrypted preferences and sent solely via HTTPS `X-API-Key` header to `https://www.86hc.com/wp-json/hkquery/v1/mcp/*`.
- **Display Language**: Choose English (Hong Kong Oxford English), Traditional Chinese (`繁體中文`), or Simplified Chinese (`简体中文`). Official Traditional Chinese company names are preserved verbatim in EN and TC views.

## Privacy & Data Handling

In **Search HK Company**, search text is transmitted over HTTPS to `https://www.86hc.com` automatically as you type (throttled once at least 2 characters are entered). In **Check W-8BEN-E BRN/UBI** and **Check Form NAR1 Deadline & Late Fees**, only the company name, 8-digit `BRN / UBI`, `BRC` string, or legacy `CR No.` that you provide as a command argument or submit in the form is transmitted. Zero telemetry, zero analytics cookies, and zero third-party data resale.

- Privacy Policy: [86hc.com/en/privacy-policy](https://www.86hc.com/en/privacy-policy)
- Terms of Service: [86hc.com/en/terms-of-service](https://www.86hc.com/en/terms-of-service)
- Support: `support@86hc.com`

---

<sub>Operated by HC BUSINESS LIMITED (CR No. 2442486 · BRN: 66820292 · Licensed TCSP: TC006431). Independent corporate intelligence platform — not a government registry or bank.</sub>
