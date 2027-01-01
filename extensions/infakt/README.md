# inFakt

## Requirements

You need a paid inFakt subscription that includes API access. Every command and widget, including costs, uses the inFakt API, so nothing works without it. See the [inFakt pricing page](https://www.infakt.pl/cennik/) for the current plans and check that yours includes the API.

## How to get an API key?

1. Open https://app.infakt.pl/
2. Then open `Settings`
3. Select `API` in `Other options` section
4. Provide the `API Key Description` and `inFakt Password` to generate the key
5. Select the permissions `api:invoices:read`, `api:invoices:write`, `api:sensitive:bank_accounts:read`, `api:costs:read` and `api:costs:write`
6. Copy your personal `API Key`
7. Paste to `Raycast`
8. Enjoy using the extension!

## KSeF

To send invoices to KSeF, first connect your account to KSeF in the inFakt web app. An invoice sent to KSeF cannot be edited or deleted, only corrected.

## Costs

Costs need an API key with the permissions `api:costs:read` and `api:costs:write`. If your key is older, create a new one and replace it in the extension preferences.

An uploaded file waits in inFakt until it is entered into the books. Until then it has no seller, amount or dates here. Changes that affect a filed tax return can be made only in the inFakt web app.
