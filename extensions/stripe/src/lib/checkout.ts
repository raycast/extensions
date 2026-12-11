import type { Card } from "@src/data/cards";

/**
 * Pure helpers for Fill Checkout. No Raycast imports.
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

/** Removes control characters (newlines, tabs, ...), which would press keys such as Return in the form. */
// eslint-disable-next-line no-control-regex
const stripControlCharacters = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/g, "");

export type AppleScriptOptions = {
  /** Reference date for the expiry date. Defaults to now. */
  now?: Date;
  /** ZIP / postal code to type. Defaults to {@link DEFAULT_ZIP}. */
  zip?: string;
};

/**
 * AppleScript that types its arguments into the focused checkout form using System Events:
 * card number → Tab → expiry → Tab → CVC → Tab → Tab (skips the country) → ZIP.
 *
 * The values are passed as arguments (`on run argv`, see {@link createAppleScriptArguments}), never interpolated
 * into the script, so no value can change what the script does.
 */
export const FILL_CHECKOUT_APPLE_SCRIPT = [
  `on run argv`,
  `    tell application "System Events"`,
  `        keystroke (item 1 of argv)`,
  `        key code ${TAB_KEY_CODE}`,
  `        keystroke (item 2 of argv)`,
  `        key code ${TAB_KEY_CODE}`,
  `        keystroke (item 3 of argv)`,
  `        key code ${TAB_KEY_CODE}`,
  `        key code ${TAB_KEY_CODE}`,
  `        keystroke (item 4 of argv)`,
  `    end tell`,
  `end run`,
].join("\n");

/** Arguments for {@link FILL_CHECKOUT_APPLE_SCRIPT}: card number, expiry date, CVC and ZIP. */
export const createAppleScriptArguments = (
  card: Pick<Card, "number" | "cvc">,
  options: AppleScriptOptions = {},
): string[] =>
  [card.number, createExpiryDate(options.now), String(card.cvc), options.zip ?? DEFAULT_ZIP].map(
    stripControlCharacters,
  );
