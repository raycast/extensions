import os from "node:os";
import path from "node:path";
import type { Keyboard } from "@raycast/api";

// WB occasionally returns int64 sentinel values (~4.6e18) for unlimited wallet limits / missing prices.
export const MAX_SANE_KOPECKS = 1e15;
export const MAX_SANE_RUBLES = 1e13;

export type WbErrorCode =
  | "ANTIBOT_BLOCKED"
  | "CAPTCHA_REQUIRED"
  | "AUTH_REQUIRED"
  | "AUTH_EXPIRED"
  | "RATE_LIMITED"
  | "COOLDOWN_ACTIVE"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "PARSE_ERROR"
  | "UPSTREAM_ERROR"
  | "NETWORK_ERROR"
  | "TRANSPORT_ERROR"
  | "FORBIDDEN_ORIGIN"
  | "FORBIDDEN_ACTION";

export interface WbErrorOptions {
  status?: number;
  code?: WbErrorCode;
  hint?: string;
  url?: string;
  retryAfterMs?: number;
  details?: unknown;
  cause?: unknown;
}

export class WbError extends Error {
  status?: number;
  code?: WbErrorCode;
  hint?: string;
  url?: string;
  retryAfterMs?: number;
  details?: unknown;

  constructor(message: string, opts?: WbErrorOptions) {
    super(message, opts?.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "WbError";
    this.status = opts?.status;
    this.code = opts?.code;
    this.hint = opts?.hint;
    this.url = opts?.url;
    this.retryAfterMs = opts?.retryAfterMs;
    this.details = opts?.details;
  }
}

export class ParserError extends WbError {
  constructor(message: string, opts?: WbErrorOptions) {
    super(message, { ...opts, code: opts?.code ?? "PARSE_ERROR" });
    this.name = "ParserError";
  }
}

// ---------------------------------------------------------------------------
// Secret Redaction (WB cookies, Bearer JWTs, WBAAS tokens, proxy credentials)
// ---------------------------------------------------------------------------

const WB_SECRET_NAMES = [
  "wbid-sdk-access-token",
  "wbid-sdk-id-token",
  "wbid-sdk-refresh",
  "wbid-sdk-validation-key",
  "wbid-oauth-sdk-access-token",
  "wbx-validation-key",
  "wbx_validation_key",
  "wbid-refresh",
  "wbid-validation-key",
  "x_wbaas_token",
  "x-wbaas-token",
  "wbtokenv3",
  "wildauthnew_v3",
  "wbx__tokendata",
  "wbx__sessionid",
  "session-pow-token",
  "session_pow_token",
  "device_id",
  "deviceid",
  "authorizev3",
  "basketuid",
  "_wbauid",
  "validation_key",
  "validationkey",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "id_token",
  "idtoken",
  "auth_token",
  "authtoken",
  "bearer_token",
  "bearertoken",
  "wbaas_token",
  "wbaastoken",
  "session_token",
  "sessiontoken",
  "x-csrf-token",
  "x-xsrf-token",
  "csrf_token",
  "csrftoken",
  "csrf",
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "set_cookie",
  "password",
  "passwd",
  "secret",
  "private_key",
  "privatekey",
] as const;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const WB_SECRET_ALT = WB_SECRET_NAMES.map(escapeRegExp).join("|");
const SECRET_KEY_RE = new RegExp(`^(?:${WB_SECRET_ALT})$`, "i");
const PROXY_KEY_RE = /^(?:proxy|proxy_?url|https?_?proxy|all_?proxy)$/i;
const COOKIE_HEADER_RE = /((?:set-)?cookie\s*:\s*)[^"\r\n}]+/gi;
const AUTH_HEADER_RE = /((?:proxy-)?authorization\s*:\s*(?:bearer|basic|token)\s+)[^\s\r\n"'\\},]+/gi;
const BEARER_INLINE_RE = /\b(Bearer\s+)([A-Za-z0-9%._~+/=-]{12,})/gi;
const AUTHORIZEV3_HEADER_RE = /((?<![a-z0-9_-])authorizev3\s*:\s*)[^\s\r\n"'\\},]+/gi;
const INLINE_SECRET_PAIR_RE = new RegExp(
  `((?<![a-z0-9_-])(?:\\\\?["'])?(?:${WB_SECRET_ALT})(?:\\\\?["'])?\\s*[:=]\\s*(?:\\\\?["'])?)([^"'\\\\\\s;&,}\\r\\n]+)`,
  "gi",
);
const RAW_JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const PROXY_CREDS_RE = /\b((?:https?|socks[45]h?):\/\/)([^:@/\s]+):([^@/\s]*)@/gi;

export function redactProxyUrl(proxy: string | null | undefined): string | null {
  if (!proxy || typeof proxy !== "string") return null;
  const trimmed = proxy.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      const portPart = parsed.port ? `:${parsed.port}` : "";
      const pathPart = parsed.pathname === "/" ? "" : parsed.pathname;
      return `${parsed.protocol}//${parsed.username ? "<REDACTED>" : ""}:<REDACTED>@${parsed.hostname}${portPart}${pathPart}${parsed.search}`;
    }
    return trimmed;
  } catch {
    return trimmed.replace(PROXY_CREDS_RE, "$1<REDACTED>:<REDACTED>@");
  }
}

/**
 * Scrubs Wildberries session/OAuth/WBAAS secrets, raw JWTs, Bearer/Cookie headers,
 * and proxy credentials from freeform text so credentials never leak in UI or errors.
 */
export function redactSecrets(input: string): string {
  if (!input || typeof input !== "string") return input;
  let out = input;

  out = out.replace(PROXY_CREDS_RE, "$1<REDACTED>:<REDACTED>@");
  out = out.replace(AUTH_HEADER_RE, "$1<REDACTED>");
  out = out.replace(BEARER_INLINE_RE, "$1<REDACTED>");
  out = out.replace(AUTHORIZEV3_HEADER_RE, "$1<REDACTED>");
  out = out.replace(COOKIE_HEADER_RE, "$1<REDACTED>");
  out = out.replace(INLINE_SECRET_PAIR_RE, "$1<REDACTED>");
  out = out.replace(RAW_JWT_RE, "<REDACTED>");

  return out;
}

/** Recursively scrubs secrets inside arbitrary nested objects/arrays while handling cycles safely. */
export function redactValueDeep(val: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof val === "string") return redactSecrets(val);
  if (!val || typeof val !== "object") return val;
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) return val;
  if (seen.has(val)) return "[Circular]";
  seen.add(val);
  if (Array.isArray(val)) {
    return val.map((item) => redactValueDeep(item, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (PROXY_KEY_RE.test(k) && typeof v === "string") {
      out[k] = redactProxyUrl(v);
    } else if (SECRET_KEY_RE.test(k) || SECRET_KEY_RE.test(k.replace(/_/g, "-"))) {
      out[k] = "<REDACTED>";
    } else {
      out[k] = redactValueDeep(v, seen);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Parsing, Price, Date & Lossless JSON Helpers
// ---------------------------------------------------------------------------

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  laquo: "«",
  raquo: "»",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
  reg: "®",
  trade: "™",
  deg: "°",
  plusmn: "±",
  times: "×",
  middot: "·",
  bull: "•",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  bdquo: "„",
  thinsp: " ",
  ensp: " ",
  emsp: " ",
  rub: "₽",
  shy: "",
  zwj: "",
  zwnj: "",
};

const HTML_ENTITY_RE = /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi;
const SPECIAL_SPACE_RE = /[\u00a0\u2002\u2003\u2007\u2009\u202f]/g;
const SOFT_HYPHEN_RE = /\u00ad/g;

/** Decodes named, decimal, and hex HTML entities and normalizes thin/NBSP spaces. */
export function decodeHtmlEntities(input: string | null | undefined): string {
  if (!input || typeof input !== "string") return "";
  const decoded = input.replace(HTML_ENTITY_RE, (entity, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      const cp = Number.parseInt(name.slice(2), 16);
      if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return entity;
        }
      }
      return entity;
    }
    if (name.startsWith("#")) {
      const cp = Number.parseInt(name.slice(1), 10);
      if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return entity;
        }
      }
      return entity;
    }
    const lower = name.toLowerCase();
    return lower in NAMED_HTML_ENTITIES ? NAMED_HTML_ENTITIES[lower] : entity;
  });
  return decoded.replace(SPECIAL_SPACE_RE, " ").replace(SOFT_HYPHEN_RE, "");
}

