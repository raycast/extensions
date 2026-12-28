export class InsecureUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsecureUrlError";
  }
}

export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Odoo URL is required");
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error("Invalid Odoo URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Odoo URL must use http or https");
  }
  if (parsed.username || parsed.password) {
    throw new InsecureUrlError(
      "Odoo URL must not contain embedded credentials (username/password). Remove them and use the API key field instead.",
    );
  }
  parsed.search = "";
  parsed.hash = "";

  const segments = parsed.pathname.split("/").filter(Boolean);
  const webClientIndex = segments.findIndex((segment) => {
    const lower = segment.toLowerCase();
    return lower === "odoo" || lower === "web";
  });
  if (webClientIndex >= 0) {
    segments.length = webClientIndex;
  }
  parsed.pathname = segments.length > 0 ? `/${segments.join("/")}` : "";

  return parsed.toString().replace(/\/+$/, "");
}

export function redactUrlCredentials(input: string): string {
  try {
    const parsed = new URL(input);
    if (!parsed.username && !parsed.password) {
      return input;
    }
    parsed.username = "";
    parsed.password = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return input.replace(/\/\/[^/@]+@/, "//");
  }
}

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "::1" || /^127(?:\.\d{1,3}){3}$/.test(host);
}

export function validateSecureBaseUrl(input: string, options: { allowInsecureLoopback?: boolean } = {}): string {
  const normalized = normalizeBaseUrl(input);
  const parsed = new URL(normalized);
  if (parsed.protocol === "https:") {
    return normalized;
  }
  if (parsed.protocol === "http:") {
    if (isLoopbackHost(parsed.hostname) && options.allowInsecureLoopback) {
      return normalized;
    }
    if (isLoopbackHost(parsed.hostname)) {
      throw new InsecureUrlError(
        'Insecure HTTP connection to localhost. Use HTTPS, or enable "Allow HTTP for localhost (development only)" in Raycast extension preferences to explicitly allow local development connections.',
      );
    }
    throw new InsecureUrlError(
      "Insecure HTTP connection. Update the profile URL to use HTTPS (https://...) for remote Odoo instances. HTTP sends your login and API key in cleartext.",
    );
  }
  throw new InsecureUrlError("Odoo URL must use http or https");
}

export function buildRecordUrl(baseUrl: string, model: string, id: number): string {
  return `${normalizeBaseUrl(baseUrl)}/web#id=${id}&model=${encodeURIComponent(model)}&view_type=form`;
}

export function buildListUrl(baseUrl: string, model: string): string {
  return `${normalizeBaseUrl(baseUrl)}/web#model=${encodeURIComponent(model)}&view_type=list`;
}
