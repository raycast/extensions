# Share Secret

Share passwords, API keys and other secrets as end-to-end encrypted, one-time links via [ots.sniptt.com](https://ots.sniptt.com).
Copy a secret, run a command, and paste a link that works exactly once.

## Commands

- **Share Clipboard as One-Time Link**: encrypts whatever is on your clipboard and replaces it with a one-time link. No window, just a confirmation.
- **Create One-Time Link**: write or edit a secret in a form (prefilled from your clipboard) and choose the expiry and region before copying the link.

## Assign a hotkey

For the fastest flow, give the quick command a hotkey: Raycast Settings → Extensions → Share Secret → Share Clipboard as One-Time Link → Record Hotkey. We suggest ⌥⌘S.

## How the encryption works

- Your secret is encrypted inside Raycast, on your Mac, with AES-256-GCM and a random key.
- The key only exists after the `#` in the link. Browsers never send that part to a server, so OTS never sees it.
- OTS only stores ciphertext, and deletes it after the first view or when it expires.
- Links use the same encryption format as the official [`ots` CLI](https://github.com/sniptt-official/ots) and open in the ots.sniptt.com web viewer.

## Clipboard note

The finished link is copied as a concealed item, so clipboard managers that respect it skip it. The secret you copied first, however, is still in your clipboard history. Clear it from Clipboard History if you need to.

## Preferences

- **Default Expiry**: 5 minutes to 7 days (default: 24 hours).
- **Default Region**: United States (us-east-1) or Europe (eu-central-1) (default: United States). This is where the encrypted secret is stored.

Secrets can be up to 2,048 characters.

## Credits

Built on the work of [OTS by Sniptt](https://github.com/sniptt-official/ots), licensed under Apache-2.0. This extension is an independent project and is not affiliated with or endorsed by Sniptt.
