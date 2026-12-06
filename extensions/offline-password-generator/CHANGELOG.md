# Offline Password Generator Changelog

## [v1.3.0] - {PR_MERGE_DATE}

### Added

- Pattern passwords in Offline Password Generator, using a code-point template and the same parser for profiles, bulk generation, alternatives, and policy checks
- Recovery codes in the same command, sampled as unique ranks over an exact `BigInt` output space and kept in memory
- PIN digit pools, excluded digits, and an optional no-repeat draw
- Memorable source-word length filters, lowercase, first-letter, and uppercase capitalization, and an English word-list registry
- Pattern Groups, Pattern Compatibility, PIN No Repeats, Long Words, and Short Words profiles
- Generator document version 4, profile document version 2, profile transfer version 2, and visibility preferences for pattern and recovery codes

### Notes

- A corrupt or unsupported generator document is not replaced automatically. Reset to Defaults replaces a corrupt document only after confirmation and does not replace an unsupported one.
- Recovery codes are local candidates. The entropy of one code is not the security of an account that accepts any code in a batch.
- Bulk Generate Passwords does not generate a recovery configuration as another password type.
- Additional dictionaries, pronounceable passwords, and the deferred utility commands are not part of this release.
- The extension still has nine root-search commands.

## [v1.2.0] - {PR_MERGE_DATE}

### Added

- Generate from Profile, with pinned, favorite, built-in, and saved profiles in separate sections
- Favorites, pins, and one default profile for Random, Memorable, and PIN
- Quick commands that use a default profile in memory and otherwise keep their previous behavior
- Profile import and export for configuration, with an optional metadata section
- High Security, Long Passphrase, Wi-Fi Passphrase, Legacy Compatibility, and Device PIN profiles
- Bulk selection, regeneration, plain-text delimiters, JSON, raw CSV, spreadsheet-safe CSV, numbering, and saved batch presets
- Policy compliance beside the strength estimate, with compliant, noncompliant, and indeterminate results
- Separate visibility defaults, changed only by Save Visibility Default
- Generate Alternatives, which opens Bulk Generate Passwords with the current rules and does not save them

### Notes

- A library that already has more than 50 profiles is kept. New profiles are refused once the library is at the limit.
- Import skip is the default. A failed metadata write does not roll back a profile import. The two documents are not one transaction.
- Spreadsheet-safe CSV can change cell text so a spreadsheet is less likely to treat it as a formula. Those cells are not the original passwords.
- Long Passphrase uses spaced hyphens because a bare hyphen occurs inside a bundled word.
- Mixed-profile batches are not included.
- Show and hide affect the open command only. Masking is not encryption.

## [Initial Release] - {PR_MERGE_DATE}

### Added

- Offline Password Generator with Random, Memorable, and PIN types, a live preview, exact entropy, and a strength label
- Quick Random Password, Quick Memorable Password, and Quick PIN, without changing the selected type
- Memorable passphrases from the bundled EFF Short Wordlist 2.0
- Random policies for length, character sets, custom symbols, excluded characters, ambiguous characters, and minimum counts
- Uniform sampling for those policies, including exact entropy when minimum counts differ from the default
- Password profiles, including built-in profiles and Manage Password Profiles
- Bulk Generate Passwords for in-memory batches of 2 to 100
- Check Password Strength, running entirely on this Mac, with a 256-character limit
- Concealed clipboard copy, separate light and dark icons, and versioned local settings
- Migration for existing generator documents from storage version 1 and version 2 to version 3
- Generate Developer Secret, with separate settings for tokens, UUID v4 and v7, AES raw keys, and application secrets
- Hex, Base64, and Base64URL output, plus JSON, YAML, environment, and shell formatting that is copied and never executed
- In-memory batches of 1 to 20 secrets, concealed copy, and a developer settings document that does not store generated values

### Notes

- Generated passwords and passwords typed into the strength checker are not stored
- Clipboard expiration is not included. A copied password stays on the clipboard until something else replaces it
- Strength estimates assume a slow offline hash at 10,000 guesses per second. They are not the exact entropy shown for a generated password, and the checker does not compare the password with an online breach list
- Encoding does not add entropy. UUID v7 timestamps are not random and are not ordered within the same millisecond
- A UUID is an identifier, not a password. An AES key is raw key material, not an encryption scheme. An application secret is not an API key issued by another service
- Reopening Generate Developer Secret draws new bytes from the saved settings. The previous secret is not restored because it was never stored
- Copy All Secrets keeps every value: plain text stays one secret per line, JSON and YAML become one collection, and environment or shell output assigns a numbered variable to each secret
