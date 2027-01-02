# Connect inFakt

1. Open [inFakt](https://app.infakt.pl/) and go to **Settings → Other options → API**.
2. Enter a description and your inFakt password to generate a key.
3. Select these permissions for the key:
   - `api:invoices:read` to see invoices, clients, products and VAT rates
   - `api:invoices:write` to create, edit, send and delete them
   - `api:sensitive:bank_accounts:read` to choose a bank account on an invoice
   - `api:costs:read` to see costs
   - `api:costs:write` to upload, pay, describe and delete them
4. Copy the key and paste it into the **X-inFakt-ApiKey** field.

## KSeF

To send invoices to KSeF, first connect your account to KSeF in the inFakt web app. An invoice sent to KSeF cannot be edited or deleted, only corrected.

## Costs

Costs need an API key with the permissions `api:costs:read` and `api:costs:write`. If your key is older, create a new one and replace it in the extension preferences.

An uploaded file waits in inFakt until it is entered into the books. Until then it has no seller, amount or dates here. Changes that affect a filed tax return can be made only in the inFakt web app.