/** Rounds a finite number cleanly to 2 decimal places (removes float32 noise like `4.8000001907`). */
export function round2(n: number): number;
export function round2(n: number | null | undefined): number | null;
export function round2(n: number | null | undefined): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

/**
 * Converts a Wildberries kopeck integer (e.g. `sizes[0].price.product`, `wbxoofex`, `astro`, `wb-balance`)
 * into rubles rounded to 2 decimal places. Filters out int64 sentinels (`> 1e15`).
 */
export function kopecksToRub(raw: unknown, opts?: { allowZero?: boolean }): number | null {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  const num =
    typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw.trim()) : Number.NaN;
  if (!Number.isFinite(num) || num < 0 || Math.abs(num) > MAX_SANE_KOPECKS) return null;
  if (num === 0 && !opts?.allowZero) return null;
  return Math.round(num) / 100;
}

/** Parses a price already denominated in rubles (numeric or Russian ruble string). */
export function safePriceRub(raw: unknown, opts?: { allowZero?: boolean }): number | null {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || Math.abs(raw) > MAX_SANE_RUBLES) return null;
    if (raw === 0 && !opts?.allowZero) return null;
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw !== "string") return null;

  const cleaned = decodeHtmlEntities(raw).trim();
  if (!cleaned) return null;

  const match = cleaned.match(/(\d+(?:[\s\u00a0\u2009\u202f]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!match) return null;

  const normalized = match[1].replace(/\s+/g, "").replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0 || Math.abs(value) > MAX_SANE_RUBLES) return null;
  if (value === 0 && !opts?.allowZero) return null;
  return Math.round(value * 100) / 100;
}

