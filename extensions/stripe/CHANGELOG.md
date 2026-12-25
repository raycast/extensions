# Stripe Changelog

## [Widgets, Search and Account Switching] - {PR_MERGE_DATE}

### Added

- Widgets: Volume (gross volume, payments, refunds, failures for today, this week or this month), Balance (available, incoming, the next pending or in-transit payout), All Accounts (balance and gross volume for the chosen period), Volume Trend (gross volume per day over 7, 14 or 30 days, against the period before), Recent Payments (the last 3 payments: amount, status and time, with the customer in the tooltip; a failed attempt that was then paid is left out) and Subscriptions (new, canceled and canceling subscriptions). Read-only.
- Search Stripe command: paste an ID, a Dashboard link, an email or a name. Includes a customer detail view.
- Switch Stripe Account command, and a combined Account and Environment dropdown in lists without a status or category filter.
- Status filters and Stripe search on Charges and Payment Intents; category filter on Events.
- API keys are checked when saved, and the account ID is filled in.
- Read-only accounts hide refunds, cancellations and creation actions.
- Each account can have a default environment, and a Remove All Keys action.

### Changed

- Shorter labels: rows lead with the amount, status shows as a colored icon with a tooltip, and titles, actions and placeholders fit Raycast's window without cutting off amounts, accounts or Live/Test. All Accounts shows each account's balance and gross volume as separate stats.
- Lists load more results as you scroll instead of stopping at the first page.
- Amounts are formatted correctly for zero-decimal (JPY, KRW) and three-decimal (KWD, BHD) currencies.
- Refunds use the charge's real remaining amount, support partial refunds (⌥⇧⌘R) and send idempotency keys.
- Every confirmation names the account and Live or Test environment it will act on.
- Subscriptions can be canceled at period end, not only immediately.
- Events are grouped by category.
- The pending balance is called "Incoming", as in the Stripe Dashboard (Balance command and widget).
- Fully refunded charges are listed under Refunded instead of Successful.
- Open in Stripe Dashboard opens the right account when its ID is known.
- Retrying a refund after a timeout reuses its idempotency key, so it can't refund twice.
- Data from one account or environment no longer shows under another after switching.
- Keyboard shortcuts: Refund ⌘⇧R, Switch Environment ⌘⇧M, Switch Account ⌘⇧P, Copy ID ⌘⇧C and Copy Email ⌘⇧E in customer and subscription lists (⌘⇧C used to copy the email), Cancel Subscription Immediately ⌃⇧X; Delete uses Raycast's standard shortcut.
- Manage Subscriptions: ⌘↵ opens the subscription in the Dashboard; the cancel actions moved to their own section, and Cancel at Period End has no shortcut.
- Switching account keeps the current Test or Live environment. If the account has no key for it, the command says so instead of switching to the other environment.
- Stripe API version 2026-11-18.endive (was 2025-02-24.acacia), with the `stripe` SDK 23 and `@raycast/api` 2.16.
- Customer payments use the same shortcuts as Charges (Copy Charge ID ⌘C, View Receipt ⌘↵).
- Events tell "Charge Failed" from "Payment Failed", and payment intents without a description show the receipt email instead of repeating their status.

### Fixed

- Create Payment Link loads prices in one request instead of one per product, so large catalogs no longer hit Stripe's rate limit.
- Views opened from Manage Customers (payments, subscriptions) and other pushed screens no longer lose the active account.
- Fill Checkout types a valid future expiry date. Typing needs macOS; elsewhere it copies the card number.
- Manage Customers, Manage Subscriptions, Customer Payments and Create Payment Link show an error with Reload when loading fails, instead of an empty list.
- Error messages and "Report Error" no longer include the raw Stripe error, which can contain a masked key and the account ID.
- Prices billed every few months read "every 3 months" instead of "/ month".
- Adding an account while the active one has no keys makes the new account active.
- Editing the default account no longer overwrites keys set in preferences.
- A corrupted account list is backed up and can be reset instead of being silently replaced.

### Removed

- The "Copy Test Api Key" and "Copy Live Api Key" actions in Manage Stripe Accounts. API keys are never copied or shown in full.

## [Security Maintenance] - 2026-05-21

- Updated the extension to address security advisories.

## [V2 Overhaul] - 2025-12-07

Major update introducing multi-account management, enhanced coupon workflows, and significantly improved user experience. This release maintains full backward compatibility with existing setups.

### Added

- **Multi-Account & Sandbox Management**
  - New "Manage Stripe Accounts" command for managing multiple Stripe profiles
  - Add, edit, and switch between multiple Stripe accounts or sandboxes
  - Support for Stripe's new Sandbox environments
  - Define separate profiles for test, live, or custom sandbox environments
  - Existing `stripeLiveApiKey` and `stripeTestApiKey` preferences automatically mapped to default profile

- **Coupon Management**
  - New "Create Coupon" command with support for value-based and percentage-based coupons
  - Expiration settings, custom naming, and direct clipboard copy
  - New "Create Quick Coupon" command for one-click percentage coupon creation with autogenerated IDs

- **Payment Link Creation**
  - New "Create Payment Link" command to generate payment links directly against Stripe products

- **Improved User Guidance**
  - Markdown-based inline guides for missing or invalid API keys
  - Updated README with full command reference, multi-account setup guide, and troubleshooting section

### Improved

- **Developer Experience**
  - Major codebase refactor with centralized management for shortcuts, mappers, color and icon renderers
  - Stronger type safety using official Stripe SDK types
  - Extensive JSDoc coverage throughout the codebase
  - Simplified utilities, hooks, and file structure for better maintainability

- **UX & Presentation**
  - Refined list-based commands (Payment Intents, Charges, Balance Transactions, Events, etc.)
  - Grouped and categorized data by relevance
  - Cleaner metadata display with improved readability
  - More intentional presentation of key fields

### Compatibility

- No breaking changes
- All existing API key preferences are fully supported
- Seamless upgrade path for users on earlier versions

## [Windows Support] - 2025-10-03

Marked as Windows compatible.

## [Manage customers & subscriptions command] - 2025-09-09

Adds a new command to manage customers and subscriptions

## [Open in Stripe Dashboard] - 2025-05-05

Fixed the `Open in Stripe Dashboard` action to stop adding an extra leading slash to the URL pathname.

## [Fill Checkout] - 2024-12-04

Added the `Fill Checkout` command that uses Stripe's test cards to automatically fill in a checkout form.

## [Added Commands] - 2022-08-05

Added commands:

- Balance Transactions
- Balance
- Charges
- Connected Accounts
- Events
- Payment Intents

## [Initial Version] - 2022-04-14
