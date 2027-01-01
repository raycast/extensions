# inFakt Changelog

## [Costs] - {PR_MERGE_DATE}

- Added searching costs by seller, tax number, document number and description, with filters for unpaid, overdue and not accounted ones.
- Added the details of a cost with its notes, and downloading its files.
- Added setting costs as paid or unpaid, adding notes, and deleting costs. Uploaded files can also be renamed and given a category.
- Added uploading invoices and receipts as costs, starting with the files selected in Finder.
- Added widgets with unpaid costs and payables.
- Added a message naming the permission your API key lacks. Costs need a new key with `api:costs:read` and `api:costs:write`.
- Fixed the receivables widget leaving out currencies when there are more than four.

## [KSeF, Widgets, Clients and Reliable Prices] - 2026-12-16

- Added sending invoices to KSeF with their status and KSeF number. An invoice sent to KSeF can no longer be edited or deleted.
- Added downloading an invoice as a PDF. inFakt marks a downloaded invoice as printed.
- Added copying a link that lets the client view the invoice online.
- Added the type (VAT or proforma), dates, due date, currency and notes to the invoice form. Choosing a client fills in their payment term, payment method and notes.
- Added the details inFakt requires for foreign currencies, clients from abroad and the `zw` VAT rate.
- Added issuing a similar invoice from an existing one.
- Added creating, editing and deleting clients, with the payment term, payment method and notes to fill in on their invoices.
- Added creating an invoice for a client from the list, and a new client without leaving the invoice form.
- Added widgets with unpaid invoices, receivables, a sales chart and a sales goal.
- Added Polish keywords, so commands can also be found by words such as `faktura` or `klient`.
- Fixed invoices and products being saved with a wrong or empty price. Prices are now entered in full units (`99.99` or `99,99`) per item, and the quantity multiplies them.
- Fixed failed actions being reported as successful. The message from inFakt is now shown instead.
- Fixed setting an invoice as paid.
- Fixed amounts in other currencies being shown in PLN, and prices with a VAT symbol such as `zw` not being calculated.
- Fixed editing an invoice clearing details such as the GTU code, PKWiU and discount.
- Fixed new invoices leaving out the GTU code, PKWiU and other tax codes of a product.
- Fixed form drafts not being restored and the recipient missing from the mail form.
- Invoices can now be searched by client name, and lists are no longer limited to 100 records.
- Added a warning before editing an invoice that was already sent, because inFakt turns it back into a draft.
- Added setup instructions next to the API key field.
- Updated to Raycast API 2 and its common keyboard shortcuts.

## [Security Maintenance] - 2026-05-21

- Updated the extension to address security advisories.

## [Add shortcut to send via mail] - 2023-12-01

## [Add invoice details page] - 2023-11-30

## [Fix types of Bank Account] - 2023-06-22

## [Initial Version] - 2023-03-21
