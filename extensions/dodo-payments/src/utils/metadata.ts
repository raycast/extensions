/**
 * Metadata values can be strings, numbers or booleans. Returns the value as
 * display text, keeping 0 and false, or undefined when the value is missing
 * or an empty string.
 */
export function metadataText(value: string | number | boolean | null | undefined): string | undefined {
  if (value === null || value === undefined || value === "") {
    return undefined;
  }
  return String(value);
}