/** Normalizes Unix timestamps (sec/ms/us/ns), Date objects, or date strings into ISO-8601 UTC strings. */
export function normalizeIsoDate(input: unknown): string | null {
  if (input === null || input === undefined || input === "" || typeof input === "boolean") {
    return null;
  }
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input.toISOString();
  }
  if (typeof input === "bigint") {
    if (input <= 0n) return null;
    let msBig: bigint;
    if (input >= 10n ** 17n) msBig = input / 1_000_000n;
    else if (input >= 10n ** 14n) msBig = input / 1_000n;
    else if (input >= 10n ** 11n) msBig = input;
    else msBig = input * 1_000n;
    const d = new Date(Number(msBig));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0) return null;
    let ms: number;
    if (input >= 1e17) ms = Math.floor(input / 1e6);
    else if (input >= 1e14) ms = Math.floor(input / 1e3);
    else if (input >= 1e11) ms = Math.floor(input);
    else ms = Math.floor(input * 1000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (/^\d{9,20}$/.test(trimmed)) {
      try {
        return normalizeIsoDate(BigInt(trimmed));
      } catch {
        return null;
      }
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
    return trimmed;
  }
  return null;
}

/** Slices a JS string to at most `len` UTF-16 code units without splitting a surrogate pair. */
export function safeSliceUtf16(str: string, len: number): string {
  if (len <= 0) return "";
  if (len >= str.length) return str;
  const code = str.charCodeAt(len - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    return str.slice(0, len - 1);
  }
  return str.slice(0, len);
}

/** Truncates text cleanly with `"…"`, safe against UTF-16 surrogate pairs. */
export function truncateText(text: string | null | undefined, maxLength: number): string {
  const str = typeof text === "string" ? text : "";
  if (maxLength <= 0 || str.length <= maxLength) {
    return str;
  }
  return `${safeSliceUtf16(str, maxLength).trimEnd()}…`;
}

/** Returns a shallow copy omitting `undefined`, `null`, `false`, `""`, and empty `[]`. */
export function omitEmpty<T extends Record<string, unknown>>(obj: T, keepKeys?: Iterable<string>): Partial<T> {
  const keep = keepKeys ? new Set(keepKeys) : null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (keep?.has(k)) {
      out[k] = v;
      continue;
    }
    if (v === null || v === false || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

/** Attaches deduplicated non-empty `warnings` first on a shallow copy, or omits when empty. */
export function withWarningsFirst<T extends object>(payload: T, warnings?: readonly string[]): T {
  const rec = payload as Record<string, unknown>;
  const existing = Array.isArray(rec.warnings)
    ? rec.warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
    : [];
  const added = warnings ? warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0) : [];
  const merged = Array.from(new Set([...added, ...existing]));

  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (k === "warnings") continue;
    rest[k] = v;
  }

  if (merged.length > 0) {
    return { warnings: merged, ...rest } as unknown as T;
  }
  return rest as unknown as T;
}

