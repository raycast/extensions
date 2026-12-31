<p align="center">
   <img src="./assets/icon.png" width="150" height="150" />
</p>

# Ente Auth - Raycast extension

Easily integrate your **Ente Auth** with Raycast using this simple extension to query your Ente Auth TOTP accounts.

Sign in to Ente for automatic cloud sync, or keep using CLI exports. In import mode, the workflow uses Ente CLI to export your secrets from Ente Auth and then stashes them securely into Raycast's encrypted database.

## Features

- Cloud Sync: Sign in once. **Get TOTP** syncs encrypted entries each time it opens, with no CLI or export file needed.
- Offline Codes: Use the last valid encrypted cache when Ente cannot be reached.
- Imports: Ability to dynamically import secrets
- TOTP Code Display: Fetches and displays TOTP codes from cloud sync or Ente Auth exports.
- TOTP Settings: Uses each entry's algorithm, digit count, and period for current codes, next codes, and countdowns.
- Sorted Data: Most used TOTP codes will be displayed at the top. Use ⌘ + [Number] to select.
- Service Icons: Automatically fetches a brand icon for each account from the Ente custom-icon registry, with a Simple Icons fallback. If neither has a match, it falls back to a favicon (when a URL is set in the notes) and then a default icon. Use the **Refresh Icons** action (⌘R) to re-download.
- Metadata Display: Shows detailed metadata for each TOTP.
- Progress Indicator: Visual progress indicator for the remaining time of the current TOTP code.
- Tag Support: Displays tags associated with each TOTP secret.
- Clipboard Actions: Allows users to copy the current and next TOTP codes to the clipboard with a single click.

## 🚀 Setup

### Cloud Sign-In

1. Run **Sign in to Ente** in Raycast.
2. Enter your Ente email address and password. The password is used on this device to sign in and unlock your keys. It is not sent to Ente directly or saved anywhere.
3. Leave **Server URL** blank for `https://api.ente.com`. For a custom server, enter its Museum API origin, for example `https://api.ente.example.com`.
4. Complete email verification and account TOTP verification if required. Each step shows the selected server.
5. **Get TOTP** opens and starts sync. The list section shows the saved server beside the last sync time, including when you use cached codes offline.

Sign-out removes the local cloud session and cache, even when the server is offline.

Passkey sign-in is not supported. Workaround: Enable account TOTP in Ente to sign in without removing passkeys. When Ente offers both a passkey and account TOTP, the extension uses TOTP.

If you cannot use TOTP, remove all passkeys in Ente, sign in to the extension, then add a passkey again. If you sign out or Ente ends the session, you must sign in again with this workaround.

### Homebrew (Recommended)

You can install the Ente CLI using [Homebrew](https://formulae.brew.sh/formula/ente-cli#default) for a simpler and more automated setup. Run the following command in your terminal:

```bash
brew install ente-cli
```

Once installed, verify the installation:

```bash
ente version
```

### Github Release (Optional)

To use import mode in the **Ente Auth** extension, you'll need the **Ente CLI**. Follow the steps below to install it:

1. Visit the [Ente CLI releases page](https://github.com/ente-io/ente/releases?q=tag%3Acli-v0).
2. Download the latest version for **macOS**.
3. Move the binary to `/usr/local/bin` and make it executable with the following commands:

   ```bash
   sudo mv /path/to/ente /usr/local/bin/ente
   sudo chmod +x /usr/local/bin/ente
   ```

Once installed, verify that it's working by running the following command in your terminal:

```bash
ente version
```

### 2. Configure Ente CLI

- Run `ente account add` to authenticate yourself with Ente CLI.
- You'll first be prompted for the app type. Enter `auth`.
- Next, you'll be asked for an export directory. You can choose any path you wish, but it must exist before you press return, else Ente CLI will not accept it.
- Finally, you'll be prompted to provide your Ente login credentials.

> To ensure the extension can import your accounts from Ente Auth, you'll need to define the "Ente CLI Export Location" when you add this extension to Raycast.
> This path should be the same one you configured when adding your Ente account.
> To show the Ente CLI's configured export path, run `ente account list` and refer to the `ExportDir` value.

---

## 📖 Usage Instructions

1. **Launch Raycast**

2. **Import Your Data (Import Mode Only)**
   - To import your Ente Auth TOTP accounts, simply trigger the workflow by running **`Import Secrets`** in Raycast.

3. **Search for an Ente Auth TOTP account**
   - To list all of your Ente Auth TOTP accounts, run `Get TOTP`.
   - Search for a specific account.
   - You can change the preferred action when `Enter` is pressed (e.g. Paste or Copy).
   - The search supports loose search queries, matching words in the account name in any order.
     - For example "Docker Hub" will match with the queries "Docker Hub", "Hub", "Do Hu".

---

### Other Usages

- **Export Secrets** – Creates a file named `ente_auth.txt` in the CLI’s configured export directory (`exportDir`).
- **Delete Export** – Removes the `ente_auth.txt` file from the same directory.

### Manual Imports

To import secrets manually:

1. From your terminal, run:

   ```bash
   ente export
   ```

2. Then in Raycast, run **Import Secrets**.

Alternatively, you can perform both steps using the UI, as long as the `ente_auth.txt` file is placed in the configured export directory.

```bash
# Example of configured export path from `ente account list`
❯ ente account list
Configured accounts: 1
====================================
Email:     ente@domain.com
ID:        1111111111111111
App:       auth
ExportDir: /foo/bar/ente
```

Note: In the extension preferences, **Ente CLI Export Location** refers to the `exportDir` value shown above.

## Defaults

| Preference               | Value                 | Notes                                                                                                                                                                   |
| ------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ente CLI Path            | `/usr/local/bin/ente` | Homebrew (macOS): set this to `/opt/homebrew/bin/ente`. Pointing at the containing folder (e.g. `/opt/homebrew/bin`) also works — the binary is resolved automatically. |
| Ente CLI Export Location | `~/Documents/ente`    |                                                                                                                                                                         |

## Disclaimer

This project is not affiliated, associated, authorized, endorsed by, or in any way officially connected with Ente. The official Ente website can be found at https://ente.io. "Ente" as well as related names, marks, emblems and images are registered trademarks of their respective owners.
