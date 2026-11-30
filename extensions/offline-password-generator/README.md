# Offline Password Generator

![Offline Password Generator icon](assets/icon.png)

A secure, customizable, and privacy-focused password generator for Raycast. Generate random passwords, memorable passphrases, PINs, and password batches, manage reusable profiles, and analyze password strength entirely offline.

Passwords are created on your Mac with Node.js `crypto`, shown only in the command, and never written to storage or logs. The extension does not make network requests.

[![CI](https://github.com/nadrmandlawe/raycast-password-generato/actions/workflows/ci.yml/badge.svg)](https://github.com/nadrmandlawe/raycast-password-generato/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS-lightgrey.svg)](https://developers.raycast.com/)

## Features

- Cryptographically secure random passwords, with exact entropy and uniform sampling
- Memorable passphrases from the bundled EFF Short Wordlist 2.0
- Numeric PINs, including leading zeros
- Reusable password profiles, including built-in profiles
- Custom random policies: length bounds, character sets, symbols, exclusions, and minimum counts
- Bulk generation of 2 to 100 passwords, kept only in memory
- Offline strength analysis with the bundled zxcvbn dictionaries
- Concealed clipboard copy, native Raycast UI, and light and dark icons

## Screenshots

The Store gallery is six PNGs in `metadata/`: random password generation, memorable passphrase generation, PIN generation, password profile management, bulk password generation, and offline password strength analysis. Capture instructions are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Installation

Install Offline Password Generator from the Raycast Store. Open Raycast and run any of the seven commands.

For local development, install Node.js 22.22.2 or newer and the Raycast app, then:

```bash
npm install
npm run dev
```

`npm run dev` imports the extension into Raycast in development mode. Open Raycast and run any of the seven commands. Development commands appear at the top of root search.

## Commands

The extension exposes exactly these seven commands:

| Command                  | Purpose                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Generate Password        | Create a password, adjust its rules, and copy or paste it.                                   |
| Quick Random Password    | Copy a random password from the saved random rules without changing the selected type.       |
| Quick Memorable Password | Copy a memorable password from the saved memorable rules without changing the selected type. |
| Quick PIN                | Copy a PIN from the saved PIN rules without changing the selected type.                      |
| Check Password Strength  | Estimate how hard a password is to guess, entirely on this Mac.                              |
| Bulk Generate Passwords  | Generate a batch and copy the ones you need. The batch stays in memory.                      |
| Manage Password Profiles | Save, edit, rename, duplicate, and delete reusable rules.                                    |

Each command has its own light and dark icon. A quick command uses that type's defaults when nothing has been saved. If the saved generator document is corrupt or from an unsupported version, a quick command stops without copying.

There is no generic Quick Password command.

## Random password generation

Random mode uses the selected length and character policy. Length is exact, from 4 to 128 characters. Minimum Length and Maximum Length are bounds the selected length must satisfy. The default bounds are 4 and 128.

Each enabled character set starts with a minimum of one character. A disabled set stays at zero. Raising a minimum, or setting an enabled set to zero, uses the exact count of passwords that meet those minimums. Entropy is the base-2 logarithm of that count for the selected length. Generation samples that count uniformly. An impossible policy, or a policy that cannot be counted, fails instead of returning a biased password.

Custom symbols appear only while Symbols is on. Duplicates are removed. Excluded characters are applied case-sensitively to every enabled set. Ambiguous characters are optional: `0` `O` `o` `1` `l` `I` `|`.

### Default random settings

- Length 20
- Uppercase, lowercase, numbers, and symbols on
- Symbols `!@#$%^&*-_=+?`
- Ambiguous-character exclusion off
- No extra excluded characters
- Minimum length 4 and maximum length 128
- At least one character from each enabled set

## Memorable passphrase generation

Memorable mode joins words from the EFF Short Wordlist 2.0. The list is bundled locally and contains 1,296 words with unique three-character prefixes. The default is six words separated by periods.

You can use three to eight words, capitalize each word, keep the full word or its first four letters, and choose a period, underscore, space, comma, colon, slash, plus, asterisk, pipe, no separator, a random digit, or your own separator of up to 8 symbols. A hyphen is rejected because the list includes a hyphenated word.

Random digits add entropy. Capitalization and fixed separators, including a custom one, do not.

## PIN generation

PIN mode is a digit string, including leading zeros. The default is six digits, from four to twelve. A PIN is only suitable where the service limits guessing attempts. Its entropy is the base-2 logarithm of `10^length`.

Switching type keeps the other type's settings. Advanced Random Settings is listed only while Random is selected. Hiding it leaves the symbol list, exclusions, ambiguous-character choice, and minimums saved.

## Password profiles

Built-in profiles are Strong Random, Long Random, Alphanumeric, Memorable, Short Memorable, and PIN. They are not stored. Duplicate one to customize it. Built-in profiles cannot be renamed, edited, or deleted.

A profile stores one password type and its rules. It never stores a generated password. Applying a profile replaces only that type's rules and the selected type. The other types stay as they are. Saving a profile stores the type that is currently selected.

Profile names are unique after trimming and case-insensitive comparison, including against built-in names. Two commands cannot overwrite each other's profile list: a save that started from an older copy is rejected, and the list has to be opened again.

If saved profiles cannot be read, they stay on disk until you confirm a reset. A profile document from an unsupported version stays on disk and cannot be changed.

## Advanced password policies

Advanced Random Settings can set:

- A minimum and maximum for the selected length
- A minimum count for uppercase, lowercase, digits, and symbols

The selected length still has to fall inside those bounds. Minimums apply only to enabled sets. The preview entropy matches the count used by the sampler for that length.

## Bulk password generation

Bulk Generate Passwords reads the current generator settings, or applies a selected profile in memory. It does not write generator settings. You can generate 2 to 100 passwords. Changing the source, the batch size, or closing the command cancels the batch that was in progress. A failed batch is not shown as complete. Identical passwords are kept when the available choices are few.

Copy stays in the command and uses the concealed clipboard option. Regenerating one password or the whole batch uses the same prepared rules for that configuration.

## Offline strength analysis

Check Password Strength runs locally with the zxcvbn dictionaries bundled from `@zxcvbn-ts/language-common` and `@zxcvbn-ts/language-en`. It does not contact a breach service or any other network.

The password is hidden until you choose Show Password. Paste Password is the only clipboard read, and it does not run when the command opens. Leave the command, or choose Clear Password, and the entered password is discarded. A paste or check that finishes after that does not put the password back.

Passwords longer than 256 characters are rejected with “Enter at most 256 characters.” The result shows a score, composition counts, pattern categories, and recommendations. Guessing resistance is labeled as an estimate that assumes a slow offline hash at 10,000 guesses per second. It is not the exact entropy shown for a generated password. Character variety alone does not determine strength.

## Keyboard shortcuts

These shortcuts are available in Generate Password:

| Shortcut    | Action                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `↵`         | Perform the selected row's action. On Password, it copies. On a setting, it changes that setting and leaves the window open. |
| `⌘↵`        | Copy the password from any row.                                                                                              |
| `⌘⇧↵`       | Paste the password.                                                                                                          |
| `⌘⇧C`       | Copy the password, generate a new one, and leave the window open.                                                            |
| `⌘R`        | Generate a new password.                                                                                                     |
| `⌥↓` / `⌥↑` | Change the length, word count, or PIN length.                                                                                |
| `⌘⇧H`       | Show or hide the preview.                                                                                                    |
| `⌘⇧.`       | Open Advanced Random Settings while Random is selected.                                                                      |
| `⌘⇧R`       | Reset every mode to the defaults.                                                                                            |

Arrow keys move between rows and never copy. `⌘←` and `⌘→` stay available for the text cursor in Advanced Random Settings. Decrease and increase are hidden at the smallest and largest allowed values.

Check Password Strength uses `⌘⇧H` to show or hide the password, `⌘⇧V` to paste, and `⌘⌫` to clear it.

## Security and privacy

Generator settings are stored locally under `password-generator:config`. Profiles are stored separately under `password-generator:profiles`. Neither document contains a generated password.

Copy uses Raycast's `concealed` option so Raycast does not record the copy in Raycast Clipboard History. That does not encrypt the clipboard, and it does not stop the frontmost application, another clipboard manager, or any other process with pasteboard access from reading the password. Paste has no concealed option.

Clipboard expiration is not implemented. Raycast's clipboard API cannot identify the copied item or keep a command running after it closes, so a timer cannot safely clear only the original password. The extension does not call `Clipboard.clear`, does not add a menu-bar command, and does not start a background process.

See [SECURITY.md](SECURITY.md) for reporting and for the full set of limitations. This project has not had an independent security audit.

### Storage

Generator settings are `{ "version": 3, "config": { ... } }`. The application version is 1.0.0. Those numbers are independent. The older key `password-generator:config:v1` is read once and then removed after a successful migration.

Profiles are `{ "version": 1, "profiles": [ ... ] }`. The profile document version is separate from the generator document version and from the extension version.

- Missing generator storage uses the defaults.
- A valid generator version 1 document keeps its random settings. Memorable and PIN settings start at their defaults, and the document is rewritten as version 3.
- A valid generator version 2 document keeps its three password types, adds the default random minimums, and is rewritten as version 3.
- A corrupt generator document is replaced with the defaults when you open Generate Password. A quick command does not copy anything. Bulk generation uses the defaults in memory and does not repair the saved document.
- A generator document whose version is not 1, 2, or 3 is left on disk. Generate Password shows the defaults without overwriting it. A quick command does not copy anything.
- Missing profile storage starts empty. Built-in profiles remain available.
- A corrupt profile document is left on disk until you confirm a reset in Manage Password Profiles.
- A profile document whose version is not 1 is left on disk and cannot be changed.

## Known limitations

- macOS is the supported platform.
- Clipboard expiration, a password vault, password history, cloud sync, and online breach checking are not included.
- A concealed copy can still be read by anything else with pasteboard access.
- Strength estimates are not exact entropy and do not prove that a password is uncompromised.
- Short PINs and short passphrases remain easy to guess.

## Local development

```bash
npm install
npm run dev
```

Node.js 22.22.2 or newer is required. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Testing

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

The unit tests compile to CommonJS before `node --test`, because the extension uses extensionless TypeScript imports.

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening one. Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md), instead of using a public issue.

## Third-party attribution

Memorable passphrases use the EFF Short Wordlist 2.0, © Electronic Frontier Foundation, licensed under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). Source: <https://www.eff.org/files/2016/09/08/eff_short_wordlist_2_0.txt>.

Strength analysis uses `@zxcvbn-ts/core`, `@zxcvbn-ts/language-common`, and `@zxcvbn-ts/language-en`, including their bundled dictionaries. Icons in `assets/` are original.

Full notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE) © 2026 Nader Mandalawi
