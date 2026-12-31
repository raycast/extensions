const WHOLE_NUMBER_DIGITS = /^\d+$/;

/** Reads text of digits only as a whole number. Returns null for any other text, or above Number.MAX_SAFE_INTEGER. */
export function parseWholeNumberText(text: string): number | null {
  if (!WHOLE_NUMBER_DIGITS.test(text)) return null;
  const wholeNumber = Number(text);
  return Number.isSafeInteger(wholeNumber) ? wholeNumber : null;
}
