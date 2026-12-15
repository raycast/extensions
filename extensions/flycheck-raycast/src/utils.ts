/**
 * Validates if a string is a valid ICAO airport code
 * ICAO codes are exactly 4 characters long and contain only letters
 */
export function isValidIcaoCode(code: string): boolean {
  return /^[A-Za-z]{4}$/.test(code);
}

export interface Visibility {
  miles?: number | string;
  meters?: number | string;
  text?: string;
}

/**
 * Formats METAR visibility for display.
 * CheckWX's `text` keeps the unit the station reported in (e.g. "Greater than 10,000 meters"
 * for "9999"), so prefer it over the converted numeric values.
 */
export function formatVisibility(visibility?: Visibility): string {
  const text = visibility?.text?.trim();
  if (text) return text;

  const miles = visibility?.miles;
  const meters = visibility?.meters;
  // METAR "9999" means 10 km or more, so the converted miles value would be misleading
  if (meters != null && Number(meters) === 9999) return "Greater than 10,000 meters";
  if (miles != null && meters != null) return `${miles} mi (${meters} m)`;
  if (miles != null) return `${miles} mi`;
  if (meters != null) return `${meters} m`;
  return "N/A";
}
