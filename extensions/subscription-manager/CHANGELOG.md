# Subscription Manager Changelog

## [Exchange Rate Fallback] - {PR_MERGE_DATE}

- Exchange rates are read from a second host when Frankfurter fails, so totals keep converting foreign-currency subscriptions.

## [Customization Improvements] - 2026-12-02

- Added reusable custom services, custom categories, and custom lists.
- Custom services disappear from the service dropdown when their last subscription is deleted or changed to another service.
- Improved billing dates for month-end subscriptions and made missing currency exchange rates visible in totals.
- Changed the default primary currency to USD and added more payment method presets.

## [Export] - 2026-06-26

- Export subscriptions as JSON or CSV from the All Subscriptions command — save to Downloads or copy to the clipboard.
- Export the spending report as Markdown from the Analytics command, reflecting the active Group By view.

## [Initial Release] - 2026-06-08

- Track and manage recurring subscriptions with a calendar view, spending analytics, menubar totals, and billing-day notifications across 23 currencies and 5 billing cycles.
