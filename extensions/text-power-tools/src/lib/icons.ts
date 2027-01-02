export const COMMAND_ICONS: Record<string, string> = {
  // Count & Deduplicate
  "textPowerTools.countStats": "icons/count-occurrences.png",
  "textPowerTools.deduplicateLines": "icons/match-grep.png",
  "textPowerTools.keepRandomLines": "icons/shuffle-lines.png",
  "textPowerTools.inspectText": "icons/inspect-text.png",

  // Sort
  "textPowerTools.sortLines": "icons/sort-lines.png",
  "textPowerTools.sortLinesAtColumn": "icons/sort-column.png",
  "textPowerTools.sortLineWords": "icons/sort-lines.png",
  "textPowerTools.sortJsonKeys": "icons/sort-json.png",
  "textPowerTools.reverseLines": "icons/reverse-lines.png",
  "textPowerTools.shuffleLines": "icons/shuffle-lines.png",

  // Change Case & Text
  "textPowerTools.changeCase": "icons/case-pascal.png",
  "textPowerTools.convertCaseToCase": "icons/case-convert.png",
  "textPowerTools.slugify": "icons/slugify.png",
  "textPowerTools.separateWords": "icons/separate-words.png",
  "textPowerTools.reverseText": "icons/reverse-text.png",
  "textPowerTools.repeatText": "icons/align-columns.png",

  // Prettify & Minify
  "textPowerTools.prettifyMinify": "icons/prettify-minify.png",

  // Trim, Tidy & Sanitize
  "textPowerTools.trimLines": "icons/trim-lines.png",
  "textPowerTools.cleanWhitespace": "icons/grep-cut.png",
  "textPowerTools.sanitizeText": "icons/strip-ansi.png",
  "textPowerTools.unicodeNormalize": "icons/unicode-normalize.png",
  "textPowerTools.truncateLines": "icons/truncate-lines.png",
  "textPowerTools.redactObfuscate": "icons/redact-obfuscate.png",
  "textPowerTools.findReplace": "icons/find-replace.png",

  // Extract
  "textPowerTools.extractInformation": "icons/extract-info.png",
  "textPowerTools.extractPatterns": "icons/extract-patterns.png",
  "textPowerTools.regexTester": "icons/regex-tester.png",

  // Filter
  "textPowerTools.filterLinesInclude": "icons/filter-include.png",
  "textPowerTools.filterLinesExclude": "icons/filter-exclude.png",
  "textPowerTools.clearFilterHistory": "icons/clear-history.png",

  // Convert
  "textPowerTools.convertNumberBase": "icons/hex-to-dec.png",
  "textPowerTools.adjustNumbers": "icons/change-decimal.png",
  "textPowerTools.roundFloats": "icons/round-floats.png",
  "textPowerTools.convertScientific": "icons/scientific.png",
  "textPowerTools.convertDateTime": "icons/convert-date.png",
  "textPowerTools.convertColor": "icons/convert-color.png",
  "textPowerTools.convertIndentation": "icons/convert-indent.png",
  "textPowerTools.convertLineEndings": "icons/convert-eol.png",
  "textPowerTools.convertEncoding": "icons/convert-encoding.png",
  "textPowerTools.humanize": "icons/humanize.png",
  "textPowerTools.relativeTime": "icons/relative-time.png",
  "textPowerTools.jsonTransform": "icons/json-transform.png",
  "textPowerTools.markdownTools": "icons/markdown-tools.png",

  // Format
  "textPowerTools.commaizeNumbers": "icons/commaize.png",
  "textPowerTools.formatContentAsTable": "icons/format-table.png",
  "textPowerTools.toggleQuotesBrackets": "icons/toggle-quotes.png",
  "textPowerTools.padEqualizeLines": "icons/pad-lines.png",
  "textPowerTools.affixLines": "icons/affix-lines.png",
  "textPowerTools.alignToSeparator": "icons/align-columns.png",
  "textPowerTools.linesToList": "icons/lines-to-list.png",

  // Join & Split
  "textPowerTools.splitLines": "icons/split-lines.png",
  "textPowerTools.joinLines": "icons/join-lines.png",

  // Encode, Decode & Hash
  "textPowerTools.base64": "icons/base64.png",
  "textPowerTools.urlEncodeDecode": "icons/url-encode.png",
  "textPowerTools.htmlXmlEntities": "icons/html-entities.png",
  "textPowerTools.jwt": "icons/jwt.png",
  "textPowerTools.jsonYaml": "icons/json-yaml.png",
  "textPowerTools.jsonEscape": "icons/json-escape.png",
  "textPowerTools.escapeQuotes": "icons/escape-quotes.png",
  "textPowerTools.unicodeEscapes": "icons/unicode-escape.png",
  "textPowerTools.hashText": "icons/hash-text.png",
  "textPowerTools.parseUrl": "icons/parse-url.png",

  // Generate & Insert (Core)
  "textPowerTools.insertLineNumbers": "icons/dec-sequence.png",
  "textPowerTools.insertNumberSequence": "icons/hex-sequence.png",
  "textPowerTools.insertSequence": "icons/roman-sequence.png",
  "textPowerTools.insertDateTime": "icons/convert-date.png",
  "textPowerTools.generateIds": "icons/uuid-guid.png",
  "textPowerTools.generateRandomNumber": "icons/change-hex.png",
  "textPowerTools.generateRandomString": "icons/random-string.png",
  "textPowerTools.generateRandomFromList": "icons/random-string.png",

  // Generate & Insert (Fake Data)
  "textPowerTools.generateFakePerson": "icons/fake-names.png",
  "textPowerTools.generateFakeLocation": "icons/fake-location.png",
  "textPowerTools.generateFakeInternet": "icons/fake-internet.png",
  "textPowerTools.generateFakeDateTime": "icons/fake-datetime.png",
  "textPowerTools.generateFakeThingsText": "icons/fake-things.png",

  // Text Slots & Paste
  "textPowerTools.pasteTextSlot": "icons/text-slots.png",
  "textPowerTools.setTextSlot": "icons/text-slots.png",
  "textPowerTools.spreadPaste": "icons/spread-paste.png",

  // Phase 6 & 7 Commands
  "textPowerTools.compareTextLists": "icons/match-grep.png",
  "textPowerTools.multiFindReplace": "icons/find-replace.png",
  "textPowerTools.applyTemplate": "icons/affix-lines.png",
  "textPowerTools.csvColumns": "icons/format-table.png",
  "textPowerTools.parseLogs": "icons/extract-info.png",
  "textPowerTools.convertDataTypes": "icons/json-transform.png",
};

