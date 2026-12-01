import zlib from "node:zlib";
import type { DecodedRedditSession, DecodedTokenV2, StoredAccountMeta, StoredCookie } from "./types";

const LEGACY_SESSION_RE =
  /^(\d+|t2_[a-z0-9]+),(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?),([a-f0-9]{16,}|[A-Za-z0-9+/_=-]{16,})$/i;

const COOKIE_ATTR_NAMES = new Set([
  "path",
  "domain",
  "expires",
  "max-age",
  "samesite",
  "secure",
  "httponly",
  "priority",
  "partitioned",
]);

function normalizeEpochSeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
}

export function isCookieExpired(cookie: StoredCookie | undefined, nowSec = Date.now() / 1000): boolean {
  return Boolean(cookie?.expires && cookie.expires > 0 && cookie.expires <= nowSec);
}

function normalizeUserId(raw: string | undefined | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return undefined;
  return trimmed.startsWith("t2_") ? trimmed : `t2_${trimmed}`;
}

export function isRedditDomain(domain: string | undefined): boolean {
  if (!domain) return true;
  const clean = domain.trim().toLowerCase().replace(/^\./, "");
  return clean === "reddit.com" || clean.endsWith(".reddit.com");
}

function normalizeDomain(domain: string | undefined): string {
  const clean = (domain || "").trim().toLowerCase();
  return clean || ".reddit.com";
}

function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  if (typeof jwt !== "string") return null;
  const parts = jwt.trim().split(".");
  if (parts.length !== 3) return null;
  try {
    const raw = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Decodes Reddit's `token_v2` JWT cookie without network calls. */
export function decodeTokenV2(jwt: string, nowSec = Date.now() / 1000): DecodedTokenV2 | null {
  const payload = decodeJwtPayload(jwt);
  if (!payload) return null;

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const aid = typeof payload.aid === "string" ? payload.aid : typeof payload.lid === "string" ? payload.lid : "";
  const exp = typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : 0;
  const iat = typeof payload.iat === "number" && Number.isFinite(payload.iat) ? payload.iat : 0;
  const jti = typeof payload.jti === "string" ? payload.jti : "";
  const cid = typeof payload.cid === "string" ? payload.cid : "";

  let scopes: string[] = [];
  if (typeof payload.scp === "string" && payload.scp.length > 0) {
    try {
      const inflated = zlib.inflateSync(Buffer.from(payload.scp, "base64url")).toString("utf8");
      const parsedScopes: unknown = JSON.parse(inflated);
      if (Array.isArray(parsedScopes)) {
        scopes = parsedScopes.map((s) => String(s));
      }
    } catch {
      scopes = [];
    }
  } else if (Array.isArray(payload.scp)) {
    scopes = payload.scp.map((s) => String(s));
  }

  const expiresInSec = exp > 0 ? Math.floor(exp - nowSec) : 0;
  const isLoggedIn = sub === "user";

  return {
    sub,
    aid,
    exp,
    iat,
    jti,
    cid,
    scopes,
    isLoggedIn,
    expiresInSec,
  };
}

/** Decodes Reddit's `reddit_session` cookie (modern JWT or legacy `userid,ISO,hmac` format). */
export function decodeRedditSession(raw: string, nowSec = Date.now() / 1000): DecodedRedditSession | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const payload = decodeJwtPayload(trimmed);
  if (payload) {
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const exp = typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : 0;
    if (!sub && exp <= 0) return null;
    // Reject `token_v2` payloads that have sub="user"/"loid" and scp/cid claims rather than a t2_ user subject
    if ((sub === "user" || sub === "loid") && ("scp" in payload || "cid" in payload || "aid" in payload)) {
      return null;
    }

    const expiresInSec = exp > 0 ? Math.floor(exp - nowSec) : 0;
    return { sub, exp, expiresInSec, format: "jwt" };
  }

  let candidate = trimmed;
  if (candidate.includes("%")) {
    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      // Keep raw string when percent-encoding is malformed.
    }
  }
  const legacyMatch = candidate.match(LEGACY_SESSION_RE);
  if (!legacyMatch) return null;

  const rawId = legacyMatch[1];
  let sub: string;
  if (/^t2_/i.test(rawId)) {
    sub = rawId.toLowerCase();
  } else {
    try {
      sub = `t2_${BigInt(rawId).toString(36)}`;
    } catch {
      return null;
    }
  }
  return { sub, exp: 0, expiresInSec: 0, format: "legacy" };
}

export function extractUserIdFromCookies(cookies: StoredCookie[]): string | undefined {
  const tv2 = cookies.find((c) => c.name === "token_v2")?.value;
  if (tv2) {
    const dec = decodeTokenV2(tv2);
    if (dec?.isLoggedIn && dec.aid) {
      return normalizeUserId(dec.aid);
    }
  }
  const rs = cookies.find((c) => c.name === "reddit_session")?.value;
  if (rs) {
    const dec = decodeRedditSession(rs);
    if (dec?.sub) {
      return normalizeUserId(dec.sub);
    }
  }
  return undefined;
}

