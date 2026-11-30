# Offline Password Generator

![Offline Password Generator icon](media/icon.png)

A secure, customizable, and privacy-focused password generator for Raycast. Generate random passwords, memorable passphrases, PINs, password batches, and developer secrets, manage reusable profiles, and analyze password strength entirely offline.

Passwords are created on your Mac with Node.js `crypto`, shown only in the command, and never written to storage or logs. The extension does not make network requests.

## Features

- Cryptographically secure random passwords, with exact entropy and uniform sampling
- Memorable passphrases from the bundled EFF Short Wordlist 2.0
- Numeric PINs, including leading zeros
- Reusable password profiles, including built-in profiles
- Custom random policies: length bounds, character sets, symbols, exclusions, and minimum counts
- Bulk generation of 2 to 100 passwords, kept only in memory
- Offline strength analysis with the bundled zxcvbn dictionaries
- Tokens, UUID v4 and v7 identifiers, AES raw keys, and application secrets
- Concealed clipboard copy, native Raycast UI, and light and dark icons

## Installation

Install Offline Password Generator from the Raycast Store. Open Raycast and run any of the nine commands.

## Commands

The extension exposes exactly these nine commands:

| Command                    | Purpose                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| Offline Password Generator | Create a password, adjust its rules, and copy or paste it.                                   |
| Quick Random Password      | Copy a random password from the saved random rules without changing the selected type.       |
| Quick Memorable Password   | Copy a memorable password from the saved memorable rules without changing the selected type. |
| Quick PIN                  | Copy a PIN from the saved PIN rules without changing the selected type.                      |
| Check Password Strength    | Estimate how hard a password is to guess, entirely on this Mac.                              |
| Bulk Generate Passwords    | Generate a batch and copy the ones you need. The batch stays in memory.                      |
| Manage Password Profiles   | Save, edit, rename, duplicate, and delete reusable rules.                                    |
| Generate Developer Secret  | Create a token, UUID, AES key, or application secret on this Mac. The value stays in memory. |
| Generate from Profile      | Generate a password from a saved or built-in profile without changing the current settings.  |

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

You can use three to eight words. Capitalization is lowercase, an initial capital, or uppercase, and it adds no entropy. Minimum and maximum lengths filter the source dictionary before any shortening. Keeping the first four characters can still produce a four-character token, so those limits are not a promise about the generated token. The default list is the bundled EFF Short Wordlist 2.0. A missing list is rejected and is not replaced with English. You can keep the full word or its first four characters, and choose a period, underscore, space, comma, colon, slash, plus, asterisk, pipe, no separator, a random digit, or your own separator of up to 8 symbols. A separator that appears inside an eligible word, including a hyphen because the list contains `yo-yo`, is rejected.

Random digits add entropy. Capitalization and fixed separators, including a custom one, do not. Entropy uses the final transformed and deduplicated pool.

## PIN generation

PIN mode is a digit string, including leading zeros. The default is six digits from `0123456789`, with no excluded digits and with repeats allowed. Length is four to twelve. Excluded digits are removed even if they are also allowed. When repeats are allowed, entropy is `L × log2(N)`. When repeats are forbidden, entropy is `log2(P(N, L))`. A pool of one digit has zero entropy and is labeled Weak. A PIN is only suitable where the service limits guessing attempts. Sequence, year, and pattern bans are not applied.

## Pattern generation

Pattern mode follows a template measured in Unicode code points. `A` is an uppercase letter, `a` is lowercase, `9` is a digit, `*` is a symbol, and `#` is a letter or digit. A backslash keeps the next code point as a literal. Every other character is a fixed literal and adds no entropy. `AA-9999` is seven code points. A template may contain at most 256 code points, and the result may contain at most 128. The template must include at least one placeholder, and every placeholder must have a non-empty pool. Unpaired surrogates, controls, and invisible formatting characters are rejected. The password is not normalized after it is sampled. Entropy is the sum of `log2(pool size)` over the variable positions. Matching a template later does not prove that the password was generated randomly.

## Recovery codes

Recovery Codes is a mode inside Offline Password Generator. It is not a tenth command and it does not create a single password result. The default is ten codes, three groups of four characters, uppercase and digits, ambiguous characters removed, a hyphen separator, and unique codes. That default alphabet has 32 characters and each code has 60 bits of entropy. Count is 1–20, groups are 2–6, and each group is 3–8 characters, with at most 32 characters in the code body.

Unique codes are chosen by sampling ranks in the exact output space with `BigInt`, without converting that space to a JavaScript number. Regenerating one code keeps the others and does not reuse a retained code. The entropy of one code, the randomness of an ordered unique batch, and the guessing resistance of an account that accepts any one of the codes are different quantities. The batch total is not the security of that account. These are local candidate codes for an application you control. They are not registered with a provider. Recovery codes stay in memory.

