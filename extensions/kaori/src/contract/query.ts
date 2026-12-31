export const MAX_QUERY_LENGTH = 64 as const;

/** Deterministic query normalization for cache keys, fallback lookup, and embedding input. */
export function normalizeQuery(raw: string): string {
  const cleaned = raw
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex -- Normalize ASCII controls in pasted input.
    .replace(/[\x00-\x1f\x7f]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  return [...cleaned].slice(0, MAX_QUERY_LENGTH).join("").trim();
}

// eslint-disable-next-line no-control-regex, no-misleading-character-class -- Reject control and invisible characters individually.
const CONTROL_OBFUSCATION_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u00ad\u034f\p{Cf}]/u;
const SECRET_OR_PII_PATTERNS: readonly RegExp[] = [
  /[\p{L}\p{M}\p{N}._%+-]+@[\p{L}\p{M}\p{N}.-]+\.[\p{L}\p{M}]{2,}/u, // email
  /(?:https?|ftp):\/\/\S+/i, // URL
  /(?<![A-Za-z0-9])(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/i, // OpenAI / Anthropic / Stripe dash keys
  /(?<![A-Za-z0-9])(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{12,}\b/i, // Stripe underscore keys
  /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,})\b/i, // GitHub tokens
  /(?<![A-Za-z0-9])xox[a-z]-[A-Za-z0-9-]{10,}\b/i, // Slack tokens (incl. xoxe-)
  /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}\b/i, // AWS access key IDs
  /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{20,}\b/i, // Google API keys
  /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/i, // JWT
  /(?<!\d)(?:\+\d{1,3}[-.\s]?)?(?:\(\d{2,3}\)[-.\s]?|\d{2,3}[-.\s])\d{3,4}[-.\s]\d{4}(?!\d)|(?<!\d)\d{10,15}(?!\d)/, // phone numbers
];

/**
 * Best-effort filtering before telemetry write, shared cache storage, or external AI calls.
 * Returns null when the query contains secrets/PII, control-char obfuscation, or exceeds 64 chars.
 */
export function scrubTelemetryQuery(raw: string): string | null {
  const nfc = raw.normalize("NFC");
  if (CONTROL_OBFUSCATION_RE.test(nfc)) return null;
  const trimmed = nfc.trim();
  if (!trimmed || [...trimmed].length > MAX_QUERY_LENGTH) return null;
  const collapsed = trimmed.replace(/[\r\n\t]+/g, "");
  if (SECRET_OR_PII_PATTERNS.some((pat) => pat.test(trimmed) || pat.test(collapsed))) return null;
  return normalizeQuery(trimmed) || null;
}

/** Keep the Worker's length check effective even for decomposed text or trailing spaces. */
export function boundedUncacheableQuery(raw: string): string {
  const chars = [...raw.normalize("NFC").trim()];
  return chars.length > MAX_QUERY_LENGTH ? chars.slice(0, MAX_QUERY_LENGTH).join("") + "…" : raw;
}
