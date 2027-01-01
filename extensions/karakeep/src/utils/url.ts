import { URL } from "url";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;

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

/**
 * Fetch while following same-host redirects only (including http to https upgrades).
 *
 * Node's automatic redirect handling strips `Authorization` across hosts but
 * preserves custom headers such as proxy tokens (`P-Access-Token`,
 * `CF-Access-Client-Secret`, etc.). Handling redirects manually and blocking
 * cross-origin redirects prevents sign-in or external redirects from leaking
 * configured proxy credentials.
 */
export async function fetchWithSafeRedirects(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = MAX_REDIRECTS,
): Promise<Response> {
  let currentUrl = stripUrlCredentials(rawUrl).url;
  let trustedUrl = new URL(currentUrl);
  let currentInit: RequestInit = { ...init, redirect: "manual" };

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
    const response = await fetch(currentUrl, currentInit);

    if (response.type === "opaqueredirect") {
      throw new Error("Blocked cross-origin redirect");
    }

    if (!REDIRECT_STATUSES.has(response.status)) {
      return response;
    }

    const location = response.headers.get("location");
    if (!location) {
      return response;
    }

    let nextParsed: URL;
    try {
      nextParsed = new URL(location, currentUrl);
    } catch {
      await response.body?.cancel().catch(() => {});
      throw new Error("Invalid redirect location");
    }

    if (nextParsed.protocol !== "http:" && nextParsed.protocol !== "https:") {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Blocked redirect to unsupported protocol "${nextParsed.protocol}"`);
    }

    const isUpgrade = trustedUrl.protocol === "http:" && nextParsed.protocol === "https:";
    if (nextParsed.hostname !== trustedUrl.hostname || (nextParsed.protocol !== trustedUrl.protocol && !isUpgrade)) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Blocked cross-origin redirect to ${nextParsed.origin}`);
    }

    // Once upgraded to https, a later redirect must not downgrade to http.
    if (isUpgrade) {
      trustedUrl = nextParsed;
    }

    await response.body?.cancel().catch(() => {});

    const method = (currentInit.method ?? "GET").toUpperCase();
    const shouldSwitchToGet =
      response.status === 303 || ((response.status === 301 || response.status === 302) && method === "POST");

    if (shouldSwitchToGet) {
      const headers = new Headers(currentInit.headers);
      headers.delete("content-type");
      headers.delete("content-length");
      currentInit = {
        ...currentInit,
        method: "GET",
        body: undefined,
        headers,
        redirect: "manual",
      };
    }

    currentUrl = stripUrlCredentials(nextParsed.toString()).url;
  }

  throw new Error("Too many redirects");
}
