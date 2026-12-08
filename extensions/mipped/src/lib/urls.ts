import { MippedError } from "./errors";
import type { ParsedThreadRef } from "./types";

export const BASE_ORIGIN = "https://mipped.com";
export const FORUM_BASE = "https://mipped.com/f/";

export function isMippedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\.+/, "");
  return h === "mipped.com" || h.endsWith(".mipped.com");
}

export function isMippedCookieHost(hostname: string): boolean {
  return isMippedHost(hostname);
}

export function absolutizeUrl(href: string | null | undefined): string {
  if (!href) return "";
  const s = href.trim();
  if (!s) return "";
  if (s.startsWith("//")) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("/")) return BASE_ORIGIN + s;
  return new URL(s, FORUM_BASE).toString();
}

export function extractIdFromSegment(seg: string): number | null {
  const s = seg.trim();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/\.(\d+)$/);
  return m ? Number(m[1]) : null;
}

function parsePositiveInt(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : undefined;
}

/**
 * Extracts page number from a Mipped/XenForo URL, preserving both `/page-N`
 * path segments and `?page=N` query parameters.
 */
export function extractPageFromUrl(raw: string): number | undefined {
  try {
    const parsed = new URL(absolutizeUrl(raw));
    const pathMatch = parsed.pathname.match(/\/page-([1-9]\d*)(?:\/|$)/i);
    if (pathMatch) {
      return parsePositiveInt(pathMatch[1]);
    }
    const queryPage = parsePositiveInt(parsed.searchParams.get("page"));
    if (queryPage !== undefined) {
      return queryPage;
    }
  } catch {
    const fallbackMatch = raw.match(/(?:\/page-|[?&]page=)([1-9]\d*)/i);
    if (fallbackMatch) {
      return parsePositiveInt(fallbackMatch[1]);
    }
  }
  return undefined;
}

/**
 * Parses a user-supplied thread URL, post URL, thread slug, or numeric ID while
 * preserving `?page=N` / `/page-N` page numbers and post anchors.
 */
