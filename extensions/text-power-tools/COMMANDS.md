# Text Power Tools — Command Catalog

Complete list of all **269** commands from [qcz/vscode-text-power-tools](https://github.com/qcz/vscode-text-power-tools) (`v1.51.0`) and their Raycast implementation mapping.

| # | Command ID | Title | Category | Parameters |
|---:|---|---|---|---|
| 1 | `textPowerTools.filterLinesIncludingString` | Filter lines including a string | FilterLines | filter: string |
| 2 | `textPowerTools.filterLinesIncludingStringToNewEditor` | Filter lines including a string into a new editor | FilterLines | filter: string |
| 3 | `textPowerTools.copyLinesIncludingStringToClipboard` | Copy lines including a string to the clipboard | FilterLines | filter: string |
| 4 | `textPowerTools.cutLinesIncludingStringToClipboard` | Cut lines including a string to the clipboard | FilterLines | filter: string |
| 5 | `textPowerTools.clearFilterTextStringHistory` | Clear history of string based filter lines commands | FilterLines | — |
| 6 | `textPowerTools.filterLinesMatchingRegex` | Filter lines matching a regex (grep) | FilterLines | regex: string |
| 7 | `textPowerTools.filterLinesMatchingRegexToNewEditor` | Filter lines matching a regex (grep) into a new editor | FilterLines | regex: string |
| 8 | `textPowerTools.copyLinesMatchingRegexToClipboard` | Copy lines matching a regex (grep) to clipboard | FilterLines | regex: string |
| 9 | `textPowerTools.cutLinesMatchingRegexToClipboard` | Cut lines matching a regex (grep) to clipboard | FilterLines | regex: string |
| 10 | `textPowerTools.clearFilterTextRegexHistory` | Clear history of regex based filter lines commands | FilterLines | — |
| 11 | `textPowerTools.filterLinesIncludingSelection` | Filter lines including the selected text | FilterLines | selection: string (single-line match text) |
| 12 | `textPowerTools.filterLinesIncludingSelectionToNewEditor` | Filter lines including the selected text into a new editor | FilterLines | selection: string (single-line match text) |
| 13 | `textPowerTools.filterLinesNotIncludingString` | Filter lines not including a string | FilterLines | filter: string |
| 14 | `textPowerTools.filterLinesNotIncludingStringToNewEditor` | Filter lines not including a string into a new editor | FilterLines | filter: string |
| 15 | `textPowerTools.copyLinesNotIncludingStringToClipboard` | Copy lines not including a string to clipboard | FilterLines | filter: string |
| 16 | `textPowerTools.cutLinesNotIncludingStringToClipboard` | Cut lines not including a string to clipboard | FilterLines | filter: string |
| 17 | `textPowerTools.filterLinesNotMatchingRegex` | Filter lines not matching a regex (grep) | FilterLines | regex: string |
| 18 | `textPowerTools.filterLinesNotMatchingRegexToNewEditor` | Filter lines not matching a regex (grep) into a new editor | FilterLines | regex: string |
| 19 | `textPowerTools.copyLinesNotMatchingRegexToClipboard` | Copy lines not matching a regex (grep) to clipboard | FilterLines | regex: string |
| 20 | `textPowerTools.cutLinesNotMatchingRegexToClipboard` | Cut lines not matching a regex (grep) to clipboard | FilterLines | regex: string |
| 21 | `textPowerTools.filterLinesNotIncludingSelection` | Filter lines not including the selected text | FilterLines | selection: string (single-line match text) |
| 22 | `textPowerTools.filterLinesNotIncludingSelectionToNewEditor` | Filter lines not including the selected text into a new editor | FilterLines | selection: string (single-line match text) |
| 23 | `textPowerTools.extractInformation` | Extract information from text | ExtractInfo | regex: string, replacement: string |
| 24 | `textPowerTools.extractInformationToNewEditor` | Extract information from text into a new editor | ExtractInfo | regex: string, replacement: string |
| 25 | `textPowerTools.clearExtractInformationHistory` | Clear history of extract information commands | ExtractInfo | — |
| 26 | `textPowerTools.countOccurrences` | Count line occurrences | ExtractInfo | — |
| 27 | `textPowerTools.countOccurrencesToNewEditor` | Count line occurrences into a new editor | ExtractInfo | — |
| 28 | `textPowerTools.countAdjacentDuplicates` | Count adjacent duplicates | ExtractInfo | — |
| 29 | `textPowerTools.countAdjacentDuplicatesToNewEditor` | Count adjacent duplicates into a new editor | ExtractInfo | — |
| 30 | `textPowerTools.padStart` | Pad start (left) with default string | Pad | length: number |
| 31 | `textPowerTools.padStartWithCustomString` | Pad start (left) with custom string | Pad | length: number, padString: string |
| 32 | `textPowerTools.padEnd` | Pad end (right) with default string | Pad | length: number |
| 33 | `textPowerTools.padEndWithCustomString` | Pad end (right) with custom string | Pad | length: number, padString: string |
| 34 | `textPowerTools.appendPrefixToAllLines` | Append prefix to all lines | Pad | prefix: string |
| 35 | `textPowerTools.appendSuffixToAllLines` | Append suffix to all lines | Pad | suffix: string |
| 36 | `textPowerTools.wrapAllLinesWithTextSame` | Wrap all lines with text (same prefix and suffix) | Pad | wrapper: string |
| 37 | `textPowerTools.wrapAllLinesWithTextDifferent` | Wrap all lines with text (different prefix and suffix) | Pad | prefix: string, suffix: string |
| 38 | `textPowerTools.separateWordsWithSpaces` | Separate words with spaces | SeparateWords | — |
| 39 | `textPowerTools.separateWordsWithForwardSlashes` | Separate words with forward slashes | SeparateWords | — |
| 40 | `textPowerTools.separateWordsWithBackslashes` | Separate words with backslashes | SeparateWords | — |
| 41 | `textPowerTools.trimStart` | Trim leading whitespace | Trim | — |
| 42 | `textPowerTools.trim` | Trim leading & trailing whitespace | Trim | — |
| 43 | `textPowerTools.formatContentAsTableByTabulator` | Format content as table using tabulator as splitter | FormatContentAsTable | — |
| 44 | `textPowerTools.formatContentAsTableBySemicolon` | Format content as table using semicolon as splitter | FormatContentAsTable | — |
| 45 | `textPowerTools.formatContentAsTableByComma` | Format content as table using comma as splitter | FormatContentAsTable | — |
| 46 | `textPowerTools.formatContentAsTableByPipe` | Format content as table using pipe as splitter | FormatContentAsTable | — |
| 47 | `textPowerTools.formatContentAsTableByCustomCharacter` | Format content as table using custom string as splitter | FormatContentAsTable | delimiter: string |
| 48 | `textPowerTools.formatContentAsTableBySemicolonWithPadding` | Format content as table using semicolon as splitter (with padding) | FormatContentAsTable | — |
| 49 | `textPowerTools.formatContentAsTableByPipeWithPadding` | Format content as table using pipe as splitter (with padding) | FormatContentAsTable | — |
| 50 | `textPowerTools.formatContentAsTableByCustomCharacterWithPadding` | Format content as table using custom string as splitter (with padding) | FormatContentAsTable | delimiter: string |
| 51 | `textPowerTools.changeCaseToCamelCase` | Change case to camel case (camelCase) | ChangeLetters | — |
| 52 | `textPowerTools.changeCaseToPascalCase` | Change case to Pascal case (PascalCase) | ChangeLetters | — |
| 53 | `textPowerTools.changeCaseToSnakeCase` | Change case to snake case (snake_case) | ChangeLetters | — |
| 54 | `textPowerTools.changeCaseToDashCase` | Change case to dash case (dash-case) | ChangeLetters | — |
| 55 | `textPowerTools.changeCaseToConstantCase` | Change case to constant case (CONSTANT_CASE) | ChangeLetters | — |
| 56 | `textPowerTools.changeCaseToDotCase` | Change case to dot case (dot.case) | ChangeLetters | — |
| 57 | `textPowerTools.changeCaseToTitleCase` | Change case to title case (Title Case) | ChangeLetters | — |
| 58 | `textPowerTools.changeCaseToSentenceCase` | Change case to sentence case (Sentence case) | ChangeLetters | — |
| 59 | `textPowerTools.changeCaseToSpongeCase` | Change case to sponge case (random capitalization) | ChangeLetters | — |
| 60 | `textPowerTools.changeCaseToSwapCase` | Swap text case | ChangeLetters | — |
| 61 | `textPowerTools.reverseText` | Reverse text | ChangeLetters | — |
| 62 | `textPowerTools.latinize` | Latinize text | ChangeLetters | — |
| 63 | `textPowerTools.slugify` | Slugify text | ChangeLetters | — |
| 64 | `textPowerTools.unicodeNormalizationNFC` | Convert to NFC Unicode normalization form | ChangeLetters | — |
| 65 | `textPowerTools.unicodeNormalizationNFD` | Convert to NFD Unicode normalization form | ChangeLetters | — |
| 66 | `textPowerTools.unicodeNormalizationNFKC` | Convert to NFKC Unicode normalization form | ChangeLetters | — |
| 67 | `textPowerTools.unicodeNormalizationNFKD` | Convert to NFKD Unicode normalization form | ChangeLetters | — |
| 68 | `textPowerTools.joinEvery2Lines` | Join every two lines | Join | — |
| 69 | `textPowerTools.joinEvery2LinesWithSpace` | Join every two lines with space | Join | — |
| 70 | `textPowerTools.joinEvery2LinesWithComma` | Join every two lines with comma | Join | — |
| 71 | `textPowerTools.joinEvery2LinesWithSemicolon` | Join every two lines with semicolon | Join | — |
| 72 | `textPowerTools.joinEvery2LinesWithPipe` | Join every two lines with pipe | Join | — |
| 73 | `textPowerTools.joinEvery2LinesWithCustomString` | Join every two lines with custom string | Join | joinString: string |
| 74 | `textPowerTools.joinEveryNLines` | Join every N lines | Join | lineCount: number (2–100) |
| 75 | `textPowerTools.joinEveryNLinesWithSpace` | Join every N lines with space | Join | lineCount: number (2–100) |
| 76 | `textPowerTools.joinEveryNLinesWithComma` | Join every N lines with comma | Join | lineCount: number (2–100) |
| 77 | `textPowerTools.joinEveryNLinesWithSemicolon` | Join every N lines with semicolon | Join | lineCount: number (2–100) |
| 78 | `textPowerTools.joinEveryNLinesWithPipe` | Join every N lines with pipe | Join | lineCount: number (2–100) |
| 79 | `textPowerTools.joinEveryNLinesWithCustomString` | Join every N lines with custom string | Join | lineCount: number (2–100), joinString: string |
| 80 | `textPowerTools.splitLinesBySpace` | Split lines by space | Join | — |
| 81 | `textPowerTools.splitLinesByComma` | Split lines by comma | Join | — |
| 82 | `textPowerTools.splitLinesBySemicolon` | Split lines by semicolon | Join | — |
| 83 | `textPowerTools.splitLinesByPipe` | Split lines by pipe | Join | — |
| 84 | `textPowerTools.splitLinesByCustomString` | Split lines by custom string | Join | splitString: string |
| 85 | `textPowerTools.caseSensitiveSortAscending` | Sort lines ascending (case sensitive) | Sort | — |
| 86 | `textPowerTools.caseSensitiveSortDescending` | Sort lines descending (case sensitive) | Sort | — |
| 87 | `textPowerTools.caseSensitiveSortAscendingAtColumn` | Sort lines ascending (case sensitive at column of selection start) | Sort | column: number (1-based, default 1) |
| 88 | `textPowerTools.caseSensitiveSortDescendingAtColumn` | Sort lines descending (case sensitive at column of selection start) | Sort | column: number (1-based, default 1) |
| 89 | `textPowerTools.caseInsensitiveSortAscendingAtColumn` | Sort lines ascending (case insensitive at column of selection start) | Sort | column: number (1-based, default 1) |
| 90 | `textPowerTools.caseInsensitiveSortDescendingAtColumn` | Sort lines descending (case insensitive at column of selection start) | Sort | column: number (1-based, default 1) |
| 91 | `textPowerTools.sortByLengthCaseSensitiveAscending` | Sort lines ascending by length (and then case sensitive) | Sort | — |
| 92 | `textPowerTools.sortByLengthCaseSensitiveDescending` | Sort lines descending by length (and then case sensitive) | Sort | — |
| 93 | `textPowerTools.sortByLengthCaseInsensitiveAscending` | Sort lines ascending by length (and then case insensitive) | Sort | — |
| 94 | `textPowerTools.sortByLengthCaseInsensitiveDescending` | Sort lines descending by length (and then case insensitive) | Sort | — |
| 95 | `textPowerTools.sortByWordCountAscending` | Sort lines ascending by word count | Sort | — |
| 96 | `textPowerTools.sortByWordCountDescending` | Sort lines descending by word count | Sort | — |
| 97 | `textPowerTools.sortByGraphemeCountAscending` | Sort lines ascending by grapheme count | Sort | — |
| 98 | `textPowerTools.sortByGraphemeCountDescending` | Sort lines descending by grapheme count | Sort | — |
| 99 | `textPowerTools.sortByLastWordAscending` | Sort lines ascending by the last word | Sort | — |
| 100 | `textPowerTools.sortByLastWordDescending` | Sort lines descending by the last word | Sort | — |
| 101 | `textPowerTools.semverSortAscending` | Sort lines ascending using semver rules | Sort | — |
| 102 | `textPowerTools.semverSortDescending` | Sort lines descending using semver rules | Sort | — |
| 103 | `textPowerTools.ipAddressSortAscending` | Sort IP addresses ascending | Sort | — |
| 104 | `textPowerTools.ipAddressSortDescending` | Sort IP addresses descending | Sort | — |
| 105 | `textPowerTools.sortByDecimalValueAscending` | Sort lines ascending by decimal number value | Sort | — |
| 106 | `textPowerTools.sortByDecimalValueDescending` | Sort lines descending by decimal number value | Sort | — |
| 107 | `textPowerTools.sortByHexadecimalValueAscending` | Sort lines ascending by hexadecimal number value | Sort | — |
| 108 | `textPowerTools.sortByHexadecimalValueDescending` | Sort lines descending by hexadecimal number value | Sort | — |
| 109 | `textPowerTools.shuffleLines` | Shuffle lines (sort by random order) | Sort | — |
| 110 | `textPowerTools.reverseLines` | Reverse lines | Sort | — |
| 111 | `textPowerTools.generateRandomFromUserInput` | Generate random items from user input | GenerateFakeData | items: string (comma-separated), count: number |
| 112 | `textPowerTools.generateRandomDecimalNumbersFromRange` | Generate random decimal numbers from range | GenerateFakeData | rangeStart: number, rangeEnd: number, count: number |
| 113 | `textPowerTools.generateRandomHexadecimalNumbersFromRange` | Generate random hexadecimal numbers from range | GenerateFakeData | rangeStart: number, rangeEnd: number, count: number |
| 114 | `textPowerTools.generateRandomRealNumbersFromRange` | Generate random real numbers from range | GenerateFakeData | rangeStart: number, rangeEnd: number, count: number |
| 115 | `textPowerTools.clearGenerateFromRandomUserInputHistory` | Clear history of 'Generate random items from user input' command | GenerateFakeData | — |
| 116 | `textPowerTools.generateFakeData` | Generate fake/random data... | GenerateFakeData | dataType: select, locale: select, count: number |
| 117 | `textPowerTools.generateWordsContainingRandomLowercaseLettersSequence` | Generate words containing random lowercase letters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 118 | `textPowerTools.generateWordsContainingRandomUppercaseLettersSequence` | Generate words containing random uppercase letters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 119 | `textPowerTools.generateWordsContainingRandomLettersSequence` | Generate words containing random letters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 120 | `textPowerTools.generateWordsContainingRandomAlphanumericCharactersSequence` | Generate words containing random alphanumeric characters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 121 | `textPowerTools.generateWordsContainingRandomAsciiCharactersSequence` | Generate words containing random ASCII characters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 122 | `textPowerTools.generateWordsContainingRandomDecimalCharactersSequence` | Generate words containing random decimal characters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 123 | `textPowerTools.generateWordsContainingRandomHexCharactersSequence` | Generate words containing random hex characters | GenerateFakeData | minLength: number, maxLength: number, count: number |
| 124 | `textPowerTools.generateRandomGuids` | Generate random GUIDs | GenerateFakeData | format: select (lower/upper/no-dashes/braces), count: number |
| 125 | `textPowerTools.generateRandomIpv4Addresses` | Generate random IPv4 Addresses | GenerateFakeData | count: number |
| 126 | `textPowerTools.generateRandomIpv6Addresses` | Generate random IPv6 Addresses | GenerateFakeData | count: number |
| 127 | `textPowerTools.generateRandomCoordinates` | Generate random WGS84 coordinates | GenerateFakeData | count: number |
| 128 | `textPowerTools.generateRandomEuropeanCoordinates` | Generate random European WGS84 coordinates | GenerateFakeData | count: number |
| 129 | `textPowerTools.generateRandomNorthAmericanCoordinates` | Generate random North American WGS84 coordinates | GenerateFakeData | count: number |
| 130 | `textPowerTools.generateRandomAsianCoordinates` | Generate random Asian coordinates | GenerateFakeData | count: number |
| 131 | `textPowerTools.generateLoremIpsumSentence` | Generate Lorem ipsum sentences | GenerateFakeData | count: number |
| 132 | `textPowerTools.generateLoremIpsumParagraph` | Generate Lorem ipsum paragraphs | GenerateFakeData | count: number |
| 133 | `textPowerTools.insertFullFilePath` | Insert full path of the opened file | InsertFacts | — |
| 134 | `textPowerTools.insertDirectoryPath` | Insert directory path of the opened file | InsertFacts | — |
| 135 | `textPowerTools.insertFileName` | Insert file name of the opened file | InsertFacts | — |
| 136 | `textPowerTools.insertDate` | Insert date | InsertFacts | — |
| 137 | `textPowerTools.insertLocalDate` | Insert date (formatted using custom locale) | InsertFacts | — |
| 138 | `textPowerTools.insertTime` | Insert time | InsertFacts | — |
| 139 | `textPowerTools.insertLocalTime` | Insert time (formatted using custom locale) | InsertFacts | — |
| 140 | `textPowerTools.insertTimestamp` | Insert timestamp | InsertFacts | — |
| 141 | `textPowerTools.insertLocalTimestamp` | Insert timestamp (formatted using custom locale) | InsertFacts | — |
| 142 | `textPowerTools.insertUtcTimestamp` | Insert UTC timestamp (ISO 8601) | InsertFacts | — |
| 143 | `textPowerTools.insertUnixTimestamp` | Insert Unix timestamp | InsertFacts | — |
| 144 | `textPowerTools.insertDecimalNumbers` | Insert decimal number sequence | InsertNumbers | count?: number (per line) |
| 145 | `textPowerTools.insertDecimalNumbersStartingAt` | Insert decimal number sequence starting at... | InsertNumbers | start: number, count?: number |
| 146 | `textPowerTools.insertDecimalNumbersWithIncrements` | Insert decimal number sequence with custom increments | InsertNumbers | increment: number, count?: number |
| 147 | `textPowerTools.insertDecimalNumbersWithIncrementsStartingAt` | Insert decimal number sequence with custom increments starting at... | InsertNumbers | start: number, increment: number, count?: number |
| 148 | `textPowerTools.insertHexNumbers` | Insert hex number sequence | InsertNumbers | count?: number (per line) |
| 149 | `textPowerTools.insertHexNumbersStartingAt` | Insert hex number sequence starting at... | InsertNumbers | start: number, count?: number |
| 150 | `textPowerTools.insertHexNumbersWithIncrements` | Insert hex number sequence with custom increments | InsertNumbers | increment: number, count?: number |
| 151 | `textPowerTools.insertHexNumbersWithIncrementsStartingAt` | Insert hex number sequence with custom increments starting at... | InsertNumbers | start: number, increment: number, count?: number |
| 152 | `textPowerTools.insertRomanNumerals` | Insert Roman numeral sequence | InsertNumbers | count?: number (per line) |
| 153 | `textPowerTools.insertRomanNumeralsStartingAt` | Insert Roman numeral sequence starting at... | InsertNumbers | start: number, count?: number |
| 154 | `textPowerTools.insertRomanNumeralsWithIncrements` | Insert Roman numeral sequence with custom increments | InsertNumbers | increment: number, count?: number |
| 155 | `textPowerTools.insertRomanNumeralsWithIncrementsStartingAt` | Insert Roman numeral sequence with custom increments starting at... | InsertNumbers | start: number, increment: number, count?: number |
| 156 | `textPowerTools.insertLineNumbers` | Insert line numbers | InsertLineNumbers | — |
| 157 | `textPowerTools.insertLineNumbersFixedLength` | Insert fixed length line numbers | InsertLineNumbers | — |
| 158 | `textPowerTools.insertRelativeLineNumbers` | Insert line numbers starting with 1 at the first selected line | InsertLineNumbers | — |
| 159 | `textPowerTools.insertRelativeLineNumbersFixedLength` | Insert fixed line numbers starting with 1 at the first selected line | InsertLineNumbers | — |
| 160 | `textPowerTools.insertSequence` | Insert series of items... | InsertSeries | sequence: select, count?: number |
| 161 | `textPowerTools.insertLowercaseLetterSequence` | Insert series of lowercase letters | InsertSeries | count?: number (per line) |
| 162 | `textPowerTools.insertUppercaseLetterSequence` | Insert series of uppercase letters | InsertSeries | count?: number (per line) |
| 163 | `textPowerTools.insertLowercaseGreekLetterSequence` | Insert series of lowercase Greek letters | InsertSeries | count?: number (per line) |
| 164 | `textPowerTools.insertUppercaseGreekLetterSequence` | Insert series of uppercase Greek letters | InsertSeries | count?: number (per line) |
| 165 | `textPowerTools.insertNatoPhoneticAlphabetSequence` | Insert series of NATO phonetic alphabet items | InsertSeries | count?: number (per line) |
| 166 | `textPowerTools.insertLongEnglishMonthNamesSequence` | Insert series of long English month names | InsertSeries | count?: number (per line) |
| 167 | `textPowerTools.insertShortEnglishMonthNamesSequence` | Insert series of short English month names | InsertSeries | count?: number (per line) |
| 168 | `textPowerTools.insertLongLocaleMonthNamesSequence` | Insert series of long current/custom locale month names | InsertSeries | count?: number (per line) |
| 169 | `textPowerTools.insertShortLocaleMonthNamesSequence` | Insert series of short current/custom locale month names | InsertSeries | count?: number (per line) |
| 170 | `textPowerTools.insertLongEnglishDayNamesSequence` | Insert series of long English day names | InsertSeries | count?: number (per line) |
| 171 | `textPowerTools.insertShortEnglishDayNamesSequence` | Insert series of short English day names | InsertSeries | count?: number (per line) |
| 172 | `textPowerTools.insertLongLocaleDayNamesSequence` | Insert series of long current/custom locale day names | InsertSeries | count?: number (per line) |
| 173 | `textPowerTools.insertShortLocaleDayNamesSequence` | Insert series of short current/custom locale day names | InsertSeries | count?: number (per line) |
| 174 | `textPowerTools.spreadPasteFromClipboard` | Spread paste lines from clipboard | Paste | — |
| 175 | `textPowerTools.spreadPasteFromClipboardSkipEmpty` | Spread paste lines from clipboard (skip empty lines) | Paste | — |
| 176 | `textPowerTools.spreadPasteRepeatedlyFromClipboard` | Spread paste lines repeatedly from clipboard | Paste | — |
| 177 | `textPowerTools.spreadPasteRepeatedlyFromClipboardSkipEmpty` | Spread paste lines repeatedly from clipboard (skip empty lines) | Paste | — |
| 178 | `textPowerTools.pasteTextSlot1Content` | Paste text slot 1 content | TextSlot | — |
| 179 | `textPowerTools.pasteTextSlot2Content` | Paste text slot 2 content | TextSlot | — |
| 180 | `textPowerTools.pasteTextSlot3Content` | Paste text slot 3 content | TextSlot | — |
| 181 | `textPowerTools.pasteTextSlot4Content` | Paste text slot 4 content | TextSlot | — |
| 182 | `textPowerTools.pasteTextSlot5Content` | Paste text slot 5 content | TextSlot | — |
| 183 | `textPowerTools.setTextSlot1Content` | Set text slot 1 content | TextSlot | — |
| 184 | `textPowerTools.setTextSlot2Content` | Set text slot 2 content | TextSlot | — |
| 185 | `textPowerTools.setTextSlot3Content` | Set text slot 3 content | TextSlot | — |
| 186 | `textPowerTools.setTextSlot4Content` | Set text slot 4 content | TextSlot | — |
| 187 | `textPowerTools.setTextSlot5Content` | Set text slot 5 content | TextSlot | — |
| 188 | `textPowerTools.convertHexadecimalNumbersToDecimal` | Convert selected hexadecimal numbers to decimal | Converter | — |
| 189 | `textPowerTools.convertHexadecimalNumbersToDecimal8bit` | Convert selected hexadecimal numbers to decimal (using 8 bit arithmetic) | Converter | — |
| 190 | `textPowerTools.convertHexadecimalNumbersToDecimal16bit` | Convert selected hexadecimal numbers to decimal (using 16 bit arithmetic) | Converter | — |
| 191 | `textPowerTools.convertHexadecimalNumbersToDecimal32bit` | Convert selected hexadecimal numbers to decimal (using 32 bit arithmetic) | Converter | — |
| 192 | `textPowerTools.convertHexadecimalNumbersToDecimal64bit` | Convert selected hexadecimal numbers to decimal (using 64 bit arithmetic) | Converter | — |
| 193 | `textPowerTools.convertDecimalNumbersToHexadecimal` | Convert selected decimal numbers to hexadecimal | Converter | — |
| 194 | `textPowerTools.convertDecimalNumbersToHexadecimal8bit` | Convert selected decimal numbers to hexadecimal (using 8 bit arithmetic) | Converter | — |
| 195 | `textPowerTools.convertDecimalNumbersToHexadecimal16bit` | Convert selected decimal numbers to hexadecimal (using 16 bit arithmetic) | Converter | — |
| 196 | `textPowerTools.convertDecimalNumbersToHexadecimal32bit` | Convert selected decimal numbers to hexadecimal (using 32 bit arithmetic) | Converter | — |
| 197 | `textPowerTools.convertDecimalNumbersToHexadecimal64bit` | Convert selected decimal numbers to hexadecimal (using 64 bit arithmetic) | Converter | — |
| 198 | `textPowerTools.convertToZalgoUltraLight` | Convert selection to ultra light zalgo text | Converter | — |
| 199 | `textPowerTools.convertToZalgoLight` | Convert selection to light zalgo text | Converter | — |
| 200 | `textPowerTools.convertToZalgoMedium` | Convert selection to medium zalgo text | Converter | — |
| 201 | `textPowerTools.convertToZalgoHeavy` | Convert selection to heavy zalgo text | Converter | — |
| 202 | `textPowerTools.increaseDecimalNumbersWithOne` | Increase decimal numbers with 1 | IncreaseDecrease | — |
| 203 | `textPowerTools.increaseHexNumbersWithOne` | Increase hexadecimal numbers with 1 | IncreaseDecrease | — |
| 204 | `textPowerTools.increaseHexNumbersWithOne8bit` | Increase hexadecimal numbers with 1 (using 8 bit arithmetic) | IncreaseDecrease | — |
| 205 | `textPowerTools.increaseHexNumbersWithOne16bit` | Increase hexadecimal numbers with 1 (using 16 bit arithmetic) | IncreaseDecrease | — |
| 206 | `textPowerTools.increaseHexNumbersWithOne32bit` | Increase hexadecimal numbers with 1 (using 32 bit arithmetic) | IncreaseDecrease | — |
| 207 | `textPowerTools.increaseHexNumbersWithOne64bit` | Increase hexadecimal numbers with 1 (using 64 bit arithmetic) | IncreaseDecrease | — |
| 208 | `textPowerTools.decreaseDecimalNumbersWithOne` | Decrease decimal numbers with 1 | IncreaseDecrease | — |
| 209 | `textPowerTools.decreaseHexNumbersWithOne` | Decrease hexadecimal numbers with 1 | IncreaseDecrease | — |
| 210 | `textPowerTools.decreaseHexNumbersWithOne8bit` | Decrease hexadecimal numbers with 1 (using 8 bit arithmetic) | IncreaseDecrease | — |
| 211 | `textPowerTools.decreaseHexNumbersWithOne16bit` | Decrease hexadecimal numbers with 1 (using 16 bit arithmetic) | IncreaseDecrease | — |
| 212 | `textPowerTools.decreaseHexNumbersWithOne32bit` | Decrease hexadecimal numbers with 1 (using 32 bit arithmetic) | IncreaseDecrease | — |
| 213 | `textPowerTools.decreaseHexNumbersWithOne64bit` | Decrease hexadecimal numbers with 1 (using 64 bit arithmetic) | IncreaseDecrease | — |
| 214 | `textPowerTools.changeDecimalNumbersWithIncrement` | Increase/decrease decimal numbers with a custom value | IncreaseDecrease | increment: bigint |
| 215 | `textPowerTools.changeHexNumbersWithIncrement` | Increase/decrease hexadecimal numbers with a custom value | IncreaseDecrease | increment: bigint |
| 216 | `textPowerTools.changeHexNumbersWithIncrement8bit` | Increase/decrease hexadecimal numbers with a custom value (using 8 bit arithmetic) | IncreaseDecrease | increment: bigint |
| 217 | `textPowerTools.changeHexNumbersWithIncrement16bit` | Increase/decrease hexadecimal numbers with a custom value (using 16 bit arithmetic) | IncreaseDecrease | increment: bigint |
| 218 | `textPowerTools.changeHexNumbersWithIncrement32bit` | Increase/decrease hexadecimal numbers with a custom value (using 32 bit arithmetic) | IncreaseDecrease | increment: bigint |
| 219 | `textPowerTools.changeHexNumbersWithIncrement64bit` | Increase/decrease hexadecimal numbers with a custom value (using 64 bit arithmetic) | IncreaseDecrease | increment: bigint |
| 220 | `textPowerTools.urlEncodeText` | URL encode text | Encoder | — |
| 221 | `textPowerTools.urlEncodeTextOnEachLine` | URL encode text on each line | Encoder | — |
| 222 | `textPowerTools.urlDecodeText` | Decode URL encoded text | Encoder | — |
| 223 | `textPowerTools.encodeHtmlEntities` | Encode HTML entities | Encoder | — |
| 224 | `textPowerTools.encodeHtmlEntitiesOnEachLine` | Encode HTML entities on each lines | Encoder | — |
| 225 | `textPowerTools.encodeHtmlEntitiesWithNonAscii` | Encode HTML entities (including non ASCII characters) | Encoder | — |
| 226 | `textPowerTools.encodeHtmlEntitiesWithNonAsciiOnEachLine` | Encode HTML entities (including non ASCII characters) on each line | Encoder | — |
| 227 | `textPowerTools.encodeHtmlEntitiesAllNamedReferences` | Encode HTML entities (all named references) | Encoder | — |
| 228 | `textPowerTools.encodeHtmlEntitiesAllNamedReferencesOnEachLine` | Encode HTML entities (all named references) on each line | Encoder | — |
| 229 | `textPowerTools.decodeHtmlEntities` | Decode HTML entities | Encoder | — |
| 230 | `textPowerTools.encodeXmlEntities` | Encode XML entities | Encoder | — |
| 231 | `textPowerTools.encodeXmlEntitiesOnEachLine` | Encode XML entities on each line | Encoder | — |
| 232 | `textPowerTools.decodeXmlEntities` | Decode XML entities | Encoder | — |
| 233 | `textPowerTools.escapeTextForJson` | Escape text for JSON | Encoder | — |
| 234 | `textPowerTools.unescapeTextForJson` | Unescape JSON escaped text | Encoder | — |
| 235 | `textPowerTools.convertToJsonString` | Convert text to JSON string | Encoder | — |
| 236 | `textPowerTools.convertToUnicodeEscapeSequences` | Convert to Unicode escape sequences | Encoder | — |
| 237 | `textPowerTools.decodeUnicodeEscapeSequences` | Decode Unicode escape sequences | Encoder | — |
| 238 | `textPowerTools.base64EncodeText` | Encode text with base64 | Encoder | — |
| 239 | `textPowerTools.base64EncodeTextOnEachLine` | Encode text with base64 on each line | Encoder | — |
| 240 | `textPowerTools.base64DecodeText` | Decode base64 text | Encoder | — |
| 241 | `textPowerTools.base64DecodeTextOnEachLine` | Decode base64 text on each line | Encoder | — |
| 242 | `textPowerTools.encodeDomainNameWithPunycode` | Encode domain name with punycode (IDNA) | Encoder | — |
| 243 | `textPowerTools.decodeDomainNameFromPunycode` | Decode domain name from punycode (IDNA) | Encoder | — |
| 244 | `textPowerTools.duplicateSelectionContent` | Duplicate selection content | Selection | — |
| 245 | `textPowerTools.repeatSelectionContent` | Repeat selection content | Selection | repeatCount: number (≥ 2) |
| 246 | `textPowerTools.copySelectionsToNewEditor` | Copy content of selections to a new editor | Selection | — |
| 247 | `textPowerTools.removeWhitespaceCharacters` | Remove whitespace characters | Remove | — |
| 248 | `textPowerTools.removeNewLines` | Remove newlines | Remove | — |
| 249 | `textPowerTools.trimAndRemoveNewLines` | Trim whitespace and remove newlines | Remove | — |
| 250 | `textPowerTools.replaceWhitespaceWithASingleSpace` | Replace whitespace with a single space | Remove | — |
| 251 | `textPowerTools.replaceNewLinesAndWhitespaceWithASingleSpace` | Replace new lines and whitespace with a single space | Remove | — |
| 252 | `textPowerTools.removeDuplicates` | Remove duplicated lines (uniq) | Remove | — |
| 253 | `textPowerTools.caseInsensitiveRemoveDuplicates` | Remove duplicated lines (uniq, case insensitive) | Remove | — |
| 254 | `textPowerTools.removeAdjacentDuplicates` | Remove adjacent duplicated lines | Remove | — |
| 255 | `textPowerTools.caseInsensitiveRemoveAdjacentDuplicates` | Remove adjacent duplicated lines (case insensitive) | Remove | — |
| 256 | `textPowerTools.keepOnlyDuplicates` | Keep only duplicated lines | Remove | — |
| 257 | `textPowerTools.caseInsensitiveKeepOnlyDuplicates` | Keep only duplicated lines (case insensitive) | Remove | — |
| 258 | `textPowerTools.keepOnlyAdjacentDuplicates` | Keep only adjacent duplicated lines | Remove | — |
| 259 | `textPowerTools.caseInsensitiveKeepOnlyAdjacentDuplicates` | Keep only adjacent duplicated lines (case insensitive) | Remove | — |
| 260 | `textPowerTools.removeAnyLinesThatHaveDuplicates` | Remove any lines that have duplicates | Remove | — |
| 261 | `textPowerTools.caseInsensitiveRemoveAnyLinesThatHaveDuplicates` | Remove any lines that have duplicates (case insensitive) | Remove | — |
| 262 | `textPowerTools.keepNumberOfRandomLines` | Keep a number of random lines | Remove | count: number (≥ 1) |
| 263 | `textPowerTools.keepPercentageOfRandomLines` | Keep a percentage of random lines | Remove | percentage: number (1–99) |
| 264 | `textPowerTools.removeEmptyLines` | Remove empty lines | Remove | — |
| 265 | `textPowerTools.removeSurplusEmptyLines` | Remove surplus empty lines | Remove | — |
| 266 | `textPowerTools.removeBlankLines` | Remove blank lines | Remove | — |
| 267 | `textPowerTools.removeSurplusBlankLines` | Remove surplus blank lines | Remove | — |
| 268 | `textPowerTools.removeControlCharacters` | Remove control characters | Remove | — |
| 269 | `textPowerTools.removeAnsiEscapeCodes` | Remove ANSI escape codes | Remove | — |
