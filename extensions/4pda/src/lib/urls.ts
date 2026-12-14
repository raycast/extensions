import { FourPdaError } from "./errors";

export const SITE_ORIGIN = "https://4pda.to";
export const FORUM_BASE = "https://4pda.to/forum/index.php";

/** Hostnames that are allowed to receive 4PDA auth cookies and Referer headers. */
export function isCookieHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "4pda.to" || h.endsWith(".4pda.to");
}

/** Hostnames allowed for 4PDA media/CDN assets. */
export function isAllowedImageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "4pda.to" || h.endsWith(".4pda.to") || h.endsWith(".4pda.ws");
}

/**
 * Normalizes any relative, protocol-relative, or legacy 4pda.ru URL into an absolute https://4pda.to/... URL.
 * Preserves legitimate CDN subdomains (e.g. cs14b2f.4pda.ws, appbk.4pda.to).
 */
export function absolutizeUrl(input: string, base: string = FORUM_BASE): string {
  const raw = input.trim();
  if (!raw) return SITE_ORIGIN + "/";

  let resolved: URL;
  if (raw.startsWith("//")) {
    resolved = new URL("https:" + raw);
  } else if (/^https?:\/\//i.test(raw)) {
    resolved = new URL(raw);
  } else if (raw.startsWith("?")) {
    resolved = new URL(FORUM_BASE + raw);
  } else {
    resolved = new URL(raw, base);
  }

  const host = resolved.hostname.toLowerCase();
  if (host === "4pda.ru" || host === "www.4pda.ru" || host === "www.4pda.to") {
    resolved.hostname = "4pda.to";
    resolved.protocol = "https:";
  } else if (host === "4pda.to" || host.endsWith(".4pda.to") || host.endsWith(".4pda.ws")) {
    resolved.protocol = "https:";
  }
  return resolved.toString();
}