export function validateAccountMetaForCookies(
  account: unknown,
  cookies: StoredCookie[],
): StoredAccountMeta | undefined {
  if (!account || typeof account !== "object") return undefined;
  const obj = account as Record<string, unknown>;
  const username = typeof obj.username === "string" ? obj.username.trim() : "";
  if (!username) return undefined;

  const rawUserId =
    typeof obj.userId === "string" ? obj.userId : typeof obj.user_id === "string" ? obj.user_id : undefined;
  const accountUserId = normalizeUserId(rawUserId);
  const cookieUserId = extractUserIdFromCookies(cookies);
  if (!cookieUserId && !cookies.some((c) => c.name === "reddit_session" && !isCookieExpired(c))) {
    return undefined;
  }
  if (cookieUserId && accountUserId && cookieUserId !== accountUserId) {
    return undefined;
  }

  const rawVerified =
    typeof obj.verifiedAt === "string"
      ? obj.verifiedAt.trim()
      : typeof obj.verified_at === "string"
        ? obj.verified_at.trim()
        : "";

  return {
    username,
    ...(accountUserId || cookieUserId ? { userId: accountUserId || cookieUserId } : {}),
    verifiedAt: rawVerified || new Date().toISOString(),
  };
}

export function dedupeCookies(list: StoredCookie[]): StoredCookie[] {
  const byName = new Map<string, StoredCookie>();
  for (const c of list) {
    const name = c.name?.trim();
    const value = c.value?.trim();
    if (!name || !value) continue;
    if (!isRedditDomain(c.domain)) continue;
    const normExpires = normalizeEpochSeconds(c.expires);
    const nextEntry: StoredCookie = {
      name,
      value,
      domain: normalizeDomain(c.domain),
      path: c.path?.trim() || "/",
      secure: c.secure ?? true,
      ...(c.httpOnly !== undefined ? { httpOnly: Boolean(c.httpOnly) } : {}),
      ...(normExpires !== undefined ? { expires: normExpires } : {}),
    };

    if (name === "token_v2") {
      const prev = byName.get(name);
      if (prev) {
        const prevDec = decodeTokenV2(prev.value);
        const nextDec = decodeTokenV2(nextEntry.value);
        if (prevDec?.isLoggedIn && !nextDec?.isLoggedIn) {
          continue;
        }
        if (prevDec?.isLoggedIn && nextDec?.isLoggedIn && prevDec.exp > nextDec.exp) {
          continue;
        }
      }
    }

    byName.set(name, nextEntry);
  }
  return Array.from(byName.values());
}

/**
 * Browser-agnostic parser accepting Reddit cookies or bare tokens from any desktop browser:
 * - Cookie-Editor / EditThisCookie JSON array
 * - JSON bundle (`{"cookies": [...]}`) or key-value JSON object (`{"reddit_session": "...", "token_v2": "..."}`)
 * - Netscape `cookies.txt` (including `#HttpOnly_` lines)
 * - Raw HTTP `Cookie:` header (with or without leading `Cookie:` prefix)
 * - Bare `token_v2` JWT or bare `reddit_session` value
 */
