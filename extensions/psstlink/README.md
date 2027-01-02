# PsstLink for Raycast

<p align="center">
    <img src="media/psstlink.png" width="200" height="200" />
</p>

Raycast extension for [PsstLink](https://psstlink.com/) — a zero-account service for sharing passwords, API keys, and other sensitive text via **one-time links**.

## About PsstLink

[PsstLink](https://psstlink.com/) is built for quick, careful handoffs: you whisper a secret into a link, someone opens it once, and the server copy is gone. No signup, no password vault, and no long-lived share URLs sitting in chat history.

| Feature | What it means |
| -------- | -------------- |
| **One view, then gone** | After a successful read, the server deletes the secret — the link cannot be replayed. |
| **Encrypted before upload** | Secrets are encrypted with AES-256-GCM in the client. The decryption key lives in the URL **fragment** (`#...`), so it is not sent to the server with the request. |
| **Zero accounts** | Create links without registering or managing another account. |

You can also use PsstLink from the website, connect assistants via [MCP](https://psstlink.com/connect), and read more about how it works on [In good hands](https://psstlink.com/in-good-hands).

This extension brings the same link-creation flow into Raycast so you can share a secret from the launcher without opening a browser tab.

## Why PsstLink (not another one-time-secret extension)?

Raycast already has extensions for other one-time secret services (for example **OTS**, **Yopass**, **Password Link**, and **One-Time Secret**). Those integrate with **third-party** APIs and hosting. This extension targets **[PsstLink](https://psstlink.com/)** specifically:

- **First-party service** — Links are created on `psstlink.com` (or a self-hosted instance via **PsstLink Base URL**), not on ots.sniptt.com, Yopass, or similar backends.
- **Same crypto as the website** — Encryption runs in the extension before upload; the decryption key stays in the URL `#` fragment, matching the PsstLink web app and [MCP server](https://psstlink.com/connect).
- **PsstLink-specific options** — Expiry presets and optional passphrase align with PsstLink’s `/api/secrets` API, not 
  another provider’s limits or auth model.

Users who already rely on PsstLink (or Alba Web Studio’s hosted instance) need a dedicated Raycast command rather than a new backend inside an unrelated extension.

## Requirements

- [Raycast](https://raycast.com/) (macOS or Windows)
- Network access to your configured PsstLink host (default: `https://psstlink.com`)

## Installation

![Share Secret form](./media/psstlink-1.png)

![Link created](./media/psstlink-2.png)

1. Install the extension from **Raycast → Store** and search for **PsstLink**.

2. If all you need is to share secrets, there’s nothing else you need to configure.

## How to use

1. Open Raycast (`⌘` `Space` on macOS, or your Raycast shortcut on Windows).
2. Run **Share Secret** (PsstLink).
3. Fill in the form:
   - **Secret** — Text to share (password, API key, recovery code, etc.). Leave empty to generate a **random password** when you create the link.
   - **Expire After** — How long the link stays valid before it expires unused (30 minutes through 7 days).
   - **Passphrase** — Optional. If set, the recipient must enter this passphrase in addition to having the full URL (including the `#` fragment).
4. Press **Create Link** (or submit the form).
5. On success, the **full PsstLink URL** (including the `#` key) is copied to your clipboard. Send that URL to the recipient over a channel you trust; share the passphrase separately if you used one.

**Important:** The recipient must use the **entire** URL, including everything after `#`. Without the fragment, the secret cannot be decrypted. Each link works **once** — after it is opened successfully, it cannot be used again.

You can open [psstlink.com](https://psstlink.com/) from the command’s **Open PsstLink in Browser** action.

## Extension preferences

In Raycast, open **Extensions → PsstLink → Configure Extension**:

| Preference | Description |
| ------------ | ------------- |
| **PsstLink Base URL** | Origin used to create secrets (default `https://psstlink.com`). |

## License

MIT — see `package.json`.

## Links

- **Website:** [https://psstlink.com](https://psstlink.com/)
- **Connect (MCP):** [https://psstlink.com/connect](https://psstlink.com/connect)
