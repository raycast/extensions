# Paymos Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Create Invoice** command to create hosted Paymos crypto payment invoices (`POST /v1/invoices`) and copy the checkout `payment_url` to clipboard.
- Added **List Invoices** command to browse and filter recent invoices (`GET /v1/invoices`), inspect payment details, copy checkout URLs, and cancel `awaiting_client` invoices (`POST /v1/invoices/{id}/cancel`).
- Added **Verify Webhook Signature** offline developer tool to verify and sign canonical `X-Webhook-Signature` HMAC-SHA256 headers with dual-`v1=` rotation and 300-second replay-window checks.