export interface StatusIndicator {
  icon: "Lock" | "Star" | "Clock" | "ExclamationMark" | "Warning" | "Info" | "XMarkCircle";
  label: string;
}

export const STATUS_INDICATORS = {
  private: { icon: "Lock", label: "Private" },
  favorite: { icon: "Star", label: "Pinned" },
  recent: { icon: "Clock", label: "Recent" },
  manualConfirmation: { icon: "ExclamationMark", label: "Review Required" },
  approximate: { icon: "Warning", label: "Approximate" },
  truncated: { icon: "Info", label: "Partial Preview" },
  halted: { icon: "XMarkCircle", label: "Halted" },
} as const satisfies Record<string, StatusIndicator>;

export interface StatusBadgeFlags {
  isPrivate?: boolean;
  isFavorite?: boolean;
  pinIndex?: number;
  isRecent?: boolean;
  requiresManualConfirmation?: boolean;
  approximate?: boolean;
  truncated?: boolean;
}

/**
 * Formats concise non-color-only status labels (paired with icons in UI)
 * so status remains readable across both light and dark themes.
 */
export function formatStatusBadgeText(flags: StatusBadgeFlags): string {
  const parts: string[] = [];
  if (flags.requiresManualConfirmation) {
    parts.push("Review");
  }
  if (flags.isPrivate) {
    parts.push("Private");
  }
  if (flags.isFavorite) {
    parts.push(flags.pinIndex !== undefined && flags.pinIndex >= 0 ? `Pin #${flags.pinIndex + 1}` : "Pinned");
  }
  if (flags.isRecent) {
    parts.push("Recent");
  }
  if (flags.approximate) {
    parts.push("Approx");
  }
  if (flags.truncated) {
    parts.push("Partial");
  }
  return parts.join(" · ");
}
