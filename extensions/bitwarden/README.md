<div align="center">
  <img src="assets/bitwarden-512.png" width="128" height="128" />

  <br/>

# Bitwarden Vault

Access your Bitwarden vault directly from Raycast

🔎 &nbsp; Search your vault &nbsp; 📋 &nbsp; Copy and paste any field &nbsp; 🔑 &nbsp; Generate passwords and TOTP codes &nbsp; ✏️ &nbsp; Edit items &nbsp; ⭐ &nbsp; Mark items as favorites

</div>

<br/>

## Verification Codes widget

In Raycast, open **Manage Widgets** and add **Verification Codes** from Bitwarden Vault. Click the card or press Return to open the authenticator. Unlock your vault if prompted. Each code shows its remaining seconds. Items that require password confirmation stay hidden until you confirm.

Raycast saves widget cards to disk. This card contains only the shortcut. It never loads vault items, account names or codes in the background.

## Ask AI

Mention `@bitwarden` in Raycast AI Chat or Quick AI and confirm the local view you want to open.

- `@bitwarden Generate a 24-character password`
- `@bitwarden Make a six-word passphrase`
- `@bitwarden Open my authenticator`
- `@bitwarden Search my vault`
- `@bitwarden Create a login`

Enter search terms and credentials in Bitwarden. Keep secrets out of chat, since your prompt goes to the selected AI provider. The tool passes only the view and an optional length to the extension. It returns a short status message. Unlocking, viewing results, copying and saving stay in the local commands.

The generator accepts 16–128 characters or 5–20 words from AI and defaults to 24 characters or 6 words. You can adjust the options before copying. The existing commands also work without Raycast AI.

## Setup

### Set your account's API secrets

> 1 - Get the secrets from your account [security settings](https://vault.bitwarden.com/#/settings/security/security-keys) (`View API Key` button). For more information check the official [documentation](https://bitwarden.com/help/personal-api-key/#get-your-personal-api-key)
>
> <img src="assets/setup-secrets-1.png" width="700" />

> 2 - Paste the secrets in the corresponding fields the **first time you use** the extension or in the **extension settings**.
>
> <img src="assets/setup-secrets-2.png" width="700" />
> <img src="assets/setup-secrets-3.png" width="700" />

You're all set! 🎉

### Local Installation

If you wish to use your own local Bitwarden CLI, you can do so by entering the corresponding path in the `Bitwarden CLI Path` field (tip: use the `where bw` command to find the path).

### Self-hosted Instance

This extension connects to Bitwarden-hosted servers by default, but can be configured to use a self-hosted Bitwarden instance instead. If the self-hosted Bitwarden server requires a self-signed TLS certificate, add the path to the extension settings.

## Security

The extension relies on the Bitwarden CLI, so every security consideration that applies to the CLI applies to the extension as well. See <https://bitwarden.com/help/article/cli-security/> for more information.

### Caching

To show results sooner, the extension caches item and folder names, usernames, website addresses and other list metadata. The cache excludes passwords, TOTP secrets, private keys and note contents. It is encrypted using a key derived from the configured API client secret. You can turn off **Enable Caching** in the extension preferences.