Bulk Generate Passwords does not turn a recovery configuration into a password batch. Generate Alternatives is available for Random, Memorable, PIN, and Pattern only.

## Developer secrets

Generate Developer Secret is separate from password generation. It keeps its own settings and does not read or write password profiles or the generator document. Generated values stay in memory for the open command. Closing it discards them. Opening it again uses the saved settings and draws new bytes.

Each mode remembers its own settings. Switching from Token to UUID and back restores the token encoding, format, and size. Changing encoding, hexadecimal case, Base64 padding, output format, the variable name, or UUID punctuation re-encodes the current bytes. Changing a size, version, preset, or batch, or choosing Regenerate, draws new bytes.

Token sizes are 128, 192, 256, 384, and 512 bits, or a custom length from 16 to 128 bytes. Entropy is the number of random bytes times 8. Hex, Base64, and Base64URL change the text, not the entropy. A batch contains 1 to 20 values and is not saved.

UUID v4 has 122 random bits. UUID v7 has a 48-bit millisecond timestamp and 74 random bits. The timestamp is not entropy, and two UUID v7 values from the same millisecond are not ordered. A UUID is an identifier, not a password or a signing key. The command does not give it a password strength label.

AES-128, AES-192, and AES-256 produce raw key bytes. Creating a key does not encrypt anything. Application presets create random secrets for software you control. They are not API keys issued by another service. JWT HMAC presets refuse a key shorter than the hash output: 32 bytes for SHA-256, 48 for SHA-384, and 64 for SHA-512.

Copy can use plain text, JSON, YAML, an environment assignment, or a shell assignment. The shell text is copied. It is never executed. Formatting is not encryption. The detail pane shows the encoded length and the formatted length separately.

Enter on the secret copies it. Enter on a setting changes that setting. Arrow keys move between rows and do not copy. Copy uses the concealed clipboard option. The same clipboard limits described below apply to secrets.

Switching type keeps the other type's settings. Advanced Random Settings is listed only while Random is selected. Hiding it leaves the symbol list, exclusions, ambiguous-character choice, and minimums saved.

## Password profiles

Built-in profiles are Strong Random, Long Random, Alphanumeric, High Security, Memorable, Short Memorable, Long Passphrase, Wi-Fi Passphrase, Legacy Compatibility, PIN, Device PIN, Pattern Groups, Pattern Compatibility, PIN No Repeats, Long Words, and Short Words. They are not stored. Duplicate one to customize it. Built-in profiles cannot be renamed, edited, or deleted. High Security is 32 characters from every class, with at least two of each and ambiguous characters removed. Long Passphrase is eight capitalized words separated by spaced hyphens. A bare hyphen is not used because the word `yo-yo` contains one, and the generator rejects an ambiguous separator. Wi-Fi Passphrase is a 24-character WPA2/WPA3 Personal passphrase of letters and digits, within the 8–63 character range. It is not a 64-character hexadecimal PSK and is not a promise that every router will accept it. Legacy Compatibility is eight letters and digits for older systems. It is weaker than the other random profiles and is not recommended for general use. Device PIN is four digits. Pattern profiles can be saved, duplicated, favorited, and pinned. They cannot be the default for Quick Random Password, Quick Memorable Password, or Quick PIN. Recovery settings are not password profiles. The existing PIN profile remains six digits.

A profile stores one password type and its rules. It never stores a generated password. Applying a profile replaces only that type's rules and the selected type. The other types stay as they are. Saving a profile stores the type that is currently selected.

Profile names are unique after trimming and case-insensitive comparison, including against built-in names. Two commands cannot overwrite each other's profile list: a save that started from an older copy is rejected, and the list has to be opened again. That check is a best-effort re-read inside one command. It is not an atomic compare-and-swap across two Raycast commands. If both write, the later write wins.

You can save up to 50 profiles. A library that already has more than 50 stays readable. You can generate from it, edit it, export it, delete from it, and replace a profile when that does not add another one. Creating or importing an additional profile is refused. Nothing is deleted automatically to get under the limit.

Favorites, pins, and one default profile per mode are stored separately from the profile configuration. A built-in profile can be favorited, pinned, or chosen as a default without changing its rules. Quick Random Password, Quick Memorable Password, and Quick PIN use the default profile for that mode when it still exists and matches the mode. Otherwise they use the saved settings for that mode, as before. Neither path writes the generator document. Generate from Profile also generates without writing it. Open in Offline Password Generator is the explicit action that applies a profile to the generator.

If saved profiles cannot be read, they stay on disk until you confirm a reset. A profile document from an unsupported version stays on disk and cannot be changed. The same protection applies to profile preferences, visibility preferences, and batch presets. Resetting one document does not reset the others.

