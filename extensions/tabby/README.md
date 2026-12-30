# Tabby

Open a [Tabby](https://tabby.sh/) terminal profile from Raycast on macOS or Windows.

## Usage

Install Tabby, create a named profile in its settings, then run **Open Tabby Profile** in Raycast. Search by profile or group name and press Enter to launch the selected profile. Tabby receives the profile name, so use distinct names across groups.

Use the action panel to:

- **Add to Favorites** or **Remove from Favorites**. Favorites appear first.
- **Refresh Profiles** (⌘R on macOS, Ctrl+R on Windows) after changing Tabby settings.
- **Open Tabby Configuration** in the default application for YAML files.

**Recently Opened** shows the last five distinct profiles launched from this command, excluding those already shown in Favorites. Each profile appears only once. Raycast stores hashed identifiers locally for favorites and recent launches. The extension reads the configuration without modifying it.

## Configuration

Leave both preferences empty for automatic detection. For a custom installation, enter absolute paths in Raycast's extension preferences.

| Preference | macOS default | Windows defaults, in search order |
| --- | --- | --- |
| Tabby Executable Path | `/Applications/Tabby.app/Contents/MacOS/Tabby` | `%LOCALAPPDATA%\Programs\Tabby\Tabby.exe`, `%ProgramFiles%\Tabby\Tabby.exe` |
| Tabby Config Path | `~/Library/Application Support/tabby/config.yaml` | `%APPDATA%\tabby\config.yaml`, `%LOCALAPPDATA%\tabby\config.yaml` |

If the file cannot be read, check the path and file permissions. For YAML errors, check the reported line and column, then refresh. Entries without a valid name are skipped.
