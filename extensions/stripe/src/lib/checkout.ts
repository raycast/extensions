import type { Card } from "@src/data/cards";

/**
 * Pure helpers for Fill Checkout. No Raycast imports so they can be unit tested.
 */

/** ZIP / postal code typed into the checkout form. */
export const DEFAULT_ZIP = "12345";

/** AppleScript key code for the Tab key. */
const TAB_KEY_CODE = 48;

/** Fill Checkout types with AppleScript, which only exists on macOS. */
export const supportsFillCheckout = (platform: string): boolean => platform === "darwin";

/** Unique, stable key for a test card (used for frecency ranking and React keys). */
export const createCardKey = (card: Pick<Card, "name" | "number">): string => `${card.name}:${card.number}`;

/**
 * Expiry date for a test card: the same month one year after `now`, as `MM/YY`.
 *
 * @example
 * ```typescript
 * createExpiryDate(new Date(2026, 0, 15)) // "01/27"
 * createExpiryDate(new Date(2026, 11, 31)) // "12/27"
 * ```
 */
export const createExpiryDate = (now: Date = new Date()): string => {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const year = String(now.getFullYear() + 1).slice(-2);
  return `${month}/${year}`;
};

/**
 * Escapes a value for use inside a double-quoted AppleScript string literal. Backslashes and double quotes are
 * escaped; control characters (newlines, tabs, ...) are removed so the value cannot break out of the literal
 * or the line.
 */
export const escapeAppleScriptString = (value: string): string =>
  // eslint-disable-next-line no-control-regex
  value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\\"]/g, (char) => `\\${char}`);

export type AppleScriptOptions = {
  /** Reference date for the expiry date. Defaults to now. */
  now?: Date;
  /** ZIP / postal code to type. Defaults to {@link DEFAULT_ZIP}. */
  zip?: string;
};

/**
 * AppleScript that types a test card into the focused checkout form using System Events:
 * card number → Tab → expiry → Tab → CVC → Tab → Tab (skips the country) → ZIP.
 */
export const createAppleScript = (card: Pick<Card, "number" | "cvc">, options: AppleScriptOptions = {}): string => {
  const keystroke = (value: string) => `        keystroke "${escapeAppleScriptString(value)}"`;
  const tab = `        key code ${TAB_KEY_CODE}`;

  return [
    `tell application "System Events"`,
    keystroke(card.number),
    tab,
    keystroke(createExpiryDate(options.now)),
    tab,
    keystroke(String(card.cvc)),
    tab,
    tab,
    keystroke(options.zip ?? DEFAULT_ZIP),
    `end tell`,
  ].join("\n");
};
