# Unlock PDF

Save PDF passwords you use regularly, then unlock one or more PDFs in a single run from Raycast on macOS and Windows.

## Install from source

Install Raycast, Node.js 22.22.2 or later, and qpdf. Then clone this repository and start the extension in Raycast development mode.

```sh
git clone https://github.com/dxk-sh/unlock-pdf-raycast.git
cd unlock-pdf-raycast
npm ci
npm run dev
```

## Commands

| Command           | What it does                                                                     |
| ----------------- | -------------------------------------------------------------------------------- |
| **Unlock PDF**    | Tries your saved passwords and saves unlocked PDFs with your preferred suffix.   |
| **PDF Passwords** | Searches saved passwords by name and lets you reveal, add, edit, or remove them. |

Passwords are hidden by default in the list. Removing a password requires confirmation.

## Setup

1. Install [qpdf](https://qpdf.readthedocs.io/en/stable/installation.html):
   - **macOS:** if you use [Homebrew](https://brew.sh/), run `brew install qpdf` in Terminal.
   - **Windows:** run `winget install --id QPDF.QPDF --exact` in PowerShell or Windows Terminal. WinGet is available through Microsoft's [App Installer](https://learn.microsoft.com/en-us/windows/package-manager/winget/).
2. Run **Unlock PDF**. If a PDF requires a password and your library is empty, choose **Add Password** from the prompt, then run **Unlock PDF** again after saving it.
3. To manage your library, open **PDF Passwords** and use the Actions menu (`⌘K` on macOS, `Ctrl+K` on Windows). Choose **Add Password** to save an entry, or select an existing one to reveal, edit, or remove it. When adding or editing, choose an **Icon or Emoji** from the searchable dropdown, or select **Custom Emoji…** and use your system emoji picker (Control + Command + Space on macOS, Windows + period on Windows).

If qpdf cannot be found, the command shows the appropriate install command with an action to copy it, plus an action to open preferences.

### Automatic qpdf detection

- **macOS:** checks `/opt/homebrew/bin/qpdf` (Apple Silicon Homebrew), `/usr/local/bin/qpdf` (Intel Homebrew), `/opt/local/bin/qpdf` (MacPorts), and `PATH`.
- **Windows:** checks Program Files, versioned installer folders such as `C:\Program Files\qpdf 12.3.2\bin\qpdf.exe`, local Programs, WinGet links, Scoop, Chocolatey, and `PATH`. Environment variables are used to support alternate drives and user locations.

For a custom installation, open the extension preferences and set **QPDF Path** to the full executable path, including `qpdf` or `qpdf.exe`. Paths containing spaces and pasted surrounding quotes are supported. Leave it blank for automatic detection. An invalid custom path prompts you to fix the preference.

### Output filename suffix

Set **Output Filename Suffix** in the extension preferences to customize the text added before `.pdf`. It defaults to `-unlocked`, so `statement.pdf` becomes `statement-unlocked.pdf`. For example, `-open` produces `statement-open.pdf`.

Leave the suffix blank to keep the original filename and replace the encrypted PDF with the unlocked version. The original is replaced only after successful decryption; a failed password attempt leaves it intact.

### Upgrading from password preferences

Passwords are now managed in **PDF Passwords**. If you previously entered passwords in extension preferences, use **Add Password** in the Actions menu to save each one. Each password is stored separately, and literal `|||` characters and leading/trailing spaces are preserved.

## Usage

1. On **macOS**, select one or more PDFs in Finder, or use the file picker when nothing is selected. On **Windows**, choose PDFs in the file picker that opens when the command runs.
2. Run **Unlock PDF** from Raycast
3. The extension tries an empty password first (for permission-only encryption), then your saved passwords in the order they were added
4. Already-unlocked PDFs are skipped
5. Each successfully unlocked PDF is saved using **Output Filename Suffix** (`-unlocked` by default)

With a nonempty suffix, the extension creates unlocked copies and preserves the originals. On macOS, copies get private file permissions. If an unlocked output already exists, the command asks you to rename or remove it before retrying. With a blank suffix, the original is replaced after successful decryption. The result toast shows the saved password name for each unlocked PDF, or “No password needed” when the empty password worked. It also reports how many were unlocked, already unlocked, or failed.

Chosen icons and emojis are shown in **PDF Passwords**. Existing entries without a chosen icon use the default key icon.

## Privacy

Saved password names, values, and icons live in [Raycast LocalStorage](https://developers.raycast.com/api-reference/storage) on your machine, outside the repository. qpdf processes PDFs locally and receives passwords through standard input. Passwords containing line breaks or null characters cannot be saved because qpdf reads a single password line. The result toast can display the names of the saved passwords used.

## Development

- `npm run dev` — load the extension in Raycast.
- `npm run build` — build both commands.
- `npm run lint` — validate the manifest, icons, TypeScript source, and formatting (requires access to raycast.com).
- `npm test` — run storage, qpdf discovery, file selection, and decryption tests. Integration tests use a local qpdf installation, or `QPDF_TEST_PATH`, and skip if none is available.

## License

[MIT](LICENSE)
