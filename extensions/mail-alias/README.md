# Mail Alias for Raycast

Search, copy, toggle, and create [SimpleLogin](https://simplelogin.io) email aliases from Raycast using the `mail-alias` CLI.

This is an unofficial extension. It is not connected to Proton or SimpleLogin.

## Setup

1. Install the `mail-alias` CLI:

   ```sh
   brew install yosofbadr/tap/mail-alias
   ```

2. Store your SimpleLogin API key in the macOS Keychain:

   ```sh
   mail-alias login
   ```

   Create an API key on the SimpleLogin website under API Keys.

## Commands

- **Aliases**: Search your SimpleLogin aliases, filter by active or disabled status, copy addresses, toggle aliases on or off, or generate a reverse-alias to write to a recipient.
- **Create Alias**: Pick one of your verified custom domains, enter a prefix, add an optional note, display name, or mailboxes, create the alias, and copy it straight to the clipboard.

## Development

```sh
npm install
npm run lint
npm test
npm run build
```
