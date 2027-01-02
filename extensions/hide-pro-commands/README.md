# Hide Pro Commands

Without a Raycast Pro subscription, commands that need it still show up in search. This extension turns them off all at once or one by one, and can restore them later.

## How to Use

1. Run **Export Settings & Data** in Raycast and set a passphrase.
2. Open **Manage Pro Commands**, choose the new export and enter the passphrase.
3. Choose what to do: turn off all Pro commands, choose one by one, or restore what was turned off here.
4. Raycast opens its own import screen. Confirm the import to apply the change.

Make a new export each time. Importing also writes Raycast's general settings from the export, so an old file would undo newer changes. The extension warns you if the file is old.

## How It Works

Raycast has no API for turning commands on or off, so this extension reads your export and creates a small settings file with only the commands to change plus the general settings Raycast requires. Nothing changes until you confirm in Raycast.

- Everything happens on your Mac. Nothing is sent anywhere.
- The passphrase is never saved.
- The settings file is not encrypted. It stays in the extension's support folder, readable only by your user account, and is replaced on the next change.

## Good to Know

- The list of built-in Pro commands was made for Raycast 2.18. Commands added in later versions need an update to this extension.
- The "Ask …" commands of installed extensions are found automatically. After you install a new extension with AI tools, run **Turn off all Pro commands** again.
- **Compare Two Raycast Exports** lists every setting that differs between two exports.
- This extension does not unlock any Pro features and is not made by Raycast.
