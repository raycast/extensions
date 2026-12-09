// Where an account's API lives. Free of Raycast imports, like src/api.
//
// An organization lives in a regional cell, and its API is served by that
// cell. The token says which one:
//
//   12|cwp_ca_…   → https://ca.constellawp.com
//   12|cwp_eu_…   → https://eu.constellawp.com   (any two-letter region)
//   12|cwp_…      → https://ca.constellawp.com   (tokens issued before regions)
//
// No closed list of regions: opening a cell must not need a new release.
// app.constellawp.com is never called: it is a router, not an API.

export const DEFAULT_REGION = "ca";

const TOKEN_PATTERN = /^(?:\d+\|)?cwp_(?:([a-z]{2})_)?[A-Za-z0-9]+$/;

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export class InvalidTokenError extends Error {
  constructor(message = "This is not a ConstellaWP API token. It looks like 12|cwp_ followed by letters and digits.") {
    super(message);
    this.name = "InvalidTokenError";
  }
}

export class InvalidApiUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidApiUrlError";
  }
}

/** The region written in the token, or the default one for older tokens. */
export function regionFromToken(token: string): string {
  const match = TOKEN_PATTERN.exec(token.trim());
  if (!match) throw new InvalidTokenError();
  return match[1] ?? DEFAULT_REGION;
}

/** The API origin for a token: https://<region>.constellawp.com */
export function hostFromToken(token: string): string {
  return `https://${regionFromToken(token)}.constellawp.com`;
}

/**
 * What to call a region on screen. Display only: a region missing here still
 * works, shown by its code, so opening a cell never needs a new release.
 */
const REGION_NAMES: Record<string, string> = {
  ca: "Canada",
  us: "United States",
  eu: "Europe",
};

/**
 * The region an API origin belongs to, such as "Canada" for
 * https://ca.constellawp.com, or its host name for any other address (a
 * development instance).
 */
export function regionLabel(origin: string): string {
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return origin;
  }
  const match = /^([a-z]{2})\.constellawp\.com$/.exec(host);
  if (!match) return host;
  return REGION_NAMES[match[1]] ?? match[1].toUpperCase();
}

export function isValidToken(token: string): boolean {
  return TOKEN_PATTERN.test(token.trim());
}

/**
 * Check a development API URL and reduce it to its origin. HTTPS is required,
 * except on this computer (localhost).
 */
export function normalizeApiUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new InvalidApiUrlError(`“${value.trim()}” is not a valid URL.`);
  }

  const isLocal = LOCAL_HOSTNAMES.has(url.hostname) || url.hostname.endsWith(".localhost");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    throw new InvalidApiUrlError("The API URL must start with https:// (http:// is accepted for localhost only).");
  }

  return url.origin;
}

/**
 * The host to call for a token: the cell named by the token, or the
 * development address when one is set (src/development.ts).
 */
export function resolveHost(token: string, apiUrlOverride?: string): string {
  if (apiUrlOverride && apiUrlOverride.trim() !== "") {
    // Still refuse what is not a ConstellaWP token, override or not.
    regionFromToken(token);
    return normalizeApiUrl(apiUrlOverride);
  }
  return hostFromToken(token);
}
