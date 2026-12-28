# ReceiptEdit

Look up US sales tax, make invoice PDFs and check EU e-invoices with the free [ReceiptEdit API](https://receiptedit.com/developers).

A free ReceiptEdit account and API key are needed only to make PDFs (**Create Invoice**). Sales tax lookups and e-invoice checks work without an account.

## Commands

- **Look up Sales Tax by ZIP**: type a ZIP code (like `98101`) to see the combined rate with its state, county, city and district parts. When a ZIP crosses a tax boundary, each rate shows the part of the ZIP it covers. No key needed.
- **Search State Sales Tax**: 2026 rates for all 50 states, with the average combined rate and notes on groceries and lodging. No key needed.
- **Create Invoice**: fill in a form and get an invoice, quote, estimate, proforma invoice, credit note or purchase order as a PDF in your Downloads folder. 11 languages, two layouts and 14 common currencies. Your business details are remembered for next time.
- **Validate E-Invoice**: pick an XRechnung, Peppol BIS Billing 3.0, EN 16931 UBL or CII XML file, or a Factur-X or ZUGFeRD PDF, and see which official rules pass or fail. No key needed, and the file is not stored.

## API Key

Only **Create Invoice** needs a key. It is free: sign in at [receiptedit.com/account/developer](https://receiptedit.com/account/developer), create a key (it starts with `re_live_`) and paste it when Raycast asks. The free plan makes 300 documents a month. Use your own business name: names of brands from the ReceiptEdit template catalog are refused.

## Items

Write one item per line in the Items field:

```
Logo design | 1 | 450
Website pages | 6 | 120
Hosting setup | 75
```

The parts are description, quantity and unit price. With only two parts, the quantity is 1. Every line needs a price.

Numbers can use a decimal point or a decimal comma: `12.50`, `12,50`, `1,250.50` and `1.250,50` all work. A comma followed by three digits (`1,250`) groups thousands. Unclear numbers such as `1,2345` are refused with a message instead of being guessed.

## Data

Sales tax data is general rates only, not food, lodging or vehicle rates. For a filing or an audit, check the state's own lookup for the exact address. Data by [ReceiptEdit](https://receiptedit.com).
