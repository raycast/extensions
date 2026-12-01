export const REDDIT_WWW = "https://www.reddit.com";
export const REDDIT_OAUTH = "https://oauth.reddit.com";

export type ThingPrefix = "t1" | "t2" | "t3" | "t4" | "t5" | "t6";

export interface PostRef {
  id: string;
  fullname: string;
  subreddit?: string;
  commentId?: string;
}

export interface CommentRef {
  id: string;
  fullname: string;
  postId?: string;
  subreddit?: string;
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  ldquo: "\u201C",
  rdquo: "\u201D",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  middot: "\u00B7",
  bull: "\u2022",
  copy: "\u00A9",
  reg: "\u00AE",
  trade: "\u2122",
  deg: "\u00B0",
  times: "\u00D7",
  divide: "\u00F7",
  plusmn: "\u00B1",
  laquo: "\u00AB",
  raquo: "\u00BB",
  euro: "\u20AC",
  pound: "\u00A3",
  yen: "\u00A5",
  cent: "\u00A2",
  sect: "\u00A7",
  para: "\u00B6",
  frac12: "\u00BD",
  frac14: "\u00BC",
  frac34: "\u00BE",
  rarr: "\u2192",
  larr: "\u2190",
  uarr: "\u2191",
  darr: "\u2193",
  thinsp: "\u2009",
  ensp: "\u2002",
  emsp: "\u2003",
  shy: "",
  eacute: "\u00E9",
  Eacute: "\u00C9",
  aacute: "\u00E1",
  Aacute: "\u00C1",
  iacute: "\u00ED",
  Iacute: "\u00CD",
  oacute: "\u00F3",
  Oacute: "\u00D3",
  uacute: "\u00FA",
  Uacute: "\u00DA",
  egrave: "\u00E8",
  Egrave: "\u00C8",
  agrave: "\u00E0",
  Agrave: "\u00C0",
  ccedil: "\u00E7",
  Ccedil: "\u00C7",
  ntilde: "\u00F1",
  Ntilde: "\u00D1",
  uuml: "\u00FC",
  Uuml: "\u00DC",
  ouml: "\u00F6",
  Ouml: "\u00D6",
  auml: "\u00E4",
  Auml: "\u00C4",
  szlig: "\u00DF",
};

const BASE36_ID_RE = /^[a-z0-9]{1,15}$/i;
const SUBREDDIT_SEGMENT_RE = /^(?:u_[A-Za-z0-9_-]{1,30}|[A-Za-z0-9_]{1,50})$/;
const USERNAME_RE = /^[A-Za-z0-9_-]{1,30}$/;
const FULLNAME_RE = /^(t[1-6])_([a-z0-9]{1,15})$/i;
const SHARE_PATH_RE = /^\/(?:r\/[A-Za-z0-9_]{1,50}|(?:u|user)\/[A-Za-z0-9_-]{1,30})\/s\/[A-Za-z0-9]+\/?$/i;

/** Decodes common HTML5 named and numeric entities in a single pass. */
export function decodeHtmlEntities(str: string): string {
  if (!str || !str.includes("&")) return str;
  return str.replace(
    /&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]+));/g,
    (match, dec?: string, hex?: string, named?: string) => {
      if (dec) {
        const cp = Number.parseInt(dec, 10);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      }
      if (hex) {
        const cp = Number.parseInt(hex, 16);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      }
      if (named) {
        return NAMED_HTML_ENTITIES[named] ?? NAMED_HTML_ENTITIES[named.toLowerCase()] ?? match;
      }
      return match;
    },
  );
}

/** Converts a relative Reddit path to an absolute https://www.reddit.com URL. */
export function absolutizeRedditUrl(href: string | null | undefined): string {
  if (!href) return "";
  const s = decodeHtmlEntities(href).trim();
  if (!s) return "";
  if (s.startsWith("//")) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("/")) return `${REDDIT_WWW}${s}`;
  return `${REDDIT_WWW}/${s}`;
}

function tryParseUrl(raw: string): URL | null {
  try {
    if (/^https?:\/\//i.test(raw)) return new URL(raw);
    if (/^(?:(?:www|old|new|np|m|sh|oauth)\.)?reddit\.com\//i.test(raw) || /^redd\.it\//i.test(raw)) {
      return new URL(`https://${raw}`);
    }
    if (raw.startsWith("/")) return new URL(raw, REDDIT_WWW);
    return null;
  } catch {
    return null;
  }
}

function stripJsonExt(seg: string): string {
  return seg.replace(/\.json$/i, "");
}

export function isRedditHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "reddit.com" || h.endsWith(".reddit.com") || h === "redd.it";
}

export function isRedditShareUrl(input: string): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const candidate = /^(?:r|u|user)\//i.test(raw) ? `/${raw}` : raw;
  const parsed = tryParseUrl(candidate);
  if (!parsed || !isRedditHost(parsed.hostname)) return false;
  return SHARE_PATH_RE.test(parsed.pathname);
}

