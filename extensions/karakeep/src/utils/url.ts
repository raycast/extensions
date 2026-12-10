import { URL } from "url";

export function validUrl(url: string) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

function decodeCredentialComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Node/undici `fetch` rejects URLs containing embedded `username:password`
 * credentials (`TypeError: Request cannot be constructed from a URL that
 * includes credentials`). Strip them from the URL and return the equivalent
 * `Basic` Authorization header value when present.
 */
export function stripUrlCredentials(rawUrl: string): { url: string; basicAuthHeader?: string } {
  const parsed = new URL(rawUrl);
  if (!parsed.username && !parsed.password) {
    return { url: parsed.toString() };
  }

  const username = decodeCredentialComponent(parsed.username);
  const password = decodeCredentialComponent(parsed.password);
  const basicAuthHeader = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;

  parsed.username = "";
  parsed.password = "";

  return { url: parsed.toString(), basicAuthHeader };
}

export function buildFetchTarget(apiUrl: string, path: string): { url: string; basicAuthHeader?: string } {
  const target = new URL(path, apiUrl);
  return stripUrlCredentials(target.toString());
}

/** Remove embedded userinfo before displaying or logging a URL. */
export function sanitizeUrlForDisplay(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.username && !parsed.password) {
      return rawUrl;
    }
    parsed.username = "";
    parsed.password = "";
    const cleaned = parsed.toString();
    return rawUrl.endsWith("/") || parsed.pathname !== "/" ? cleaned : cleaned.replace(/\/$/, "");
  } catch {
    return rawUrl.replace(/(https?:\/\/)[^/\s@]+@/gi, "$1");
  }
}
