# Security Policy

Offline Password Generator is a local Raycast extension. This document describes the supported version, how to report a vulnerability, and the security properties of the initial public release. It is not an independent security audit.

## Supported versions

| Version                  | Status                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| 1.0.0                    | Initial public release. Security fixes are accepted for this version once it is published. |
| Earlier package versions | Internal development only. They were not published and are not supported.                  |

Application version 1.0.0 is independent of the generator storage schema (version 3) and the profile storage schema (version 1).

## Reporting a vulnerability

Report vulnerabilities privately through GitHub private vulnerability reporting on this repository's Security tab.

Use **Report a vulnerability** so the report stays off the public issue tracker. Do not open a public GitHub issue, pull request, or discussion for a suspected vulnerability. Do not include a live password, a generated password you intend to use, or any other credential. A short synthetic example is enough.

There is no separate security email address for this project. If private vulnerability reporting is not enabled yet, ask a maintainer to enable it under the repository's security settings before sending details.

Please include:

- The extension version and macOS version
- The command you used
- What you expected and what happened
- Whether the issue exposes, logs, stores, or transmits a password

Give the maintainer a reasonable time to investigate and release a fix before any public disclosure. A public write-up after a fix, or after 90 days if there is no response, is the expected disclosure window.

## Security and privacy architecture

Password generation uses Node.js `crypto.randomInt` and, for counted random policies, `crypto.randomBytes` with rejection sampling so the result is uniform over the accepted set. The extension does not use `Math.random` for passwords, passphrases, or PINs.

Random passwords are drawn from the exact set that satisfies the current policy. If that set is empty, or a counted policy cannot be sampled, generation fails with a generic message. The legacy at-least-one sampler stops after a fixed number of attempts instead of returning a password that missed a required character set. Entropy shown for a generated password is the base-2 logarithm of the number of accepted passwords for that algorithm.

Memorable passphrases sample the bundled EFF Short Wordlist 2.0. PIN generation samples digits, including leading zeros. Capitalization and fixed separators do not add entropy. A random digit separator does.

Profiles and generator settings store rules only. Generated passwords are not written to LocalStorage, form drafts, toasts, or HUDs. Passwords typed into Check Password Strength stay in memory for that command and are discarded when the command closes or when Clear Password is used. Form drafts are disabled.

Copy uses Raycast's concealed clipboard option, which asks Raycast not to record the value in Raycast Clipboard History. Quick commands, Generate Password, and Bulk Generate Passwords all use that option. The extension does not read the clipboard unless you choose Paste Password in Check Password Strength. It does not call `Clipboard.clear`, start a background process, or expire clipboard contents.

The password preview is rendered in a fenced Markdown code block whose fence is longer than any backtick run in the password. Strength analysis uses the bundled zxcvbn dictionaries and does not contact a breach service. The extension has no runtime network, analytics, or telemetry of its own.

Corrupt profile storage is left on disk until you confirm a reset. An unsupported generator or profile document version is left on disk and is not overwritten. Bulk generation keeps its batch in memory and does not write generator settings.

## Known limitations

- Concealed copy does not encrypt the system pasteboard. The frontmost application, another clipboard manager, or any other process with pasteboard access can still read a copied password. Paste has no concealed option.
- Clipboard expiration is not implemented. Raycast does not identify the copied item or keep a command running after it closes, so a timer cannot safely clear only that password.
- Memorable and PIN results can be easy to guess when the configuration is short. A PIN is only suitable where the service limits guessing attempts.
- The strength checker is an estimate. It assumes a slow offline hash at 10,000 guesses per second, ignores online throttling, and does not know whether the password has been reused or breached.
- Error text is generic, but Raycast, macOS, or another process can still capture window contents, screenshots, or clipboard data outside this extension.
- Storage migration preserves valid older settings. It cannot recover a document that is already corrupt.

## Expectations

Reports that include exploit details are welcome. Please avoid proof-of-concept code that stores or transmits a real password. A maintainer may ask for a synthetic configuration that reproduces the issue.