function canonicalizeRedditPath(raw: string): string | null {
  const trimmed = decodeHtmlEntities(raw || "").trim();
  if (!trimmed) return null;
  const parsed = tryParseUrl(trimmed);
  if (!parsed || !isRedditHost(parsed.hostname)) return null;
  if (parsed.hostname.toLowerCase() === "redd.it") return null;
  let pathname = parsed.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Keep raw pathname if percent-encoding is malformed.
  }
  pathname = pathname.replace(/\/+$/, "").toLowerCase();
  return pathname || "/";
}

export function urlsReferToSameRedditPath(url: string, permalink: string): boolean {
  if (!url || !permalink) return false;
  const a = canonicalizeRedditPath(url);
  const b = canonicalizeRedditPath(permalink);
  if (!a || !b) return false;
  return a === b;
}

export function encodeSubredditPath(sub: string): string {
  return sub
    .split("+")
    .map((seg) => encodeURIComponent(seg))
    .join("+");
}

export function normalizeSubreddit(input: string, opts?: { allowMulti?: boolean }): string {
  const raw = input.trim();
  if (!raw) throw new Error("Subreddit name cannot be empty.");
  const allowMulti = opts?.allowMulti ?? true;

  let candidate = raw;
  const parsed = tryParseUrl(raw);
  if (parsed) {
    if (!isRedditHost(parsed.hostname)) {
      throw new Error(`Not a Reddit URL: "${input}"`);
    }
    const parts = parsed.pathname.split("/").filter(Boolean).map(stripJsonExt);
    if (parts[0]?.toLowerCase() === "r" && parts[1]) {
      candidate = decodeURIComponent(parts[1]);
    } else if ((parts[0]?.toLowerCase() === "user" || parts[0]?.toLowerCase() === "u") && parts[1]) {
      candidate = `u_${decodeURIComponent(parts[1])}`;
    } else {
      throw new Error(`Could not extract subreddit from URL: "${input}"`);
    }
  } else {
    const trimmedSlash = candidate.replace(/^\/+/, "");
    if (/^(?:user|u)\//i.test(trimmedSlash)) {
      const userPart = trimmedSlash
        .replace(/^(?:user|u)\//i, "")
        .split(/[/?#]/)[0]
        .trim();
      candidate = userPart ? `u_${stripJsonExt(userPart)}` : "";
    } else {
      candidate = stripJsonExt(trimmedSlash.replace(/^r\//i, "").split(/[/?#]/)[0].trim());
    }
  }

  const segments = candidate.split("+").filter(Boolean);
  if (segments.length === 0 || candidate.startsWith("+") || candidate.endsWith("+") || candidate.includes("++")) {
    throw new Error(`Invalid subreddit name: "${input}"`);
  }
  if (!allowMulti && segments.length > 1) {
    throw new Error(`Multi-subreddit "${input}" is not supported here; enter a single subreddit name.`);
  }
  for (const seg of segments) {
    if (!SUBREDDIT_SEGMENT_RE.test(seg)) {
      throw new Error(`Invalid subreddit name: "${input}"`);
    }
  }
  return segments.join("+");
}

export function normalizeUsername(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error("Username cannot be empty.");

  let candidate = raw;
  const parsed = tryParseUrl(raw);
  if (parsed) {
    if (!isRedditHost(parsed.hostname)) {
      throw new Error(`Not a Reddit URL: "${input}"`);
    }
    const parts = parsed.pathname.split("/").filter(Boolean).map(stripJsonExt);
    if ((parts[0]?.toLowerCase() === "user" || parts[0]?.toLowerCase() === "u") && parts[1]) {
      candidate = decodeURIComponent(parts[1]);
    } else {
      throw new Error(`Could not extract username from URL: "${input}"`);
    }
  } else {
    candidate = stripJsonExt(
      candidate
        .replace(/^\/+/, "")
        .replace(/^(?:user|u)\//i, "")
        .replace(/^@+/, "")
        .split(/[/?#]/)[0]
        .trim(),
    );
  }

  if (!USERNAME_RE.test(candidate)) {
    throw new Error(`Invalid Reddit username: "${input}"`);
  }
  return candidate;
}

export function parsePostRef(input: string): PostRef {
  const raw = input.trim();
  if (!raw) throw new Error("Post reference cannot be empty.");

  const fnMatch = raw.match(/^t3_([a-z0-9]{1,15})$/i);
  if (fnMatch) {
    const id = fnMatch[1].toLowerCase();
    return { id, fullname: `t3_${id}` };
  }

  if (BASE36_ID_RE.test(raw) && !/^t[1-6]_/i.test(raw)) {
    const id = raw.toLowerCase();
    return { id, fullname: `t3_${id}` };
  }

  const parsed = tryParseUrl(/^(?:r|u|user|comments|gallery)\//i.test(raw) ? `/${raw}` : raw);
  if (!parsed || !isRedditHost(parsed.hostname)) {
    throw new Error(`Invalid Reddit post ID or URL: "${input}"`);
  }

  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split("/").filter(Boolean).map(stripJsonExt);

  if (host === "redd.it") {
    const id = parts[0]?.toLowerCase();
    if (id && BASE36_ID_RE.test(id)) {
      return { id, fullname: `t3_${id}` };
    }
    throw new Error(`Invalid redd.it post URL: "${input}"`);
  }

  if (
    (parts[0]?.toLowerCase() === "r" || parts[0]?.toLowerCase() === "u" || parts[0]?.toLowerCase() === "user") &&
    parts[2]?.toLowerCase() === "s"
  ) {
    throw new Error(`Reddit share link must be resolved before parsing: "${input}"`);
  }

  if (parts[0]?.toLowerCase() === "gallery" && parts[1] && BASE36_ID_RE.test(parts[1])) {
    const id = parts[1].toLowerCase();
    return { id, fullname: `t3_${id}` };
  }

  let subreddit: string | undefined;
  let commentsIdx = -1;

  if (parts[0]?.toLowerCase() === "r" && parts[2]?.toLowerCase() === "comments") {
    subreddit = decodeURIComponent(parts[1]);
    commentsIdx = 2;
  } else if (
    (parts[0]?.toLowerCase() === "user" || parts[0]?.toLowerCase() === "u") &&
    parts[2]?.toLowerCase() === "comments"
  ) {
    subreddit = `u_${decodeURIComponent(parts[1])}`;
    commentsIdx = 2;
  } else if (parts[0]?.toLowerCase() === "comments") {
    commentsIdx = 0;
  }

  if (commentsIdx === -1) {
    throw new Error(`Could not extract Reddit post ID from URL: "${input}"`);
  }

  const rawPostId = parts[commentsIdx + 1];
  if (!rawPostId) {
    throw new Error(`Missing post ID in Reddit URL: "${input}"`);
  }
  const cleanPostId = rawPostId.replace(/^t3_/i, "").toLowerCase();
  if (!BASE36_ID_RE.test(cleanPostId)) {
    throw new Error(`Invalid post ID "${rawPostId}" in URL: "${input}"`);
  }

  let commentId: string | undefined;
  const segAfterSlug = parts[commentsIdx + 3];
  if (segAfterSlug) {
    const cleanCid = segAfterSlug.replace(/^t1_/i, "").toLowerCase();
    if (BASE36_ID_RE.test(cleanCid)) {
      commentId = cleanCid;
    }
  }
  if (!commentId) {
    const qComment = parsed.searchParams.get("comment")?.trim();
    if (qComment) {
      const cleanCid = qComment.replace(/^t1_/i, "").toLowerCase();
      if (BASE36_ID_RE.test(cleanCid)) {
        commentId = cleanCid;
      }
    }
  }

  return {
    id: cleanPostId,
    fullname: `t3_${cleanPostId}`,
    ...(subreddit ? { subreddit } : {}),
    ...(commentId ? { commentId } : {}),
  };
}

export function parseCommentRef(input: string): CommentRef {
  const raw = input.trim();
  if (!raw) throw new Error("Comment reference cannot be empty.");

  const fnMatch = raw.match(/^t1_([a-z0-9]{1,15})$/i);
  if (fnMatch) {
    const id = fnMatch[1].toLowerCase();
    return { id, fullname: `t1_${id}` };
  }

  if (BASE36_ID_RE.test(raw) && !/^t[1-6]_/i.test(raw)) {
    const id = raw.toLowerCase();
    return { id, fullname: `t1_${id}` };
  }

  const postRef = parsePostRef(raw);
  if (!postRef.commentId) {
    throw new Error(`Reddit URL points to a post (t3_${postRef.id}), not a specific comment: "${input}"`);
  }

  return {
    id: postRef.commentId,
    fullname: `t1_${postRef.commentId}`,
    postId: postRef.id,
    ...(postRef.subreddit ? { subreddit: postRef.subreddit } : {}),
  };
}

export function normalizeThingFullname(input: string, defaultPrefix?: ThingPrefix): string {
  const raw = input.trim();
  if (!raw) throw new Error("Thing fullname cannot be empty.");

  const fnMatch = raw.match(FULLNAME_RE);
  if (fnMatch) {
    return `${fnMatch[1].toLowerCase()}_${fnMatch[2].toLowerCase()}`;
  }

  if (raw.includes("/") || raw.includes(".")) {
    const postRef = parsePostRef(raw);
    if (postRef.commentId) {
      return `t1_${postRef.commentId}`;
    }
    return postRef.fullname;
  }

  if (BASE36_ID_RE.test(raw)) {
    if (!defaultPrefix) {
      throw new Error(`Ambiguous bare ID "${input}": specify a fullname prefix (t1_, t3_, t4_, t5_).`);
    }
    return `${defaultPrefix}_${raw.toLowerCase()}`;
  }

  throw new Error(`Invalid Reddit thing fullname or URL: "${input}"`);
}