const JSON_TOKEN_RE = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/** Parses JSON while quoting integers outside JS safe integer range (>53 bits) into strings. */
export function parseLosslessJson<T = unknown>(rawJson: string): T {
  const transformed = rawJson.replace(JSON_TOKEN_RE, (token) => {
    if (token.startsWith('"')) return token;
    if (token.includes(".") || token.includes("e") || token.includes("E")) return token;
    const digitLen = token.startsWith("-") ? token.length - 1 : token.length;
    if (digitLen < 16) return token;
    try {
      const bi = BigInt(token);
      if (bi > MAX_SAFE_BIGINT || bi < MIN_SAFE_BIGINT) {
        return `"${token}"`;
      }
    } catch {
      return token;
    }
    return token;
  });
  return JSON.parse(transformed) as T;
}

// ---------------------------------------------------------------------------
// UI & Markdown Helpers (Windows + macOS safe, zero unordered bullet lists)
// ---------------------------------------------------------------------------

/** Creates a cross-platform Raycast shortcut using Cmd on macOS and Ctrl on Windows. */
export function modShortcut(extraModifiers: ("shift" | "alt")[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  const macModifiers: Keyboard.KeyModifier[] = [
    "cmd",
    ...extraModifiers.map((mod): Keyboard.KeyModifier => (mod === "alt" ? "opt" : mod)),
  ];
  const winModifiers: Keyboard.KeyModifier[] = ["ctrl", ...extraModifiers];

  return {
    macOS: { modifiers: macModifiers, key },
    Windows: { modifiers: winModifiers, key },
  };
}

/** Formats a ruble amount cleanly (e.g. `12 990 ₽`). */
export function formatRub(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "N/A";
  }
  const hasFraction = Math.abs(amount - Math.round(amount)) >= 0.005;
  const formatted = amount.toLocaleString("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  return `${formatted.replace(/,/g, " ")} ₽`;
}

/** Formats a delivery duration in hours into a concise US English estimate. */
export function formatDeliveryHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours) || hours <= 0) {
    return "";
  }
  if (hours < 24) return `~${Math.round(hours)}h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "~1 day" : `~${days} days`;
}

/** Formats a count compactly (e.g. `1.2k`, `340`). */
export function formatCompactCount(count: number | null | undefined): string {
  if (count === null || count === undefined || !Number.isFinite(count)) return "";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(Math.round(count));
}

/** Formats an ISO date string into a concise human-readable US English date. */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** Formats remaining seconds as e.g. `2m 45s` or `38s`. */
export function formatDurationSec(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins <= 0) return `${rem}s`;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

/** Shortens paths under the user's home directory with `~`. */
export function formatShortPath(fullPath: string): string {
  const home = os.homedir();
  if (!home) return fullPath;
  const normalizedHome = path.resolve(home);
  const normalizedTarget = path.resolve(fullPath);

  if (process.platform === "win32") {
    if (normalizedTarget.toLowerCase() === normalizedHome.toLowerCase()) return "~";
    if (normalizedTarget.toLowerCase().startsWith(`${normalizedHome.toLowerCase()}${path.sep}`)) {
      return `~${normalizedTarget.slice(normalizedHome.length)}`;
    }
  } else {
    if (normalizedTarget === normalizedHome) return "~";
    if (normalizedTarget.startsWith(`${normalizedHome}${path.sep}`)) {
      return `~${normalizedTarget.slice(normalizedHome.length)}`;
    }
  }
  return fullPath;
}

/**
 * Escapes dynamic plain text for safe inline Markdown prose.
 * Intentionally leaves `(`, `)`, `[`, `]`, and `-` unescaped so Raycast Windows
 * Markdown does not misparse `\(...\)` or even unpaired `\[` as KaTeX math;
 * breaks accidental `[label](url)` / `![alt](url)` links safely with a zero-width space.
 */
export function escapeMarkdownText(value: string): string {
  return value.replace(/[\\`*_~|<]/g, "\\$&").replace(/\]\(/g, "]\u200B(");
}

/**
 * Sanitizes multi-line live text (e.g. product descriptions or reviews) for Raycast Markdown:
 * replaces leading unordered Markdown bullet markers (including inside blockquotes) with `• `
 * to prevent Raycast Windows bright red bullet dots, and escapes inline Markdown syntax safely.
 */