function parsePositiveInt(val: string | number): number | null {
  if (typeof val === "number") {
    return Number.isInteger(val) && val > 0 ? val : null;
  }
  const s = val.trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function extractForumId(ref: string | number): number {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return direct;
  const s = String(ref).trim();
  const m = s.match(/[?&](?:showforum|f)=(\d+)/i);
  if (m) return Number(m[1]);
  throw new FourPdaError(`Invalid forum reference: "${ref}". Provide a numeric forum ID or 4pda.to showforum URL.`, {
    code: "INVALID_REF",
  });
}

export interface ParsedTopicRef {
  topic_id: number;
  post_id?: number;
  st?: number;
}

export function parseTopicRef(ref: string | number): ParsedTopicRef {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return { topic_id: direct };
  const s = String(ref).trim();
  const tm = s.match(/[?&](?:showtopic|t)=(\d+)/i);
  if (!tm) {
    throw new FourPdaError(`Invalid topic reference: "${ref}". Provide a numeric topic ID or 4pda.to showtopic URL.`, {
      code: "INVALID_REF",
    });
  }
  const out: ParsedTopicRef = { topic_id: Number(tm[1]) };
  const pm = s.match(/[?&](?:p|pid)=(\d+)/i) || s.match(/#entry(\d+)/i);
  if (pm) out.post_id = Number(pm[1]);
  const sm = s.match(/[?&]st=(\d+)/i);
  if (sm) out.st = Number(sm[1]);
  return out;
}

export function extractTopicId(ref: string | number): number {
  return parseTopicRef(ref).topic_id;
}

export interface ParsedPostRef {
  post_id: number;
  topic_id?: number;
}

export function parsePostRef(ref: string | number): ParsedPostRef {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return { post_id: direct };
  const s = String(ref).trim();
  const pm = s.match(/[?&](?:p|pid)=(\d+)/i) || s.match(/#entry(\d+)/i);
  if (!pm) {
    throw new FourPdaError(`Invalid post reference: "${ref}". Provide a numeric post ID or 4pda.to post URL.`, {
      code: "INVALID_REF",
    });
  }
  const out: ParsedPostRef = { post_id: Number(pm[1]) };
  const tm = s.match(/[?&](?:showtopic|t)=(\d+)/i);
  if (tm) out.topic_id = Number(tm[1]);
  return out;
}

export function extractPostId(ref: string | number): number {
  return parsePostRef(ref).post_id;
}

export function extractUserId(ref: string | number): number {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return direct;
  const s = String(ref).trim();
  const m = s.match(/[?&](?:showuser|mid|username-id|author_id)=(\d+)/i);
  if (m) return Number(m[1]);
  throw new FourPdaError(`Invalid user reference: "${ref}". Provide a numeric user ID or 4pda.to showuser URL.`, {
    code: "INVALID_REF",
  });
}

export interface ParsedQmsRef {
  member_id?: number;
  thread_id?: number;
}

export function parseQmsRef(ref: string | number): ParsedQmsRef {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return { thread_id: direct };
  const s = String(ref).trim();
  const out: ParsedQmsRef = {};
  const mm = s.match(/[?&]mid=(\d+)/i);
  if (mm) out.member_id = Number(mm[1]);
  const tm = s.match(/[?&]t=(\d+)/i);
  if (tm) out.thread_id = Number(tm[1]);
  if (!out.member_id && !out.thread_id) {
    throw new FourPdaError(`Invalid QMS reference: "${ref}". Provide a numeric thread ID or act=qms URL.`, {
      code: "INVALID_REF",
    });
  }
  return out;
}

export function normalizeArticleUrl(ref: string | number): { url: string; article_id?: number } {
  const direct = parsePositiveInt(ref);
  if (direct !== null) {
    return { url: `${SITE_ORIGIN}/index.php?p=${direct}`, article_id: direct };
  }
  const s = String(ref).trim();
  const abs = absolutizeUrl(s, SITE_ORIGIN + "/");
  const u = new URL(abs);
  if (u.hostname.toLowerCase() !== "4pda.to") {
    throw new FourPdaError(`Article URL must be on 4pda.to: "${ref}"`, { code: "INVALID_URL" });
  }
  const m = abs.match(/\/\d{4}\/\d{2}\/\d{2}\/(\d+)(?:\/|$)/) || abs.match(/[?&]p=(\d+)/i);
  return { url: abs, article_id: m ? Number(m[1]) : undefined };
}

const DANGEROUS_SCHEME_RE = /^(?:javascript|data|file|ftp|vbscript|mailto|about|blob):/i;

export function normalizeDevDbRef(ref: string): { slug: string; url: string } {
  const s = ref.trim();
  if (!s) throw new FourPdaError("DevDB device slug or URL cannot be empty.", { code: "INVALID_REF" });
  if (DANGEROUS_SCHEME_RE.test(s) || s.includes("\\")) {
    throw new FourPdaError(`Invalid DevDB reference: "${ref}"`, { code: "INVALID_REF" });
  }
  if (/^https?:\/\//i.test(s) || s.startsWith("//") || s.startsWith("/devdb/")) {
    let abs: string;
    try {
      abs = absolutizeUrl(s, SITE_ORIGIN + "/");
    } catch {
      throw new FourPdaError(`Invalid DevDB URL: "${ref}"`, { code: "INVALID_REF" });
    }
    const u = new URL(abs);
    if (u.protocol !== "https:" || u.hostname.toLowerCase() !== "4pda.to" || !u.pathname.startsWith("/devdb/")) {
      throw new FourPdaError(`Invalid DevDB URL: "${ref}"`, { code: "INVALID_REF" });
    }
    const slug = u.pathname.replace(/^\/devdb\//, "").replace(/\/+$/, "");
    if (!slug || slug.includes("..") || slug.includes("/") || !/^[a-z0-9_.:-]+$/i.test(slug)) {
      throw new FourPdaError(`Invalid DevDB slug in URL: "${ref}"`, { code: "INVALID_REF" });
    }
    return { slug, url: `${SITE_ORIGIN}/devdb/${slug}` };
  }
  const slug = s.replace(/^\/+|\/+$/g, "");
  if (!slug || slug.includes("..") || slug.includes("/") || !/^[a-z0-9_.:-]+$/i.test(slug)) {
    throw new FourPdaError(`Invalid DevDB device slug: "${ref}".`, { code: "INVALID_REF" });
  }
  return { slug, url: `${SITE_ORIGIN}/devdb/${slug}` };
}

export function buildForumPageUrl(
  forumId: number,
  page = 1,
  opts?: { sort_key?: string; sort_by?: string; prune_day?: number },
): string {
  const p = Math.max(1, Math.floor(page));
  const st = (p - 1) * 30;
  const params = new URLSearchParams();
  params.set("showforum", String(forumId));
  if (opts?.sort_key) params.set("sort_key", opts.sort_key);
  if (opts?.sort_by) params.set("sort_by", opts.sort_by);
  if (opts?.prune_day !== undefined) params.set("prune_day", String(opts.prune_day));
  if (st > 0) params.set("st", String(st));
  return `${FORUM_BASE}?${params.toString()}`;
}

export function buildTopicPageUrl(topicId: number, page = 1, extra?: { mode?: "show" }): string {
  const p = Math.max(1, Math.floor(page));
  const st = (p - 1) * 20;
  let url = `${FORUM_BASE}?showtopic=${topicId}`;
  if (extra?.mode === "show") url += "&mode=show";
  if (st > 0) url += `&st=${st}`;
  return url;
}

export function buildNewsFeedUrl(categoryOrTag?: string, page = 1): string {
  const p = Math.max(1, Math.floor(page));
  const raw = (categoryOrTag || "").trim();
  let basePath = "/";
  if (raw) {
    if (DANGEROUS_SCHEME_RE.test(raw) || raw.includes("\\") || /(?:^|\/)\.\.(?:\/|$)/.test(raw)) {
      throw new FourPdaError(`Invalid news category or URL: "${raw}"`, { code: "INVALID_URL" });
    }
    if (/^https?:\/\//i.test(raw) || raw.startsWith("//")) {
      let abs: string;
      try {
        abs = absolutizeUrl(raw, SITE_ORIGIN + "/");
      } catch {
        throw new FourPdaError(`Invalid news feed URL: "${raw}"`, { code: "INVALID_URL" });
      }
      const u = new URL(abs);
      if (u.protocol !== "https:" || u.hostname.toLowerCase() !== "4pda.to") {
        throw new FourPdaError(`News feed URL must be on 4pda.to: "${raw}"`, { code: "INVALID_URL" });
      }
      basePath = u.pathname.replace(/\/page\/\d+\/?$/, "/");
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
      throw new FourPdaError(`Unsupported URI scheme in news category: "${raw}"`, { code: "INVALID_URL" });
    } else {
      const clean = raw.replace(/^\/+|\/+$/g, "");
      if (clean && clean !== "home" && clean !== "all") {
        if (!/^[a-z0-9/_-]+$/i.test(clean)) {
          throw new FourPdaError(`Invalid news category path: "${raw}"`, { code: "INVALID_URL" });
        }
        basePath = `/${clean}/`;
      }
    }
  }
  if (!basePath.endsWith("/")) basePath += "/";
  return p > 1 ? `${SITE_ORIGIN}${basePath}page/${p}/` : `${SITE_ORIGIN}${basePath}`;
}

export interface DateParseOptions {
  nowMs?: number;
  defaultTz?: "msk" | "utc";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtcPartsIso(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}Z`
  );
}

function formatMskPartsIso(ms: number): string {
  const mskOffsetMs = 3 * 3600 * 1000;
  const d = new Date(ms + mskOffsetMs);
  return (
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}+03:00`
  );
}

export function parseRussianDateMs(raw: string, optsOrNow: number | DateParseOptions = Date.now()): number | null {
  const s = raw.trim();
  if (!s) return null;

  const nowMs = typeof optsOrNow === "number" ? optsOrNow : (optsOrNow.nowMs ?? Date.now());
  const defaultTz = typeof optsOrNow === "number" ? "msk" : (optsOrNow.defaultTz ?? "msk");
  const tzSuffix = defaultTz === "utc" ? "Z" : "+03:00";
  const tzOffsetMs = defaultTz === "utc" ? 0 : 3 * 3600 * 1000;
  const mskOffsetMs = 3 * 3600 * 1000;

  const iso = s.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?(Z|[+-]\d{2}:?\d{2})?$/i,
  );
  if (iso) {
    const [, yyyy, mo, dd, hhRaw, mmRaw, ssRaw, fracRaw, tzRaw] = iso;
    const hh = hhRaw ? pad2(Number(hhRaw)) : "00";
    const mm = mmRaw ? pad2(Number(mmRaw)) : "00";
    const ss = ssRaw ? pad2(Number(ssRaw)) : "00";
    const frac = fracRaw ? "." + fracRaw.slice(0, 3) : "";
    let tz = tzRaw ? tzRaw.toUpperCase() : tzSuffix;
    if (/^[+-]\d{4}$/.test(tz)) {
      tz = tz.slice(0, 3) + ":" + tz.slice(3);
    }
    const normalized = `${yyyy}-${mo}-${dd}T${hh}:${mm}:${ss}${frac}${tz}`;
    const t = Date.parse(normalized);
    return Number.isNaN(t) ? null : t;
  }

  const nowMsk = new Date(nowMs + mskOffsetMs);
  const rel = s.match(/^(сегодня|вчера)(?:\s*,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/i);
  if (rel) {
    const isYesterday = rel[1].toLowerCase() === "вчера";
    const hh = rel[2] ? Number(rel[2]) : 0;
    const mm = rel[3] ? Number(rel[3]) : 0;
    const ss = rel[4] ? Number(rel[4]) : 0;
    return (
      Date.UTC(nowMsk.getUTCFullYear(), nowMsk.getUTCMonth(), nowMsk.getUTCDate() - (isYesterday ? 1 : 0), hh, mm, ss) -
      mskOffsetMs
    );
  }

  const dmy = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mo = Number(dmy[2]);
    let yyyy = Number(dmy[3]);
    if (yyyy < 100) yyyy += 2000;
    const hh = dmy[4] ? Number(dmy[4]) : 0;
    const mm = dmy[5] ? Number(dmy[5]) : 0;
    const ss = dmy[6] ? Number(dmy[6]) : 0;
    if (mo < 1 || mo > 12 || dd < 1 || dd > 31) return null;
    return Date.UTC(yyyy, mo - 1, dd, hh, mm, ss) - tzOffsetMs;
  }

  return null;
}

export function formatDateIso(
  raw: string,
  opts?: { defaultTz?: "msk" | "utc"; dateOnly?: boolean; nowMs?: number },
): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;

  const defaultTz = opts?.defaultTz ?? "msk";
  const nowMs = opts?.nowMs ?? Date.now();
  const hasTime = /\d{1,2}:\d{2}/.test(s);

  if (opts?.dateOnly || !hasTime) {
    const isoDate = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
    if (isoDate) return `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`;

    const dmy = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:$|[,\s])/);
    if (dmy) {
      const dd = Number(dmy[1]);
      const mo = Number(dmy[2]);
      let yyyy = Number(dmy[3]);
      if (yyyy < 100) yyyy += 2000;
      if (mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31) {
        return `${yyyy}-${pad2(mo)}-${pad2(dd)}`;
      }
      return undefined;
    }

    const rel = s.match(/^(сегодня|вчера)(?:$|[,\s])/i);
    if (rel) {
      const mskOffsetMs = 3 * 3600 * 1000;
      const d = new Date(nowMs + mskOffsetMs);
      if (rel[1].toLowerCase() === "вчера") {
        d.setUTCDate(d.getUTCDate() - 1);
      }
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }

    return undefined;
  }

  const ms = parseRussianDateMs(s, { nowMs, defaultTz });
  if (ms === null) return undefined;

  const hasUtcExplicit = /(?:Z|[+-]00:?00)$/i.test(s);
  if (hasUtcExplicit || defaultTz === "utc") {
    return formatUtcPartsIso(ms);
  }
  return formatMskPartsIso(ms);
}
