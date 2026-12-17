# Mollie Changelog

## [Revenue, invoices, customers, widgets and Raycast AI] - {PR_MERGE_DATE}

- **Menu bar**: today's revenue compared to yesterday at the same time, the last 7 days, latest payments and your balance, with amounts lined up. Notifies you when payments come in, refreshes every 5 minutes and can show only an icon.
- **New: Revenue** per day, week or month as a chart, by payment method, with CSV export.
- **Search Payments**: split view with details, refunds for part of a payment, cancel open payments, copy checkout links, and older payments load as you scroll. Refunded and charged back payments are marked as such. ⌘↵ now shows or hides the details, and Refund moved to ⌘⇧R, so a refund is never one keystroke away.
- **Create Payment Link**: amount and description as arguments, currency, payment methods and amounts like `1.250,00`. Single-use links no longer expire after a few minutes.
- **New: Search Payment Links** with a QR code next to each link, its payments, archive and delete.
- **New: Balance and Payouts** with a revenue and cost breakdown per payout, and a CSV export for your accounting.
- **New: Search Invoices** to create, send and follow up invoices, and mark them as paid.
- **New: Search Customers** with what each customer paid, their subscriptions and how they can be charged.
- **New: Find in Mollie** finds the payment, payout, link, invoice or customer behind a copied ID, bank reference, email or amount.
- **New widgets**: Revenue Today, Revenue Chart and Latest Payments.
- **Search Subscriptions**: customer names, monthly recurring revenue, payments per subscription.
- **Raycast AI**: ask about revenue, payments and your balance, or create a payment link.
- **Test Mode** preference.
- You'll be asked to log in to Mollie once more, to allow reading customers.

## [Initial Release] - 2026-01-26

### Fixed

- Fixed TypeScript type errors for strict type checking

## [Initial Release] - 2026-01-24

First launch of Mollie for Raycast.

### Features

- **Menu Bar Revenue**: Display daily sales revenue and transaction count in the menu bar
- **View Payments**: Browse and filter payments by status, refund payments, open in dashboard
- **View Subscriptions**: List all subscriptions across customers with status filtering, cancel subscriptions
- **Create Payment Link**: Generate payment links with custom amounts, descriptions, and expiry dates