export function sanitizeMarkdownProse(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => {
      const normalized = line.replace(/^(\s*(?:>\s*)*)[-*+]\s+/, "$1• ");
      return escapeMarkdownText(normalized);
    })
    .join("\n");
}

/**
 * Sanitizes dynamic text for Markdown image alt attributes (`![alt](url)`),
 * stripping brackets and formatting characters so neither image syntax nor
 * KaTeX delimiters can break rendering.
 */
export function escapeMarkdownImageAlt(value: string): string {
  return (
    value
      .replace(/[\r\n]+/g, " ")
      .replace(/[[\]\\`*_~<>|]/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Image"
  );
}

/**
 * Escapes a value for a GFM table cell: collapses newlines to spaces and escapes
 * only pipes preceded by an even number of backslashes.
 */
export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

/** Builds a clean 2-column GFM key-value table (avoids Windows Markdown bullet red-dot bug). */
export function buildKeyValueTable(rows: ReadonlyArray<readonly [string, string]>, headers?: [string, string]): string {
  const filtered = rows.filter(([, val]) => val.trim().length > 0);
  if (filtered.length === 0) return "";
  const [h1, h2] = headers ?? ["Field", "Value"];
  const lines = [
    `| ${escapeMarkdownCell(h1)} | ${escapeMarkdownCell(h2)} |`,
    "| --- | --- |",
    ...filtered.map(([k, v]) => `| **${escapeMarkdownCell(k)}** | ${escapeMarkdownCell(v)} |`),
  ];
  return lines.join("\n");
}

/** Builds a multi-column GFM Markdown table. */
export function buildMarkdownTable(headers: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  if (headers.length === 0 || rows.length === 0) return "";
  const headerLine = `| ${headers.map((h) => escapeMarkdownCell(h)).join(" | ")} |`;
  const dividerLine = `| ${headers.map(() => "---").join(" | ")} |`;
  const bodyLines = rows.map((row) => `| ${headers.map((_, i) => escapeMarkdownCell(row[i] ?? "")).join(" | ")} |`);
  return [headerLine, dividerLine, ...bodyLines].join("\n");
}

/** Wraps arbitrary text in a fenced code block using a fence longer than any inner backtick run. */
export function buildSafeCodeBlock(content: string, language = ""): string {
  const matches = content.match(/`+/g);
  const longestRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}${language}\n${content}\n${fence}`;
}

/** Wraps text in inline code ticks safe against inner backticks. */
export function inlineCode(text: string): string {
  const matches = text.match(/`+/g);
  const longestRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const ticks = "`".repeat(longestRun + 1);
  const needsPadding = text.startsWith("`") || text.endsWith("`");
  return needsPadding ? `${ticks} ${text} ${ticks}` : `${ticks}${text}${ticks}`;
}

/** Extracts clean UI title + message from any thrown error, redacting any embedded secrets. */
export function describeWbError(error: unknown): {
  title: string;
  message: string;
  hint?: string;
  code?: WbErrorCode;
} {
  if (error instanceof WbError) {
    let title = "Wildberries Request Failed";
    switch (error.code) {
      case "ANTIBOT_BLOCKED":
        title = "Wildberries Anti-Bot Challenge";
        break;
      case "CAPTCHA_REQUIRED":
        title = "Wildberries CAPTCHA Required";
        break;
      case "COOLDOWN_ACTIVE":
        title = "Anti-Bot Cooldown Active";
        break;
      case "RATE_LIMITED":
        title = "Wildberries Rate Limit Reached";
        break;
      case "AUTH_REQUIRED":
      case "AUTH_EXPIRED":
        title = "Wildberries Sign-In Required";
        break;
      case "NOT_FOUND":
        title = "Not Found on Wildberries";
        break;
      case "BAD_REQUEST":
        title = "Invalid Input";
        break;
      case "TRANSPORT_ERROR":
        title = "HTTP Transport Error";
        break;
      case "NETWORK_ERROR":
        title = "Network Connection Error";
        break;
      default:
        title = "Wildberries Request Failed";
    }
    return {
      title,
      message: redactSecrets(error.message),
      ...(error.hint ? { hint: redactSecrets(error.hint) } : {}),
      code: error.code,
    };
  }
  const msg = redactSecrets(error instanceof Error ? error.message : String(error));
  return { title: "Wildberries Request Failed", message: msg };
}
