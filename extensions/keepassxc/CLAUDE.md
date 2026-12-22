# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a Raycast extension that integrates with KeePassXC password manager. It allows users to search and access their KeePass database entries (passwords, usernames, TOTP codes, URLs) directly from Raycast.

## Commands

```bash
npm run dev      # Start development server (ray develop)
npm run build    # Build for production (ray build -e dist)
npm run lint     # Run ESLint
npm run fix-lint # Auto-fix linting issues
npm test         # Run unit tests (Vitest, needs keepassxc-cli in PATH)
npm run test:coverage # Run them with the coverage of the logic (src/**/*.ts)
```

## Architecture

### Entry Points
- `src/search.tsx` - Search command. Manages the lock state of each database (unlocked if its password is cached or it has none) and renders the unlock form or the search interface.
- `src/manage-databases.tsx` - Manage Databases command. Lists the databases, to add, edit or remove them.

### Components
- `src/components/add-database-form.tsx` - Form adding or editing a database (detects whether it has a password, without asking it), with the add action and the "No Database" empty view
- `src/components/unlock-database.tsx` - Form with a password field per locked database
- `src/components/search-database.tsx` - Searchable list of the entries of every unlocked database, and an action to unlock the locked ones
- `src/components/entry.tsx` - List item of an entry with its actions (paste/copy password, username, TOTP, URL; open URL; pin)
- `src/components/create-entry-form.tsx` - Form creating an entry (fields; group, or a new one; password generator)
- `src/components/group-filter-dropdown.tsx` - Dropdown filtering the entries by database and group

Components are named exports; only the commands (entry points) use `export default`, as Raycast requires.

Imports are ordered: Node built-ins, `react`, the other packages (alphabetically), a blank line, then the local modules (alphabetically by path).

### Core Logic
Logic modules are grouped by domain, with a `utils/` folder for the generic helpers. They are modules of exported functions (no classes), written as arrow `const`s (components are `function` declarations). No barrel (`index.ts`) files: modules are imported by their path.

Logic is kept out of the components so it can be unit tested (Raycast has no component renderer); components only wire it.

#### `src/keepassxc/` - KeePassXC: its CLI and its formats
- `src/keepassxc/cli.ts` - Runs `keepassxc-cli` (in English, the database and its password being passed to each call, secrets through its input): checks credentials, detects whether a database has a password, exports it as XML, creates entries (`createEntry`: `mkdir` of the missing groups, then `add`). The CLI is looked up once, and again after it can't be run (e.g. KeePassXC moved). The CLI finds entries by their absolute path (`/group/title`), not their UUID. Locates the KeePassXC installation (macOS via `getApplications()`, Windows hardcoded path)

- `src/keepassxc/cli-errors.ts` - Shortens the CLI's errors (`getKeepassxcCliErrorMessage`), and shows them (`showToastKeepassxcCliErrors`: a known error shows its short message, an unknown one goes through `showFailureToast`, with its Copy Logs or Report Error action)

- `src/keepassxc/password-generator.ts` - Generates passwords with `keepassxc-cli generate` (`generatePassword`, with its options and their defaults)

- `src/keepassxc/xml-entries-parser.ts` - Defines the `Entry` and `Group` types, and parses the XML export into entries with their placeholders resolved, leaving out the groups excluded from search and the recycle bin, and into groups (every group but the recycle bin, with the titles of its entries)

- `src/keepassxc/placeholder-processor.ts` - Resolves KeePassXC placeholders (`{TITLE}`, `{USERNAME}`, `{PASSWORD}`, `{URL}`, `{NOTES}`, `{REF:…}`) when parsing, and fills `{TOTP}` when a value is copied or pasted

- `src/keepassxc/totp.ts` - Generates TOTP codes using the `otpauth` library

#### `src/storage/` - LocalStorage
- `src/storage/local-storage.ts` - Reads JSON from LocalStorage with a fallback (`readJson`), and shows its failures (`showStorageError`, through `showFailureToast`): every LocalStorage write that isn't awaited is caught with it

- `src/storage/database-cache.ts` - Defines the `Database` type (`{ name, path, keyFile, hasPassword }`), caches the passwords and the parsed entries of the databases in Raycast LocalStorage, and loads a database (`loadDatabase`: its cached entries and pins, then refreshed with the CLI, the pins read again so those changed meanwhile are kept)

- `src/storage/pin-loader.ts` - Loads and saves the pinned entry IDs (UUIDs) of a database, removes those of deleted entries, and migrates those of the previous versions (`folder|title|username`)

