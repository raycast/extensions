/**
 * Splits a string into words the way lodash `words` does for ASCII identifiers: on separators
 * (`_`, `.`, `-`, spaces, ...), on lower-to-upper case changes, at the end of an acronym ("HTTPError" →
 * "HTTP", "Error"), and between letters and digits.
 */
const WORD_PATTERN = /\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lu}+|\p{N}+/gu;

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

/**
 * Converts an identifier-like string to Title Case.
 *
 * Equivalent to lodash `startCase(camelCase(str))` (which it replaces), except that accented letters are kept
 * rather than stripped.
 *
 * @example
 * ```typescript
 * titleCase("payment_intent") // "Payment Intent"
 * titleCase("customer.subscription.created") // "Customer Subscription Created"
 * titleCase("PAYMENT_INTENT") // "Payment Intent"
 * ```
 */
export const titleCase = (str: string): string => (str.match(WORD_PATTERN) ?? []).map(capitalize).join(" ");
