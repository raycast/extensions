# ZuvoSign for Raycast

Send PDFs for signature and follow your signature requests with [ZuvoSign](https://zuvosign.com).

**Pricing:** the extension is free and uses the ZuvoSign API with your own key. Test mode is free. Live use includes the
first 10 documents each month; after that you pay for each document or choose a monthly plan. See the prices at
[zuvosign.com/developers](https://zuvosign.com/developers).

| Command | What it does |
|---|---|
| Send PDF for Signature | Uses the PDF selected in Finder or File Explorer, or one you choose. Add one or two people and a message, then send. Each person gets a signature box and a date at the bottom of the last page. Or choose Place Fields in ZuvoSign to finish the draft on the website. |
| My Signature Requests | Your requests with their status, newest first, with a status filter. Send a reminder, download the signed PDF to Downloads, or open the request in ZuvoSign. |

## Set up

1. In ZuvoSign, open Developers, API keys, and make a key with the read, files, write and send scopes. A test key
   (`zs_test_`) is a good start: test requests are never emailed.
2. Open the extension's preferences in Raycast and paste the key into **API Key**. Raycast keeps it in its password
   store; the extension sends it only to https://api.zuvosign.com.

Your account's own limits apply, exactly as on the website. Nothing is overwritten: a signed PDF whose name is
already in Downloads is saved under a new name.

If ZuvoSign has paused apps from Raycast for a while, the extension says so in a toast and changes nothing.
