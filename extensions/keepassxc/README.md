<div align="center">
  <img width="125" src="https://raw.githubusercontent.com/raycast/extensions/main/extensions/keepassxc/assets/keepassxc.png">

<h1>KeePassXC</h1>

Search your KeePass databases, copy or paste passwords, usernames, URLs and TOTP codes, and create entries.

Fuzzy search entries &nbsp;⸱&nbsp; Copy & paste any field &nbsp;⸱&nbsp; Generate TOTP codes &nbsp;⸱&nbsp; Create entries &nbsp;⸱&nbsp; Mark entries as favorites

</div>

## Requirements

To use this extension, you will need:

- [KeePassXC](https://keepassxc.org)

## Databases

Add your KeePass databases with the `Manage Databases` command (or from `Search` the first time), where their name and key file can be edited too. Passwords are only asked in Search. Search shows the entries of every unlocked database, and the dropdown next to the search bar filters them by database.

Locked databases are unlocked from a single form: fill in the passwords of the ones you need, and leave the others empty. Key files are remembered, and databases without a password are always unlocked.

## Search

### Text

Type anything in the search bar to search entry titles, usernames and group names (URLs too):

- **Abbreviations:** `gh` finds GitHub, `cld` finds Claude
- **Typos:** `guthub` finds GitHub
- **Several words:** each word must match the entry, in any field and in any order (e.g. `cld admin` finds the Claude entry with the username admin)

### Group

Pick a group from the dropdown next to the search bar to only show its entries.

### Field Filters

To filter on a specific field, use the [KeePassXC search syntax](https://keepassxc.org/docs/KeePassXC_UserGuide#_searching) anywhere in the search bar. A filter is a field followed by a value:

| Field    | Short | Searches   |
| -------- | ----- | ---------- |
| `user:`  | `u:`  | Username   |
| `title:` | `t:`  | Title      |
| `url:`   |       | URL        |
| `group:` | `g:`  | Group path |

Unlike text search, filters are strict: by default, the field must contain the value (case-insensitive). Change this with:

- **Modifiers** before the field: `-` or `!` to exclude, `+` for an exact match, `*` for a regular expression
- **Wildcards** in the value: `*` for anything, `?` for one character, `|` for OR
- **Quotes** for values with spaces

Filters and text can be combined: an entry must match all of them.

| Query                  | Description                                                |
| ---------------------- | ---------------------------------------------------------- |
| `github u:alice`       | Entries matching "github" whose username contains alice    |
| `user:john\|smith`     | Entries whose username contains john OR smith              |
| `u:adm?n`              | Entries whose username contains adm, any character, then n |
| `+u:johnsmith -t:test` | Username exactly johnsmith, title not containing test      |
| `g:"Shared Drive"`     | Entries in a group whose path contains Shared Drive        |
| `-url:google.com`      | Entries whose URL doesn't contain google.com               |

## Entries

Create an entry with `Create Entry` (`⌘N`) in Search. The form:

- **Group:** The group the entry is created in. By default, the group selected in the dropdown next to Search's search bar (or the root group if none is). **New Group** creates a group in the selected one (`/` for nested groups, e.g. `Servers/Linux`).
- **Password:** The entry gets a password from KeePassXC's generator. Generate another with `⌘G`, or after changing the length or the characters (the options are kept for the next entries). Show it with `⌘I`.
- `Create Entry and Copy Password` (`⇧⌘↵`) copies the password too, e.g. to paste it in a sign-up form.

As the KeePassXC CLI finds entries by their title, a title can't contain `/`, and must be unique in its group. The CLI can't set TOTP or icons: add them in KeePassXC.

## Available Options

Configure the following preferences in the extension settings:

- `Database Locking after Inactivity`: Automatically locks the databases after a period of inactivity, or each time Search opens with `Immediately` (`Never` by default)
- `Database Unlocking → Quick Unlock` (macOS only for now): Reopens with Touch ID the databases locked after inactivity, if their passwords were typed before, with the `Quick Unlock` action (`⌘⇧⏎`) of the unlock form. Your passwords stay saved until then, even if you cancel. Requires Touch ID and a locking delay other than `Never` (enabled by default).
- `User Interface → Favicon`: Shows website favicons for entries (enabled by default)

## Security

### Implementation

This extension leverages the KeePassXC command-line interface (CLI). All applicable CLI security considerations apply. For comprehensive details, refer to the [KeePassXC CLI documentation](https://keepassxc.org/docs/KeePassXC_UserGuide#_command_line_tool).

### Credential Storage

Your credentials required to access your KeePass databases, which include a password and an optional key file, are securely stored in [Raycast's local encrypted database](https://developers.raycast.com/information/security#data-storage). This storage prevents other extensions from accessing the storage of that extension.

With Quick Unlock, the passwords stay cached when the databases lock after inactivity: Touch ID is required before Search shows the entries again. It controls the access through the extension, and adds no encryption to the storage.