### Profile import and export

Export copies configuration JSON to the clipboard. It does not include generated passwords. Favorites, pins, defaults, and visibility are included only when you choose the metadata export. The document looks like this:

```json
{
  "version": 2,
  "kind": "offline-password-generator-profiles",
  "profiles": []
}
```

Import reads the clipboard only after you choose Import from Clipboard, or reads a file only after you choose it. The file size is checked before the file is read. A document larger than 64 KiB, with more than 50 profiles, with an unsupported version, or with an unknown or secret-bearing field is rejected before anything is saved. Skip is the default action. Copy, rename, and replace are explicit. Replace asks for confirmation and cannot overwrite a built-in profile. If a copied or renamed profile receives a new identifier, imported favorites, pins, and defaults follow that new identifier. A skipped profile does not receive them. A default that does not match the final profile and mode is cleared. Profile storage and metadata storage are separate writes. If the profiles are saved and the metadata write fails, the command says so. It does not try to roll back the profiles, because that could overwrite a newer change. Those two writes are not one transaction.

## Advanced password policies

Advanced Random Settings can set:

- A minimum and maximum for the selected length
- A minimum count for uppercase, lowercase, digits, and symbols

The selected length still has to fall inside those bounds. Minimums apply only to enabled sets. The preview entropy matches the count used by the sampler for that length.

## Bulk password generation

Bulk Generate Passwords reads the current generator settings, or applies a selected profile in memory. Generate Alternatives opens it with a validated copy of the current generator rules and does not change those saved rules or a saved batch preset. It does not write generator settings. You can generate 2 to 100 passwords. Changing the source, the batch size, or closing the command cancels the batch that was in progress. A failed batch is not shown as complete. Identical passwords are kept when the available choices are few.

The list selects one row at a time. Selected passwords are marked in the row. Select, select all, and clear selection change that mark. Regenerating the selection keeps the other rows and their identifiers. Replacing the batch drops selections that no longer exist.

Copy stays in the command and uses the concealed clipboard option. Output can be one password per line, comma-separated, space-separated, or a custom delimiter. If a password contains the delimiter, the command warns that the text can be read in more than one way. JSON is an array of the exact passwords. Raw CSV quotes fields that need it and keeps the exact password. Spreadsheet-safe CSV is a transformed copy: a leading single quote is added when a value starts with `=`, `+`, `-`, `@`, tab, or carriage return, or when it contains a control character. Those cells are not the generated passwords, and the format does not claim to be safe in every spreadsheet. Numbering is presentation metadata. It is not part of the password, and JSON does not include it.

A saved batch preset stores the source, count, format, delimiter, numbering, and visibility choice. It does not store generated passwords. A preset that points at a missing profile is not generated. Batches that mix several profiles are not included in this release.

## Offline strength analysis

Check Password Strength runs locally with the zxcvbn dictionaries bundled from `@zxcvbn-ts/language-common` and `@zxcvbn-ts/language-en`. It does not contact a breach service or any other network.

The password is hidden until you choose Show Password. Paste Password is the only clipboard read, and it does not run when the command opens. Leave the command, or choose Clear Password, and the entered password is discarded. A paste or check that finishes after that does not put the password back.

Passwords longer than 256 characters are rejected with “Enter at most 256 characters.” The result shows a score, composition counts, pattern categories, and recommendations. Guessing resistance is labeled as an estimate that assumes a slow offline hash at 10,000 guesses per second. It is not the exact entropy shown for a generated password. Character variety alone does not determine strength.

You can also check the password against no policy, a built-in profile, a saved profile, or the current generator settings. Each requirement is passed, failed, cannot evaluate, or not applicable. Any failure makes the result noncompliant. A result with no failures and an unevaluable requirement is indeterminate, not compliant. Strength and policy compliance are independent. The checker does not assign generation entropy to a password you typed. For a memorable profile it does not claim that the words belong to the word list, and it does not claim a word count when the separator does not make the split clear. PIN checks use the text, so leading zeros count. The report does not repeat the password.

## Keyboard shortcuts

These shortcuts are available in Offline Password Generator:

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

Generate from Profile uses `⌘⇧↵` to paste, `⌘R` to generate again, and `⌘⇧H` to show or hide the current preview. Show and hide change only the open command. Save Visibility Default is the action that stores the choice. Hiding a value changes the preview, not the password that is copied. A masked value is not encryption, and it does not stop another local application from reading the window or the pasteboard.

## Security and privacy

Generator settings are stored locally under `password-generator:config`. Profiles are stored separately under `password-generator:profiles`. Favorites, pins, and default profiles are stored under `password-generator:profile-meta`. Visibility preferences are stored under `password-generator:visibility`. Batch presets are stored under `password-generator:batch`. Developer settings are stored under `password-generator:developer`. None of these documents contains a generated password, token, UUID, or key.

