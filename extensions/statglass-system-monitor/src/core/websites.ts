// Websites the user asked to watch: whether they answer, how fast, and when their certificate expires. Pure.
import type { Level } from "../charts/theme";

export type WebsiteCheck = {
  url: string;
  at: number;
  /** The HTTP status, or undefined when nothing answered. */
  code?: number;
  ms?: number;
  /** When the site's own certificate expires, in milliseconds since 1970. */
  certExpires?: number;
  /** Set when the certificate is not trusted, such as expired or for another name. */
  certProblem?: boolean;
  /** Why nothing answered, in a few words. */
  error?: string;
};

/** A certificate this close to expiring needs someone to renew it. */
export const CERT_WARN_DAYS = 14;
const DAY_MS = 86_400_000;

/** localhost, a .local name, or a private IPv4 address. */
const LOCAL_HOST =
  /^(localhost|.+\.local|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

/**
 * "example.com" or "https://example.com/health"; http and https only, https unless the site is local. Undefined when it
 * is no web address.
 */
export function websiteUrl(text: string): string | undefined {
  const t = text.trim();
  if (!t || /\s/.test(t)) return undefined;
  try {
    const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t);
    const url = new URL(scheme ? t : `https://${t}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    // Without a scheme, a site on this Mac or the local network rarely has a certificate.
    if (!scheme && LOCAL_HOST.test(url.hostname)) url.protocol = "http:";
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/** "example.com", or with the path when there is one. */
export const websiteName = (url: string) => {
  const u = new URL(url);
  return u.host + (u.pathname === "/" ? "" : u.pathname);
};

/** curl's `-w`: status, seconds, whether the certificate checked out, then the certificates. Not starting with @, a file to curl. */
export const CURL_FORMAT = "curl@@ %{http_code} %{time_total} %{ssl_verify_result}\\n%{certs}";

/** curl's own exit codes that say what went wrong. */
const CURL_ERROR: Record<number, string> = {
  6: "Name not found",
  7: "Refused the connection",
  28: "No answer in 10 s",
  35: "Secure connection failed",
  51: "Certificate name mismatch",
  60: "Certificate not trusted",
};

export function parseCurl(url: string, stdout: string, exit: number | null, at: number): WebsiteCheck {
  const m = /curl@@ (\d{3}) ([\d.]+) (\d+)/.exec(stdout);
  const code = m && Number(m[1]) > 0 ? Number(m[1]) : undefined;
  // The first certificate is the site's own; the rest are the ones that signed it.
  const expire = /Expire date:\s*(.+)$/m.exec(stdout);
  const certExpires = expire ? Date.parse(expire[1].trim()) : NaN;
  const failed = exit !== 0 || code === undefined;
  return {
    url,
    at,
    ...(code !== undefined && { code }),
    ...(m && code !== undefined && { ms: Math.round(Number(m[2]) * 1000) }),
    ...(Number.isFinite(certExpires) && { certExpires }),
    ...((exit === 51 || exit === 60 || (m && m[3] !== "0")) && { certProblem: true }),
    ...(failed && { error: CURL_ERROR[exit ?? 28] ?? "Could not be reached" }),
  };
}

export const certDays = (c: WebsiteCheck, now: number) =>
  c.certExpires === undefined ? undefined : Math.floor((c.certExpires - now) / DAY_MS);

/** Down: no answer or a server error. A 4xx still answers, so it only needs a look. */
export function websiteLevel(c: WebsiteCheck, now: number): Level {
  if (c.error || c.code === undefined || c.code >= 500 || c.certProblem) return "critical";
  const days = certDays(c, now);
  if (c.code >= 400 || (days !== undefined && days <= CERT_WARN_DAYS)) return "high";
  return "normal";
}

/** "200, 140 ms, certificate 68 days". */
export function websiteText(c: WebsiteCheck, now: number): string {
  if (c.error && c.code === undefined) return c.error;
  const days = certDays(c, now);
  const cert =
    c.certProblem && days !== undefined && days < 0
      ? "expired certificate"
      : c.certProblem
        ? "bad certificate"
        : days === undefined
          ? undefined
          : `certificate ${days === 1 ? "1 day" : `${days} days`}`;
  return [String(c.code), c.ms === undefined ? undefined : `${c.ms} ms`, cert].filter(Boolean).join(", ");
}

export const isDown = (c: WebsiteCheck) => !!c.error || c.code === undefined || c.code >= 500;
