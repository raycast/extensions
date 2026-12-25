# Paymos for Raycast

Create and inspect crypto invoices with a [Paymos](https://paymos.io) account and Payment API key, or verify canonical HMAC-SHA256 webhooks offline directly from Raycast.

## Features

- **Create Invoice** (`create-invoice`): Create hosted Paymos invoices via `POST /v1/invoices` priced in fiat or accepted crypto assets, and automatically copy the hosted checkout `payment_url` to your clipboard.
- **List Invoices** (`list-invoices`): Browse recent invoices via `GET /v1/invoices?project_id=...&limit=25`, filter by status, inspect full payment & transfer details (`GET /v1/invoices/{id}`), copy checkout URLs, and cancel `awaiting_client` invoices (`POST /v1/invoices/{id}/cancel`).
- **Verify Webhook Signature** (`verify-webhook`): 100% offline developer tool to verify or sign canonical `X-Webhook-Signature` (`t=<unix>,v1=<64-hex>[,v1=<64-hex>]`) HMAC-SHA256 headers with dual-`v1=` rotation and 300-second replay-window validation.

## About Paymos

[Paymos](https://paymos.io) is a custodial crypto payment gateway accepting **4 stablecoins** (**USDT**, **USDC**, **USD1**, **DAI**) and **1 gold-backed asset** (**XAUT**) across **13 mainnet networks** for deposits (`TRC20`, `ERC20`, `BEP20`, `POLYGON`, `ARBITRUM`, `OPTIMISM`, `BASE`, `TON`, `AVAX`, `SOL`, `NEAR`, `PLASMA`, `SUI`) and **11 networks** for withdrawals (`NEAR` and `SUI` are deposit-only).

- Unified merchant balance per asset with no rolling reserves and no forced conversion.
- Standard **1.0%** incoming processing fee (reduced rate of **0.3%** available on request) and **0% Paymos withdrawal commission** (only the disclosed network fee applies).
- Separate **Payment** (`pk_test_*` / `pk_live_*`) and **Payout** (`rk_test_*` / `rk_live_*`, covering balances and withdrawals) HMAC-SHA256 API keys.

## Setup

**Verify Webhook Signature** works 100% offline with no Paymos account or API credentials required. **Create Invoice** and **List Invoices** require a Paymos account and Payment API credentials:

1. Sign in to your [Paymos](https://paymos.io) account, create a Payment API key (`pk_test_*` for Sandbox or `pk_live_*` for Production), and copy your API secret and prefixed Project ID (`prj_...`) from your Paymos dashboard.
2. Open **Paymos** preferences in Raycast and fill in:
   - **Payment API Key**: `pk_test_...` or `pk_live_...`
   - **Payment API Secret**: paired HMAC-SHA256 signing secret
   - **Project ID**: `prj_...`
   - **Webhook Signing Secret** *(optional)*: `whsec_...` default for offline webhook verification
3. Both Sandbox (`pk_test_*`) and Production (`pk_live_*`) keys talk to the single canonical API base URL: `https://api.paymos.io`.

## Authentication & Webhook Verification

- **API Requests**: Signed locally using `X-Request-Timestamp` and `Authorization: HMAC-SHA256 {api_key}:{base64_hmac}` with canonical RFC 3986 sorted query parameters and an empty body hash (`""`) when a request has no body.
- **Webhooks**: Verified locally with Node.js `crypto.timingSafeEqual` against `HMAC-SHA256(secret, "${t}.${rawBody}")`, supporting dual-`v1=` secret rotation headers and rejecting replayed timestamps outside the 300-second tolerance window.

## Documentation & Support

- Paymos Homepage: [https://paymos.io](https://paymos.io)
- Developer Overview: [https://paymos.io/docs/overview](https://paymos.io/docs/overview)
- Server SDKs & API Signing: [https://paymos.io/docs/server-sdks](https://paymos.io/docs/server-sdks)
- Webhooks & Signature Verification: [https://paymos.io/docs/webhooks](https://paymos.io/docs/webhooks)
- Source Repository: [https://github.com/Paymos-labs/raycast-paymos](https://github.com/Paymos-labs/raycast-paymos)
- Support: [support@paymos.io](mailto:support@paymos.io)

## License

MIT — Copyright (c) 2026 Paymos Labs.
