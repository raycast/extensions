# inFakt

## How to get an API key?

1. Open https://app.infakt.pl/
2. Then open `Settings`
3. Select `API` in `Other options` section
4. Provide the `API Key Description` and `inFakt Password` to generate the key
5. Select the permissions `api:invoices:read`, `api:invoices:write` and `api:sensitive:bank_accounts:read`
6. Copy your personal `API Key`
7. Paste to `Raycast`
8. Enjoy using the extension!

## KSeF

To send invoices to KSeF, first connect your account to KSeF in the inFakt web app. An invoice sent to KSeF cannot be edited or deleted, only corrected.

## Development

`npm run dev` connects to the [inFakt sandbox](https://konto.sandbox-infakt.pl/rejestracja) instead of a real account, so it needs an API key generated there. The version from the Store always uses the real one.
