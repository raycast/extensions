# Mailvetted

Verify email addresses with [Mailvetted](https://mailvetted.com) without leaving Raycast.

## Setup

This extension needs a Mailvetted account and an API key.

1. Create a free account at [mailvetted.com](https://mailvetted.com/register). New accounts get free starter credits, so you can try the extension without paying.
2. Open **My account > API keys** and create a key.
3. Paste it into the extension preferences. Raycast stores it as a password preference.

Each verification uses one credit (unknown results are free). When the starter credits run out, buy a credit pack or a monthly plan at [mailvetted.com/pricing](https://mailvetted.com/pricing). Reading your balance is always free.

Want to try the extension first? Use a **test key** (`ev_test_…`). It never spends credits and returns fixed sample results chosen by the part before the `@`: `deliverable@`, `undeliverable@`, `risky@`, `catchall@`, `disposable@`, `role@` and `unknown@` (anything else is deliverable). Sample results are never saved to your history.

## Commands

### Verify Email

Type or paste an address and press Enter. You can also pass it as a command argument, or use the command as a fallback command. If you open it with an address selected or on your clipboard, it is filled in for you.

Each result shows:

- **State**: deliverable, risky, undeliverable or unknown, with the reason in plain words
- **Score** out of 100 and the reason code
- **Signals**: catch-all domain, disposable, role address, free provider
- **Mail provider** and the MX record used
- **Did you mean**: a typo suggestion you can verify with `⌘ ↵`

Unknown results (for example a mail server that timed out) are free.

Your last 50 results are kept on this device, so you can reopen one without spending another credit. Filter them by state from the search bar dropdown. Turn recording off in preferences.

### Verify Emails from Clipboard

Finds every address in your selection or clipboard (a column copied from a spreadsheet, a CSV, an email thread, a signature) and verifies up to 50 of them. With a live key, you are asked to confirm before **Verify All** spends credits on more than one address; verifying a single row is a deliberate one-credit action, like the Verify Email command. Then copy only the deliverable or undeliverable addresses, or the full result as CSV.

### Check Credits

Shows your remaining balance. After you open **Verify Email** once, the balance also appears next to the command in root search.

## Raycast AI

The extension gives Raycast AI two tools, so you can ask in plain language:

```
@mailvetted is jane@example.com a real address?
@mailvetted how many credits do I have left?
```

Verifying spends one credit (unknown results are free); reading the balance is free.

## Privacy

Your API key is sent only as a request header to `mailvetted.com`, never in a log. The address you check is sent to the Mailvetted API, which is the point of the extension. If you use the AI tools, the address and the result also reach the model behind Raycast AI.

Verification history is kept in Raycast's local storage on this device and is never sent anywhere. Opening a command reads your selection and clipboard only to find addresses; nothing is sent until you verify.

## Links

- [API documentation](https://mailvetted.com/docs/api)
- [Pricing](https://mailvetted.com/pricing)