Copy uses Raycast's `concealed` option so Raycast does not record the copy in Raycast Clipboard History. That does not encrypt the clipboard, and it does not stop the frontmost application, another clipboard manager, or any other process with pasteboard access from reading the password. Paste has no concealed option.

Clipboard expiration is not implemented. Raycast's clipboard API cannot identify the copied item or keep a command running after it closes, so a timer cannot safely clear only the original password. The extension does not call `Clipboard.clear`, does not add a menu-bar command, and does not start a background process.

Report a vulnerability privately through GitHub vulnerability reporting on the source repository. This project has not had an independent security audit.

### Storage

Generator settings are `{ "version": 4, "config": { ... } }`. The extension release and the storage document versions are independent. The older key `password-generator:config:v1` is read once and then removed after a successful migration.

Profiles are `{ "version": 2, "profiles": [ ... ] }`. The profile document version is separate from the generator document version and from the extension version. Profile export is transfer version 2. Import accepts transfer version 1 and version 2. An unsupported transfer version is rejected and does not change storage.

Developer settings are `{ "version": 1, "settings": { ... } }`. Token, UUID, AES, and application settings are stored separately inside that document. A missing document uses the defaults. A corrupt document stays on disk until you confirm a reset. A document whose version is not 1 stays on disk and is not overwritten.

- Missing generator storage uses the defaults.
- A valid generator version 1 document keeps its random settings. Memorable and PIN settings start at their defaults, and the document is rewritten as version 4.
- A valid generator version 2 document keeps its three password types, adds the default random minimums, and is rewritten as version 4.
- A valid generator version 3 document keeps its settings. Memorable capitalization, word-length filters, the English word list, and the PIN digit pool are filled from the previous behavior, and the document is rewritten as version 4.
- A corrupt generator document stays on disk. Offline Password Generator shows the defaults in memory and does not save over the document until you confirm Reset to Defaults. A failed migration is not a reason to replace it. A quick command does not copy anything.
- A generator document whose version is not 1, 2, 3, or 4 is left on disk, including when you choose Reset to Defaults. Offline Password Generator shows the defaults without overwriting it. A quick command does not copy anything.
- Missing profile storage starts empty. Built-in profiles remain available.
- A valid profile version 1 document keeps identifiers, names, and settings. Older memorable and PIN payloads are upgraded, and the document is rewritten as version 2. A library above the 50-profile creation limit is not truncated.
- A corrupt profile document is left on disk until you confirm a reset in Manage Password Profiles.
- A profile document whose version is not 1 or 2 is left on disk and cannot be changed.
- Missing profile preferences start with no favorites, pins, or defaults. A corrupt preferences document stays on disk until you confirm a reset. An unsupported version stays on disk and is not overwritten. Existing default assignments are kept.
- Visibility defaults keep random, memorable, PIN, pattern, and bulk previews shown, and keep recovery codes, developer secrets, and typed passwords hidden. Show and hide do not change those defaults. A visibility version 1 document keeps its choices and adds those pattern and recovery defaults.
- Missing batch presets start empty. Generated batches, passwords, recovery codes, and developer secrets are not written there.
- Storage writes are serialized inside one command. Two Raycast processes can still race. There is no cross-process lock.

## Known limitations

- Pronounceable passwords, Hebrew and Arabic dictionaries, random capitalization, mixed-profile batches, and hashing, encoding, checksum, JWT, and password-comparison utilities are not included.
- German and French word lists are not bundled. Only the EFF Short Wordlist 2.0 is installed.
- Clipboard expiration, a password vault, password history, cloud sync, and online breach checking are not included.
- A concealed copy can still be read by anything else with pasteboard access.
- Strength estimates are not exact entropy and do not prove that a password is uncompromised.
- Short PINs and short passphrases remain easy to guess.
- A developer secret stays in memory until the command closes. JavaScript cannot guarantee that the memory is erased. Reopening the command draws a new secret.
- A profile preference save compares the document it last read. Two commands can still overwrite each other. The comparison is not an atomic cross-process transaction.
- Mixed-profile batches are not available. One batch uses one configuration.

## Third-party attribution

Memorable passphrases use the EFF Short Wordlist 2.0, © Electronic Frontier Foundation, licensed under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). Source: <https://www.eff.org/files/2016/09/08/eff_short_wordlist_2_0.txt>.

Strength analysis uses `@zxcvbn-ts/core`, `@zxcvbn-ts/language-common`, and `@zxcvbn-ts/language-en`, including their bundled dictionaries. Icons in `assets/` are original.

Full notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT © 2026 Nader Mandalawi
