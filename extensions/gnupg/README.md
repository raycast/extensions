# GnuPG for Raycast

Inspect your keyring, encrypt and decrypt text or files, and keep the passphrase prompt out of the terminal.

## Requirements

- macOS
- [GnuPG](https://gnupg.org) 2.2 or newer: `brew install gnupg`
- Raycast 1.26 or newer

The extension looks for `gpg` in `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/local/MacGPG2/bin`, `/opt/local/bin` and `/usr/bin`. If yours lives elsewhere, set the path in the extension preferences.

## Commands

| Command | What it does |
| --- | --- |
| **Search Keys** | Lists public and secret keys with fingerprint, algorithm, capabilities and trust. Copies the armored public key. |
| **Find Public Keys** | Looks someone up by email or fingerprint on WKD, keys.openpgp.org and ProtonMail, and imports what you pick. |
| **Encrypt Text** | Encrypts a snippet to one or more recipients and copies the armored result. |
| **Decrypt Text** | Decrypts an armored message and copies the plaintext. Prefills the clipboard when it contains a PGP message. |
| **Encrypt Files** | Encrypts the Finder selection or files you pick, writing `name.ext.gpg` next to each original. |
| **Decrypt Files** | Decrypts `.gpg`, `.pgp` and `.asc` files next to the originals. |

## Finding public keys

There is no global, searchable directory of OpenPGP keys that is both free and privacy-respecting, so the command queries the
three places that actually answer by identity:

1. **Web Key Directory** — the key is published by the person's own domain at
   `openpgpkey.<domain>/.well-known/openpgpkey/<domain>`. This is the strongest signal, because the domain vouches for the address.
2. **keys.openpgp.org** — requires the owner to have confirmed their email address. Lookup by exact email or fingerprint only.
3. **ProtonMail PKS** — covers Proton addresses.

A fourth source, **keyserver.ubuntu.com**, is the only one that accepts a name, but it returns unverified keys and is often offline.
It is opt-in and failures are shown as skipped sources instead of breaking the search.

Nothing is imported until you pick a result. Importing a public key does not grant it trust: certify the fingerprint out of band if
you need web-of-trust semantics.

## Passphrases and gpg-agent

Raycast commands have no terminal, so the usual `pinentry-curses` prompt cannot appear. The extension therefore runs gpg with `--pinentry-mode loopback` and sends the passphrase through a pipe (file descriptor 3). It never appears in the process list or on disk.

If you leave the passphrase empty, GnuPG will try its agent cache. `gpg-agent` keeps the passphrase for 10 minutes by default, so a single unlock covers a burst of work.

If you prefer the macOS Keychain dialog, configure `pinentry-mac` in `~/.gnupg/gpg-agent.conf` and install it with `brew install pinentry-mac`. The extension works with either setup.

## Trust

GnuPG refuses to encrypt to a key without a trusted certification. Instead of always passing `--trust-model always`, the extension asks once per session and only then retries. Keys without a trusted certification are labelled **Untrusted** in the recipient picker.

## Privacy

Everything runs locally against your own keyring. Only **Find Public Keys** reaches the network, and only to the sources listed above with the email or fingerprint you type; no analytics, no accounts and no telemetry. The extension stores no keys, messages or passphrases.

## Troubleshooting

**"GnuPG is not installed"** — install it with `brew install gnupg`, then reopen the command. Raycast does not inherit your shell `PATH`, so a custom install location has to be set in the preferences.

**"A passphrase is required"** — type it in the Passphrase field. If the key has no passphrase, leave the field empty.

**"No secret key available"** — the private key for this message is not in your keyring, or it lives on a smartcard that is not connected.

**Wrong passphrase** — check the keyboard layout, then try again; the agent caches unsuccessful attempts for a few seconds.
