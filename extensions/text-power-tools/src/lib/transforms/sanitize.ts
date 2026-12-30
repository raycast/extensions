export { redactObfuscate, type RedactObfuscateMode } from "./sanitize/redact";
export {
  parseAllowedControlChars,
  removeAnsiEscapeCodes,
  removeControlCharacters,
  removeDiacritics,
  removeNonAscii,
  sanitizeText,
  stripHtmlTags,
  type SanitizeTextMode,
} from "./sanitize/sanitizeText";
export { trimLines } from "./sanitize/trim";
export { truncateLines, type TruncateBoundary, type TruncatePosition } from "./sanitize/truncate";
export {
  formatUnicodeNormalizationChanges,
  unicodeNormalizeLines,
  type UnicodeNormalizeForm,
  type UnicodeNormalizeReport,
} from "./sanitize/unicodeNormalize";
export {
  cleanWhitespace,
  removeEmptyOrBlankLines,
  removeNewLines,
  replaceNewLinesAndWhitespaceWithSingleSpace,
  replaceWhitespaceWithSingleSpace,
  type CleanWhitespaceMode,
} from "./sanitize/whitespace";
