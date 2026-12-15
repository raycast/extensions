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
export function formatVisibility(visibility?: Visibility, rawMetar?: string): string {
  const text = visibility?.text?.trim();
  if (text) return text;

  const miles = visibility?.miles;
  const meters = visibility?.meters;
  // Without the decoded text, the raw METAR shows which unit the station used:
  // "9999" or CAVOK is 10 km or more, "4000" is meters, "10SM" is statute miles
  const report = ` ${rawMetar?.split(" RMK")[0] ?? ""} `;
  if (/\s(9999|CAVOK)\s/.test(report)) return "Greater than 10,000 meters";
  if (miles != null && /\dSM\s/.test(report)) return `${miles} mi`;
  if (meters != null && /\s\d{4}\s/.test(report)) return `${meters} m`;
  if (miles != null && meters != null) return `${miles} mi (${meters} m)`;
  if (miles != null) return `${miles} mi`;
  if (meters != null) return `${meters} m`;
  return "N/A";
}