export function parseCookiesAny(input: unknown): StoredCookie[] {
  if (Array.isArray(input)) {
    const out: StoredCookie[] = [];
    for (const item of input) {
      if (!item || typeof item !== "object" || !("name" in item) || !("value" in item)) continue;
      const obj = item as Record<string, unknown>;
      const domain = typeof obj.domain === "string" ? obj.domain : ".reddit.com";
      if (!isRedditDomain(domain)) continue;
      const name = String(obj.name).trim();
      const value = String(obj.value).trim();
      if (!name || !value) continue;
      const expires = normalizeEpochSeconds(obj.expirationDate ?? obj.expiry ?? obj.expires);
      out.push({
        name,
        value,
        domain: normalizeDomain(domain),
        path: typeof obj.path === "string" && obj.path.trim() ? obj.path.trim() : "/",
        secure: obj.secure !== undefined ? Boolean(obj.secure) : true,
        ...(obj.httpOnly !== undefined ? { httpOnly: Boolean(obj.httpOnly) } : {}),
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    return dedupeCookies(out);
  }

  if (input && typeof input === "object") {
    const obj = input as Record<string, unknown>;
    if ("cookies" in obj && (Array.isArray(obj.cookies) || (obj.cookies && typeof obj.cookies === "object"))) {
      return parseCookiesAny(obj.cookies);
    }
    const out: StoredCookie[] = [];
    for (const [k, v] of Object.entries(obj)) {
      const name = k.trim();
      if (!name || v === undefined || v === null || typeof v === "object") continue;
      const value = String(v).trim();
      if (!value) continue;
      out.push({
        name,
        value,
        domain: ".reddit.com",
        path: "/",
        secure: true,
      });
    }
    return dedupeCookies(out);
  }

  if (typeof input !== "string") {
    throw new Error(`Unsupported cookie input type: ${typeof input}`);
  }

  let text = input.trim();
  if (!text) return [];

  if (text.startsWith("{") || text.startsWith("[")) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new Error(
        "Invalid JSON cookie input. Paste valid Cookie-Editor JSON, Netscape cookies.txt, or a Cookie header.",
      );
    }
    return parseCookiesAny(parsedJson);
  }

  // Netscape cookies.txt (7 tab-separated columns)
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.some((l) => l.includes("\t"))) {
    const out: StoredCookie[] = [];
    let sawNetscapeRow = false;
    for (const ln of lines) {
      if (ln.startsWith("#") && !ln.startsWith("#HttpOnly_")) continue;
      const httpOnly = ln.startsWith("#HttpOnly_");
      const parts = ln.replace(/^#HttpOnly_/, "").split("\t");
      if (parts.length < 7) continue;
      sawNetscapeRow = true;
      const [domain, _flag, cpath, secureStr, expStr, name, ...rest] = parts;
      void _flag;
      const value = rest.join("\t").trim();
      if (!isRedditDomain(domain)) continue;
      if (!name.trim() || !value) continue;
      const expires = normalizeEpochSeconds(expStr);
      out.push({
        name: name.trim(),
        value,
        domain: normalizeDomain(domain),
        path: cpath.trim() || "/",
        secure: secureStr.trim().toUpperCase() === "TRUE",
        ...(httpOnly ? { httpOnly: true } : {}),
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    if (sawNetscapeRow) return dedupeCookies(out);
  }

  // Bare single-token convenience (Bearer <jwt>, raw token_v2 JWT, or raw reddit_session value)
  if (!text.includes(";") && !text.includes("\n")) {
    const strippedBearer = text.replace(/^bearer\s+/i, "").trim();
    if (!strippedBearer.includes("=") || LEGACY_SESSION_RE.test(strippedBearer)) {
      const decTv2 = decodeTokenV2(strippedBearer);
      if (decTv2 && (decTv2.isLoggedIn || decTv2.sub === "loid" || decTv2.scopes.length > 0)) {
        return [
          {
            name: "token_v2",
            value: strippedBearer,
            domain: ".reddit.com",
            path: "/",
            secure: true,
            httpOnly: true,
            ...(decTv2.exp > 0 ? { expires: decTv2.exp } : {}),
          },
        ];
      }
      const decRs = decodeRedditSession(strippedBearer);
      if (decRs) {
        return [
          {
            name: "reddit_session",
            value: strippedBearer,
            domain: ".reddit.com",
            path: "/",
            secure: true,
            httpOnly: true,
            ...(decRs.exp > 0 ? { expires: decRs.exp } : {}),
          },
        ];
      }
    }
  }

  // Raw HTTP Cookie header (tolerating optional leading `Cookie:` prefix)
  if (/^cookie\s*:/i.test(text)) {
    text = text.slice(text.indexOf(":") + 1).trim();
  }
  const out: StoredCookie[] = [];
  for (const chunk of text.split(";")) {
    const eq = chunk.indexOf("=");
    if (eq <= 0) continue;
    const name = chunk.slice(0, eq).trim();
    const value = chunk.slice(eq + 1).trim();
    if (!name || !value || COOKIE_ATTR_NAMES.has(name.toLowerCase())) continue;
    out.push({
      name,
      value,
      domain: ".reddit.com",
      path: "/",
      secure: true,
    });
  }
  return dedupeCookies(out);
}

/** Checks whether parsed cookies contain at least one usable Reddit auth credential. */
export function hasUsableAuthCookies(cookies: StoredCookie[], nowSec = Date.now() / 1000): boolean {
  const rs = cookies.find((c) => c.name === "reddit_session");
  if (rs && !isCookieExpired(rs, nowSec)) {
    const decRs = decodeRedditSession(rs.value, nowSec);
    if (!decRs || decRs.format === "legacy" || decRs.exp === 0 || decRs.expiresInSec > 0) {
      return true;
    }
  }
  const tv2 = cookies.find((c) => c.name === "token_v2");
  if (tv2) {
    const decTv2 = decodeTokenV2(tv2.value, nowSec);
    if (decTv2?.isLoggedIn && (decTv2.exp === 0 || decTv2.expiresInSec > 0)) {
      return true;
    }
  }
  return false;
}

/**
 * Redacts Bearer tokens, Reddit session/CSRF cookies, Cookie headers, modhashes, and raw JWTs
 * from error messages or diagnostic strings so credentials never leak into UI or logs.
 */
export function redactSecrets(text: string): string {
  if (!text) return text;
  return text
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]")
    .replace(/\b((?:set-)?cookie|x-modhash)\s*:\s*[^"\r\n}]+/gi, "$1: [REDACTED]")
    .replace(/\b(reddit_session|token_v2|csrf_token|session_tracker|modhash|uh)\s*=\s*[^;\s"',}\]]+/gi, "$1=[REDACTED]")
    .replace(
      /"(reddit_session|token_v2|csrf_token|session_tracker|authorization|modhash)"\s*:\s*"[^"]+"/gi,
      '"$1":"[REDACTED]"',
    )
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_JWT]");
}