export function parseThreadRefInput(rawInput: string): ParsedThreadRef | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  // Bare positive numeric ID
  if (/^[1-9]\d*$/.test(raw)) {
    const tid = Number(raw);
    if (!Number.isSafeInteger(tid)) return null;
    return {
      threadId: tid,
      canonicalUrl: `${FORUM_BASE}threads/${tid}/`,
      rawUrl: `${FORUM_BASE}threads/${tid}/`,
      isMippedUrl: false,
    };
  }

  // Full or relative URL
  const looksUrl =
    /^https?:\/\//i.test(raw) || /^mipped\.com\//i.test(raw) || /^\/?(?:f\/)?(?:threads|posts)\//i.test(raw);
  if (looksUrl) {
    const normalizedInput = /^mipped\.com\//i.test(raw) ? `https://${raw}` : raw;
    let parsed: URL;
    try {
      parsed = new URL(absolutizeUrl(normalizedInput));
    } catch {
      return null;
    }
    if (!isMippedHost(parsed.hostname)) {
      return null;
    }

    const page = extractPageFromUrl(parsed.toString());
    const hashPostMatch = parsed.hash.match(/#post-([1-9]\d*)/i);
    const pathPostMatch = parsed.pathname.match(/\/(?:f\/)?posts\/([1-9]\d*)(?:\/|$)/i);
    const inlinePostMatch = parsed.pathname.match(/\/post-([1-9]\d*)(?:\/|$)/i);
    const postId = parsePositiveInt(pathPostMatch?.[1] ?? inlinePostMatch?.[1] ?? hashPostMatch?.[1]);

    const threadMatch = parsed.pathname.match(/\/(?:f\/)?threads\/([^/?#]+)/i);
    if (threadMatch) {
      const seg = threadMatch[1];
      const threadId = extractIdFromSegment(seg) ?? undefined;
      return {
        ...(threadId !== undefined ? { threadId } : {}),
        ...(postId !== undefined ? { postId } : {}),
        ...(page !== undefined ? { page } : {}),
        canonicalUrl: `${FORUM_BASE}threads/${seg}/`,
        rawUrl: parsed.toString(),
        isMippedUrl: true,
      };
    }

    if (postId !== undefined) {
      return {
        postId,
        ...(page !== undefined ? { page } : {}),
        rawUrl: `${FORUM_BASE}posts/${postId}/`,
        isMippedUrl: true,
      };
    }

    return null;
  }

  // Slug like `akcii-i-promokody.280000` or `akcii-i-promokody.280000/page-5`
  const slugMatch = raw.match(/^([a-z0-9._-]+\.([1-9]\d*))(?:\/page-([1-9]\d*))?\/?$/i);
  if (slugMatch) {
    const seg = slugMatch[1];
    const threadId = Number(slugMatch[2]);
    const page = parsePositiveInt(slugMatch[3]);
    return {
      threadId,
      ...(page !== undefined ? { page } : {}),
      canonicalUrl: `${FORUM_BASE}threads/${seg}/`,
      rawUrl: buildThreadPageUrl(`${FORUM_BASE}threads/${seg}/`, page ?? 1),
      isMippedUrl: false,
    };
  }

  return null;
}

export function normalizeThreadRef(ref: string | number): {
  url: string;
  threadId: number | null;
  page?: number;
  postId?: number;
} {
  if (typeof ref === "number") {
    if (!Number.isInteger(ref) || ref <= 0) {
      throw new MippedError(`Invalid thread ID: ${ref}`, { code: "INVALID_INPUT" });
    }
    return { url: `${FORUM_BASE}threads/${ref}/`, threadId: ref };
  }
  const raw = ref.trim();
  if (!raw) {
    throw new MippedError("Thread reference cannot be empty.", { code: "INVALID_INPUT" });
  }

  const parsed = parseThreadRefInput(raw);
  if (parsed?.canonicalUrl) {
    return {
      url: parsed.canonicalUrl,
      threadId: parsed.threadId ?? null,
      ...(parsed.page !== undefined ? { page: parsed.page } : {}),
      ...(parsed.postId !== undefined ? { postId: parsed.postId } : {}),
    };
  }
  if (parsed?.postId) {
    return {
      url: `${FORUM_BASE}posts/${parsed.postId}/`,
      threadId: null,
      postId: parsed.postId,
    };
  }

  const seg = raw.replace(/^\/+|\/+$/g, "").split("/")[0];
  if (!seg || !/^[a-z0-9._-]+$/i.test(seg)) {
    throw new MippedError(`Could not parse Mipped thread reference: "${raw}"`, { code: "INVALID_INPUT" });
  }
  return { url: `${FORUM_BASE}threads/${seg}/`, threadId: extractIdFromSegment(seg) };
}

export function buildThreadPageUrl(canonicalThreadUrl: string, page: number): string {
  const base = canonicalThreadUrl.replace(/\/page-\d+\/?$/i, "/");
  const withSlash = base.endsWith("/") ? base : `${base}/`;
  return page <= 1 ? withSlash : `${withSlash}page-${page}`;
}

export function normalizeForumUrlDirect(ref: string | number): { url: string; nodeId: number | null } | null {
  if (typeof ref === "number") {
    if (!Number.isInteger(ref) || ref <= 0) {
      throw new MippedError(`Invalid forum ID: ${ref}`, { code: "INVALID_INPUT" });
    }
    return { url: `${FORUM_BASE}forums/${ref}/`, nodeId: ref };
  }
  const raw = ref.trim();
  if (!raw) {
    throw new MippedError("Forum reference cannot be empty.", { code: "INVALID_INPUT" });
  }

  if (/^[1-9]\d*$/.test(raw)) {
    const nid = Number(raw);
    return { url: `${FORUM_BASE}forums/${nid}/`, nodeId: nid };
  }
  if (raw.includes("/forums/") || raw.startsWith("forums/") || /^https?:\/\//i.test(raw)) {
    let parsed: URL;
    try {
      parsed = new URL(absolutizeUrl(raw));
    } catch {
      throw new MippedError(`Invalid forum URL: ${raw}`, { code: "INVALID_INPUT" });
    }
    if (!isMippedHost(parsed.hostname)) {
      throw new MippedError(`Forum URL must belong to mipped.com: ${raw}`, { code: "INVALID_INPUT" });
    }
    const m = parsed.pathname.match(/\/(?:f\/)?forums\/([^/?#]+)/);
    if (!m) {
      throw new MippedError(`Could not extract forum slug from URL: ${raw}`, { code: "INVALID_INPUT" });
    }
    const seg = m[1];
    return { url: `${FORUM_BASE}forums/${seg}/`, nodeId: extractIdFromSegment(seg) };
  }
  if (/^[a-z0-9._-]+$/i.test(raw)) {
    return { url: `${FORUM_BASE}forums/${raw}/`, nodeId: extractIdFromSegment(raw) };
  }
  return null;
}

export function buildForumPageUrl(canonicalForumUrl: string, page: number): string {
  const base = canonicalForumUrl.replace(/\/page-\d+\/?$/i, "/");
  const withSlash = base.endsWith("/") ? base : `${base}/`;
  return page <= 1 ? withSlash : `${withSlash}page-${page}`;
}

export function extractPostId(ref: string | number): number {
  if (typeof ref === "number") {
    if (!Number.isInteger(ref) || ref <= 0) {
      throw new MippedError(`Invalid post ID: ${ref}`, { code: "INVALID_INPUT" });
    }
    return ref;
  }
  const raw = ref.trim();
  if (/^[1-9]\d*$/.test(raw)) return Number(raw);

  const patterns = [/(?:js-)?post-(\d+)/, /\/posts\/(\d+)/, /[?&]id=(\d+)/];
  for (const pat of patterns) {
    const m = raw.match(pat);
    if (m) return Number(m[1]);
  }
  throw new MippedError(`Could not extract post ID from "${ref}".`, { code: "INVALID_INPUT" });
}

export function extractConversationId(ref: string | number): { url: string; conversationId: number | null } {
  if (typeof ref === "number") {
    return { url: `${FORUM_BASE}direct-messages/${ref}/`, conversationId: ref };
  }
  const raw = ref.trim();
  if (/^[1-9]\d*$/.test(raw)) {
    const cid = Number(raw);
    return { url: `${FORUM_BASE}direct-messages/${cid}/`, conversationId: cid };
  }
  if (raw.includes("/direct-messages/") || raw.includes("/conversations/") || /^https?:\/\//i.test(raw)) {
    let parsed: URL;
    try {
      parsed = new URL(absolutizeUrl(raw));
    } catch {
      throw new MippedError(`Invalid conversation URL: ${raw}`, { code: "INVALID_INPUT" });
    }
    if (!isMippedHost(parsed.hostname)) {
      throw new MippedError(`Conversation URL must belong to mipped.com: ${raw}`, { code: "INVALID_INPUT" });
    }
    const m = parsed.pathname.match(/\/(?:f\/)?(?:direct-messages|conversations)\/([^/?#]+)/);
    if (!m) {
      throw new MippedError(`Could not extract conversation ID from URL: ${raw}`, { code: "INVALID_INPUT" });
    }
    const seg = m[1];
    return { url: `${FORUM_BASE}direct-messages/${seg}/`, conversationId: extractIdFromSegment(seg) };
  }
  const seg = raw.replace(/^\/+|\/+$/g, "").split("/")[0];
  return { url: `${FORUM_BASE}direct-messages/${seg}/`, conversationId: extractIdFromSegment(seg) };
}

export interface ParsedProxyUrl {
  url: URL;
  display: string;
}

/**
 * Validates and normalizes an HTTP/HTTPS proxy URL for pure-JS CONNECT tunneling.
 * Strips embedded credentials from the display label.
 */
export function parseProxyUrl(raw: string | undefined): ParsedProxyUrl | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`);
  } catch {
    throw new MippedError("Invalid HTTP Proxy URL. Example: http://127.0.0.1:8080", {
      code: "PROXY_ERROR",
      preDelivery: true,
    });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new MippedError(`Unsupported proxy protocol "${parsed.protocol}". Use an http:// or https:// proxy URL.`, {
      code: "PROXY_ERROR",
      preDelivery: true,
    });
  }

  if (!parsed.hostname) {
    throw new MippedError("Proxy URL must include a hostname.", {
      code: "PROXY_ERROR",
      preDelivery: true,
    });
  }

  const port = parsed.port ? `:${parsed.port}` : "";
  const authNote = parsed.username || parsed.password ? " (authenticated)" : "";
  return {
    url: parsed,
    display: `${parsed.protocol}//${parsed.hostname}${port}${authNote}`,
  };
}
