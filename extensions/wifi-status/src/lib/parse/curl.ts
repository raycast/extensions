export interface CurlResult {
  status: number | null;
  timeMs: number | null;
  remoteIp: string | null;
  timedOut: boolean;
  /** Redirects followed (curl -L), and the host the last one landed on. */
  redirects?: number;
  finalHost?: string | null;
  /** Why no answer came, from curl's exit code: name lookup, refused, timeout, a TLS/certificate failure. */
  error?: "dns" | "refused" | "timeout" | "tls" | null;
}

/** The write-out format httpStatus asks curl for: fields separated by "|" (the IP can be empty). */
export const CURL_WRITE_OUT = "%{http_code}|%{time_total}|%{remote_ip}|%{num_redirects}|%{url_effective}";

/** curl's exit codes that say why there was no answer. */
export function curlError(exitCode: number | null): CurlResult["error"] {
  if (exitCode === 6) return "dns";
  if (exitCode === 7) return "refused";
  if (exitCode === 28) return "timeout";
  if (exitCode !== null && [35, 51, 58, 60].includes(exitCode)) return "tls";
  return null;
}

/**
 * Parses the `-w '%{http_code} %{time_total} %{remote_ip}'` line of `curl -s -o /dev/null`. A status of
 * 000 means no answer: with exit code 28 that is a timeout.
 */
export function parseCurl(output: string, exitCode: number | null): CurlResult {
  const line = output.trim();
  const [code, time, ip, redirects, url] = line.includes("|") ? line.split("|") : line.split(/\s+/);
  const status = code && /^\d{3}$/.test(code) && code !== "000" ? Number(code) : null;
  const seconds = Number(time);
  let finalHost: string | null = null;
  try {
    finalHost = url ? new URL(url).hostname || null : null;
  } catch {
    finalHost = null;
  }
  return {
    status,
    timeMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null,
    remoteIp: ip || null,
    timedOut: exitCode === 28,
    redirects: Number(redirects) || 0,
    finalHost,
    error: status === null ? curlError(exitCode) : null,
  };
}

/** Apple's captive portal check answers exactly this page when there is no portal. */
export function isCaptivePortalSuccess(body: string): boolean {
  return /<TITLE>Success<\/TITLE>/i.test(body) && /<BODY>Success<\/BODY>/i.test(body);
}

/** Parses Cloudflare's `/cdn-cgi/trace` ("key=value" lines). */
export function parseTrace(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of body.split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

/** Parses Team Cymru's DNS answers: origin `"64496 | 203.0.113.0/24 | AT | ripencc | 2004-04-07"`
 * and AS name `"64496 | AT | ripencc | 1997-08-05 | EXAMPLE - Example Telecom GmbH, AT"`. */
export function parseCymruOrigin(txt: string): { asn: string; country: string } | null {
  const first = txt.split("\n").find((l) => l.includes("|"));
  if (!first) return null;
  const cols = first
    .replace(/"/g, "")
    .split("|")
    .map((c) => c.trim());
  const asn = cols[0].split(/\s+/)[0];
  return asn ? { asn, country: cols[2] ?? "" } : null;
}

export function parseCymruAsName(txt: string): string | null {
  const first = txt.split("\n").find((l) => l.includes("|"));
  if (!first) return null;
  const cols = first
    .replace(/"/g, "")
    .split("|")
    .map((c) => c.trim());
  const name = cols[4];
  if (!name) return null;
  // "EXAMPLE - Example Telecom GmbH, AT" → "Example Telecom GmbH"
  return name
    .replace(/,\s*[A-Z]{2}$/, "")
    .replace(/^[A-Z0-9-]+ - /, "")
    .trim();
}

/** `dig +short` output: keeps only addresses (drops CNAME lines). */
export function parseDigShort(output: string): string[] {
  return output
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^[\d.]+$/.test(l) || /^[0-9a-f:]+:[0-9a-f:]*$/i.test(l))
    .sort();
}

/**
 * Parses a full `dig` answer: answered when the server replied at all (NOERROR or NXDOMAIN count), with its
 * ";; Query time: 23 msec". "connection timed out; no servers could be reached" is no answer.
 */
export function parseDigQuery(output: string): { answered: boolean; status: string | null; ms: number | null } {
  const status = output.match(/status: ([A-Z]+)/)?.[1] ?? null;
  const ms = output.match(/Query time: (\d+) msec/);
  const answered = status === "NOERROR" || status === "NXDOMAIN";
  return { answered, status, ms: answered && ms ? Number(ms[1]) : null };
}
