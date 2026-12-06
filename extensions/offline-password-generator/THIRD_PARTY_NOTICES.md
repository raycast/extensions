# Third-Party Notices

Offline Password Generator is licensed under the MIT License.

The notices below cover third-party material that is bundled with the extension or used by its direct dependencies. They are separate from the MIT license that applies to the extension's own source code. This is not a claim that every transitive npm package was reviewed by an attorney.

## Extension icon and command icons

The files in `assets/` are original icons. They are not taken from a third-party icon set.

## EFF Short Wordlist 2.0

Memorable passphrases use a local copy of the EFF Short Wordlist 2.0 in `src/lib/eff-short-wordlist-2.ts`.

- Title: EFF Short Wordlist 2.0
- Copyright: Electronic Frontier Foundation
- License: [Creative Commons Attribution 3.0 United States (CC BY 3.0 US)](https://creativecommons.org/licenses/by/3.0/us/)
- Source: <https://www.eff.org/files/2016/09/08/eff_short_wordlist_2_0.txt>
- Description: <https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases>

The bundled list contains 1,296 words. Diceware indices from the original file are omitted. Sampling uses `crypto.randomInt` over the bundled list. This word list is used for generation. It is not the diceware dictionary bundled inside `@zxcvbn-ts/language-common`.

## zxcvbn-ts

Offline strength analysis uses these packages:

| Package                      | Version | Package license |
| ---------------------------- | ------- | --------------- |
| `@zxcvbn-ts/core`            | 4.3.0   | MIT             |
| `@zxcvbn-ts/language-common` | 4.2.0   | MIT             |
| `@zxcvbn-ts/language-en`     | 4.1.2   | MIT             |

Upstream: <https://github.com/zxcvbn-ts/zxcvbn>

The package license does not replace the licenses of the bundled dictionaries. The relevant upstream notices are `NOTICE.md` and `THIRD_PARTY_LICENSES.md` inside those packages.

### `@zxcvbn-ts/language-common`

- `passwords.json` is derived from Mark Burnett's ten million passwords release, as used by the original zxcvbn. The source author stated that the data set was released to the public domain. No position is taken here on the legal effect of that dedication in every jurisdiction. Source: <https://medium.com/xato-security/today-i-am-releasing-ten-million-passwords-b6278bbe7495>
- `diceware.json` is derived from an EFF passphrase word list obtained via <https://github.com/dmuth/diceware>. The zxcvbn-ts notice states that no separate license is declared for that word list and points to the EFF site terms, which license original EFF material under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This dictionary is used only to estimate strength. It is not the EFF Short Wordlist 2.0 used to generate passphrases.
- Keyboard adjacency graphs are part of the same package.

### `@zxcvbn-ts/language-en`

The package README identifies these sources. The bundled data keeps the licenses of those sources.

- `commonWords` is generated from the OpenSubtitles 2024 word frequency list provided via OPUS, licensed under [ODC-BY](https://opendatacommons.org/licenses/by/1-0/). Provider: Helsinki-NLP.
- `firstnames` are taken from <https://github.com/dominictarr/random-name>.
- `lastnames` are taken from <https://github.com/arineng/arincli>.
- `wikipedia` is generated from the English Wikipedia dump.
- `wordSequences` contains sequences curated for the word-sequence matcher.
- English feedback translations are part of the MIT-licensed package.

## Other direct dependencies

| Package               | Version | License |
| --------------------- | ------- | ------- |
| `@raycast/api`        | 2.14.1  | MIT     |
| `fastest-levenshtein` | 1.0.16  | MIT     |

`fastest-levenshtein` is a runtime dependency of `@zxcvbn-ts/core`. Development dependencies and other transitive packages remain under the licenses in their own `package.json` files and are not redistributed as extension source.
