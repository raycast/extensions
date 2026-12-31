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
  // Without the decoded text, the raw METAR shows which unit the station used.
  // Drop trend groups and remarks first (e.g. "BECMG 18010KT 9999"), then read the visibility group after the wind:
  // "9999" or CAVOK is 10 km or more, "4000" or "0800NDV" is meters, "10SM" is statute miles
  const observation = rawMetar?.split(/\s(?:BECMG|TEMPO|NOSIG|RMK|FM\d|PROB\d)/)[0];
  const group = observation?.match(/(?:KT|MPS)\s+(?:\d{3}V\d{3}\s+)?(CAVOK|\d{4}|(?:\d+\s)?\S*SM)(?:NDV)?\b/)?.[1];
  if (group === "9999" || group === "CAVOK") return "Greater than 10,000 meters";
  if (group?.endsWith("SM") && miles != null) return `${miles} mi`;
  if (group && /^\d{4}$/.test(group) && meters != null) return `${meters} m`;
  if (miles != null && meters != null) return `${miles} mi (${meters} m)`;
  if (miles != null) return `${miles} mi`;
  if (meters != null) return `${meters} m`;
  return "N/A";
}