#### `src/lock/` - Locking
- `src/lock/inactivity-timer.ts` - Manages auto-lock: stores the last activity timestamp in LocalStorage, and removes the cached passwords after inactivity (`lockIfInactive`), or keeps them locked behind Quick Unlock (asked by the user from the unlock form, as a prompt shown when Search opens can close Raycast)

- `src/lock/quick-unlock.ts` - Quick Unlock: asks Touch ID through the Swift helper (macOS only: `undefined` elsewhere)

#### `src/entries/` - Entries
- `src/entries/entry-listing.ts` - Group list, group label (`getGroupLabel`: its name if too long) and expiry check (`isExpired`: Search shows a heartbeat on the expired entries, and grays out their status icons), for the list of Search

- `src/entries/entry-creation.ts` - The CLI path, missing groups and title check of an entry to create

- `src/entries/search-query.ts` - Parses the KeePassXC search syntax (`user:`, `title:`, `url:`, `group:`, with modifiers and wildcards), searches the entries (fzf then Fuse), and filters them as Search lists them (`filterEntries`)

#### `src/utils/` - Generic helpers
- `src/utils/form.ts` - `useFormWithToast`: `useForm` with `refuse`, refusing a submit with the errors under their fields, the first one focused as it may be out of view (`showValidationErrors`), and a failure toast titled with the action that couldn't be done, the reason as message. Every check runs in `onSubmit` through `refuse`; an instant check calls the same function on `onBlur` (a text field) or `onChange` (a file picker, as opening it blurs it, or a dropdown); a check depending on other fields (e.g. the title, unique in its group) also runs when they change

- `src/utils/text.ts` - Text truncation

- `src/utils/url-checker.ts` - Checks whether a string is a valid URL (for favicons)

### Entry Data Format
Database entries are `Entry` objects (`src/keepassxc/xml-entries-parser.ts`): `{ uuid, group, title, username, password, url, notes, totpUrl, expiryTime }` (`expiryTime`: the ISO date it expires on, empty if it never expires).
Search adds `databasePath` when merging the databases (not cached). Caches in the format of the previous versions (string arrays) are ignored.

### LocalStorage Keys
- `databases` - the added databases (`Database[]`)
- `passwords` - the cached passwords, by database path (removed when the inactivity timer runs out, unless Quick Unlock is enabled: then kept, and the databases stay locked until it succeeds or a password is typed)
- `entries_<path>` - the cached entries of a database
- `pinnedEntries_<path>` - the pinned entry IDs of a database
- `lastActivity` - the timestamp of the last activity, for the inactivity timer
- `passwordGenerator` - the options of the password generator

### Native Code
`swift/KeePassXC/` - Swift package, named so as the Touch ID prompt shows it ("KeePassXC is trying to…") ([extensions-swift-tools](https://github.com/raycast/extensions-swift-tools)) whose `@raycast` function `authenticate` asks Touch ID with macOS LocalAuthentication (cancelled after 3 seconds). Imported as `swift:../../swift/KeePassXC`; `ray build`/`ray develop` compile it, which requires Xcode.

### Platform Support
Supports both macOS and Windows. On Windows, assumes KeePassXC is installed at `C:\Program Files\KeePassXC\`. Quick Unlock is macOS only (Windows Hello isn't supported yet).

## Key Dependencies
- `@raycast/api` - Raycast extension API
- `@raycast/utils` - `useLocalStorage`, `useForm`, `usePromise`, `getFavicon` and `showFailureToast` (unexpected errors)
- `fzf` and `fuse.js` - Search (abbreviations with fzf, then typos with Fuse)
- `otpauth` - TOTP generation
- `eslint-plugin-react-hooks` (dev) - `rules-of-hooks` and `exhaustive-deps` as errors: an effect lists every value it reads, the ones it mustn't re-run for being read through `useEffectEvent` or a ref
- `vitest` (dev) - Unit tests next to the files they test (`*.test.ts`), run against the fake database in `test/fixtures/` (`npm test`). Shared test code: `test/support/factories.ts` (`createEntry`) `test/support/local-storage.ts` (in-memory `LocalStorage` fake) and `test/support/raycast-api.ts` (`@raycast/api` for the tests running the real CLI)

## Documentation
TSDoc: no types in `@param`/`@returns` (TypeScript holds them). Component props are documented on the fields of their `XxxProps` interface.
