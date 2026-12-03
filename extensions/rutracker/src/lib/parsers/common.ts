import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";
import type {
  BreadcrumbItem,
  ImageCandidate,
  PageAuthMeta,
  PaginationInfo,
  PostRenderOptions,
  SpoilerMode,
  SpoilerNode,
} from "../types";
import { DEFAULT_SITE_ORIGIN, absolutizeUrl, normalizeFastpicUrl } from "../urls";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  shy: "",
  mdash: "—",
  ndash: "–",
  laquo: "«",
  raquo: "»",
  hellip: "…",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  deg: "°",
  plusmn: "±",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  larr: "←",
  rarr: "→",
  uarr: "↑",
  darr: "↓",
  check: "✓",
  radic: "√",
  sum: "∑",
  prod: "∏",
};

export function decodeHtmlEntities(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z][a-z0-9]*));/gi, (full, hex, dec, named) => {
      if (hex) {
        const cp = Number.parseInt(hex, 16);
        if (cp === 0x00a0 || cp === 0x2002 || cp === 0x2003 || cp === 0x2009) return " ";
        if (cp === 0x00ad || cp === 0x200b) return "";
        if (cp >= 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return full;
          }
        }
        return full;
      }
      if (dec) {
        const cp = Number.parseInt(dec, 10);
        if (cp === 0x00a0 || cp === 0x2002 || cp === 0x2003 || cp === 0x2009) return " ";
        if (cp === 0x00ad || cp === 0x200b) return "";
        if (cp >= 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return full;
          }
        }
        return full;
      }
      if (named) {
        const mapped = NAMED_ENTITIES[named.toLowerCase()];
        return mapped !== undefined ? mapped : full;
      }
      return full;
    })
    .replace(/[\u00a0\u2002\u2003\u2009]/g, " ")
    .replace(/[\u00ad\u200b]/g, "");
}

export function cleanInlineText(input: string | null | undefined): string {
  if (!input) return "";
  return decodeHtmlEntities(input)
    .replace(/\r?\n|\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseFormattedInt(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = cleanInlineText(raw);
  const m = cleaned.match(/-?\d[\d,\s.]*/);
  if (!m) return undefined;
  const digits = m[0].replace(/[^\d-]/g, "");
  if (!digits || digits === "-") return undefined;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : undefined;
}

export function asCheerio(htmlOrDoc: string | CheerioAPI): CheerioAPI {
  return typeof htmlOrDoc === "string" ? cheerio.load(htmlOrDoc) : htmlOrDoc;
}

function safeSliceUtf16(str: string, len: number): string {
  if (len <= 0) return "";
  if (len >= str.length) return str;
  const code = str.charCodeAt(len - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    return str.slice(0, len - 1);
  }
  return str.slice(0, len);
}

function truncateText(
  text: string | null | undefined,
  maxLength: number,
): { text: string; truncated: boolean; originalLength: number } {
  const str = typeof text === "string" ? text : "";
  const originalLength = str.length;
  if (maxLength <= 0 || originalLength <= maxLength) {
    return { text: str, truncated: false, originalLength };
  }
  return {
    text: safeSliceUtf16(str, maxLength).trimEnd() + "…",
    truncated: true,
    originalLength,
  };
}

export function extractAuthMeta(html: string): PageAuthMeta {
  const guestMatch = html.match(/IS_GUEST\s*:\s*!!\s*['"]([^'"]*)['"]/);
  const tokenMatch = html.match(/form_token\s*:\s*['"]([a-f0-9]{16,64})['"]/i);

  const $ = cheerio.load(html);
  const $userLink = $("#logged-in-username").first();
  const username = cleanInlineText($userLink.text()) || undefined;
  const userHref = $userLink.attr("href") || "";
  const uidMatch = userHref.match(/[?&]u=(\d+)/i) || html.match(/logged_in_user_id\s*[:=]\s*(\d+)/i);
  const userId = uidMatch ? Number(uidMatch[1]) : undefined;

  let loggedIn = false;
  if (guestMatch) {
    loggedIn = guestMatch[1] !== "1";
  } else if (username && userId) {
    loggedIn = true;
  }

  let pmUnread: number | undefined;
  const $pmLink = $('a[href*="privmsg.php?folder=inbox"]').first();
  if ($pmLink.length > 0 && loggedIn) {
    const pmText = cleanInlineText($pmLink.text());
    const countMatch = pmText.match(/\((\d+)\)/) || pmText.match(/:\s*(\d+)/) || pmText.match(/\b(\d+)\b/);
    pmUnread = countMatch ? Number(countMatch[1]) : 0;
  }

  const meta: PageAuthMeta = { logged_in: loggedIn };
  if (username) meta.username = username;
  if (userId && userId > 0) meta.user_id = userId;
  if (tokenMatch?.[1]) meta.form_token = tokenMatch[1];
  if (pmUnread !== undefined) meta.pm_unread = pmUnread;
  return meta;
}

export function isLoginRequiredPage(html: string, finalUrl?: string): boolean {
  if (finalUrl && /\/login\.php/i.test(finalUrl)) return true;
  const auth = extractAuthMeta(html);
  if (auth.logged_in) return false;
  return (
    /id=["']login-form-full["']/i.test(html) ||
    /введите\s+ваше\s+имя\s+и\s+пароль/i.test(html) ||
    /необходимо\s+войти/i.test(html)
  );
}

export function extractPagination(htmlOrDoc: string | CheerioAPI, pageSize = 50, fallbackPage = 1): PaginationInfo {
  const $ = asCheerio(htmlOrDoc);
  const pgBlocks = $("#pagination, .small.bold, p.med.bold, td.nav")
    .map((_, el) => cleanInlineText($(el).text()))
    .get()
    .join(" ");

  let page = Math.max(1, fallbackPage);
  let totalPages = 0;
  let totalItems: number | undefined;

  const pageOfMatch = pgBlocks.match(/Страница\s+(\d+)\s+из\s+(\d+)/i);
  if (pageOfMatch) {
    page = Number(pageOfMatch[1]);
    totalPages = Number(pageOfMatch[2]);
  }

  const totalMatch = pgBlocks.match(/Результатов\s+поиска:\s*([\d,\s]+)/i);
  if (totalMatch) {
    const parsed = parseFormattedInt(totalMatch[1]);
    if (parsed !== undefined && parsed >= 0) {
      totalItems = parsed;
    }
  }

  if (totalPages === 0 && totalItems !== undefined && pageSize > 0) {
    totalPages = totalItems === 0 ? 1 : Math.ceil(totalItems / pageSize);
  }

  let hasNextLink = false;
  let maxStart = -1;
  $("a.pg").each((_, el) => {
    const txt = cleanInlineText($(el).text());
    const href = $(el).attr("href") || "";
    const sm = href.match(/[?&]start=(\d+)/i);
    if (sm) {
      const sVal = Number(sm[1]);
      if (sVal > maxStart) maxStart = sVal;
    }
    if (/^след\.?$/i.test(txt) || txt === "»" || txt === ">") {
      hasNextLink = true;
    }
  });

  if (totalPages === 0) {
    if (maxStart >= 0 && pageSize > 0) {
      totalPages = Math.max(page, Math.floor(maxStart / pageSize) + 1);
    } else {
      totalPages = hasNextLink ? page + 1 : page;
    }
  }

  const hasNext = hasNextLink || page < totalPages;
  const info: PaginationInfo = {
    page,
    total_pages: Math.max(1, totalPages),
    has_next: hasNext,
  };
  if (totalItems !== undefined) info.total_items = totalItems;
  return info;
}

export function extractForumMessage(htmlOrDoc: string | CheerioAPI): string | undefined {
  const $ = asCheerio(htmlOrDoc);
  const $box = $("table.forumline.message td").first();
  if (!$box.length) return undefined;

  const $clone = $box.clone();
  $clone.find("a").each((_, el) => {
    const t = cleanInlineText($(el).text());
    if (/^(?:вернуться|назад|перейти\s+к\s+теме)\b/i.test(t)) {
      $(el).remove();
    }
  });

  const text = cleanInlineText($clone.text())
    .replace(
      /\s*Вернуться\s+(?:в\s+тему|в\s+форум|на\s+главную|на\s+страницу\s+поиска|к\s+списку(?:\s+\S+)?)\.?\s*/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  return text || undefined;
}

export function extractBreadcrumbs($: CheerioAPI, siteOrigin = DEFAULT_SITE_ORIGIN): BreadcrumbItem[] {
  const $nav = $("td.nav.t-breadcrumb-top").first().length ? $("td.nav.t-breadcrumb-top").first() : $("td.nav").first();
  if (!$nav.length) return [];

  const items: BreadcrumbItem[] = [];
  const seen = new Set<string>();
  $nav.find("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const title = cleanInlineText($(el).text());
    if (!href || !title) return;
    if (!/(?:index\.php\?c=|viewforum\.php\?f=)/i.test(href)) return;
    const url = absolutizeUrl(href, siteOrigin);
    if (seen.has(url)) return;
    seen.add(url);

    const cm = href.match(/[?&]c=(\d+)/i);
    const fm = href.match(/[?&]f=(\d+)/i);
    const item: BreadcrumbItem = { title, url };
    if (cm) item.category_id = Number(cm[1]);
    if (fm) item.forum_id = Number(fm[1]);
    items.push(item);
  });

  return items;
}

export function isUiOrSmileImage(rawUrl: string): boolean {
  const u = rawUrl.trim().toLowerCase();
  if (!u || u.startsWith("data:") || u.startsWith("javascript:")) return true;
  return (
    u.includes("static.rutracker.cc/smiles/") ||
    u.includes("static.rutracker.cc/templates/") ||
    u.includes("static.rutracker.cc/avatars/") ||
    u.includes("static.t-ru.org/smiles/") ||
    u.includes("static.t-ru.org/templates/") ||
    u.includes("static.t-ru.org/pic/buttons/") ||
    u.includes("rating.kinopoisk.ru/") ||
    u.includes("/images/smiles/") ||
    /\/(?:icon_|folder_|spacer|blank|pixel)\b/.test(u)
  );
}

function isDirectImageUrl(url: string): boolean {
  return /\.(?:jpe?g|png|webp|gif|bmp|avif)(?:[?#].*)?$/i.test(url);
}

export function extractImageCandidatesFromNode($: CheerioAPI, $root: Cheerio<AnyNode>): ImageCandidate[] {
  const seen = new Set<string>();
  const out: ImageCandidate[] = [];

  const pushCandidate = (rawUrl: string, parentHref?: string, alt?: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed || isUiOrSmileImage(trimmed)) return;
    if (!/^https?:\/\//i.test(trimmed)) return;

    const normalized = normalizeFastpicUrl(trimmed);
    let primary = normalized.primary;
    let thumb = normalized.fallback;

    if (parentHref && /^https?:\/\//i.test(parentHref) && !isUiOrSmileImage(parentHref)) {
      if (isDirectImageUrl(parentHref) && parentHref !== trimmed) {
        primary = parentHref;
        thumb = trimmed;
      }
    }

    const dedupeKey = primary.replace(/^http:\/\//i, "https://").toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    const cand: ImageCandidate = { url: primary };
    if (thumb && thumb !== primary) cand.thumbnail_url = thumb;
    if (alt) cand.alt = alt;
    out.push(cand);
  };

  $root.find("var.postImg").each((_, el) => {
    const titleUrl = ($(el).attr("title") || "").trim();
    const $parentA = $(el).parent("a[href]");
    const parentHref = $parentA.length ? ($parentA.attr("href") || "").trim() : undefined;
    pushCandidate(titleUrl, parentHref);
  });

  $root.find("img[src]").each((_, el) => {
    const src = ($(el).attr("src") || "").trim();
    const alt = cleanInlineText($(el).attr("alt") || "") || undefined;
    const $parentA = $(el).parent("a[href]");
    const parentHref = $parentA.length ? ($parentA.attr("href") || "").trim() : undefined;
    pushCandidate(src, parentHref, alt);
  });

  return out;
}

export interface PostMarkdownResult {
  text: string;
  text_truncated: boolean;
  text_length: number;
  spoilers: SpoilerNode[];
  total_spoilers: number;
  images: ImageCandidate[];
  total_images: number;
}

function escapeTableCell(raw: string): string {
  return raw
    .replace(/\r?\n+/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

function renderMarkdownTable($: CheerioAPI, $table: Cheerio<AnyNode>, renderCell: (el: Element) => string): string {
  const rows: string[][] = [];
  $table.find("tr").each((_, tr) => {
    const cells: string[] = [];
    $(tr)
      .children("th, td")
      .each((__, cell) => {
        cells.push(escapeTableCell(renderCell(cell as Element)));
      });
    if (cells.length > 0 && cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  });
  if (rows.length === 0) return "";
  const colCount = Math.max(...rows.map((r) => r.length));
  const padRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push("");
    return `| ${padded.join(" | ")} |`;
  };
  const header = padRow(rows[0]);
  const sep = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const body = rows.slice(1).map(padRow);
  return `\n\n${[header, sep, ...body].join("\n")}\n\n`;
}

/**
 * Replaces leading Markdown unordered bullet dashes outside fenced code blocks with `• `
 * to prevent Raycast for Windows from rendering bright red accent dots.
 */
function sanitizeMarkdownUnorderedDashes(md: string): string {
  const lines = md.split("\n");
  let inCodeFence = false;
  return lines
    .map((line) => {
      if (/^\s*`{3,}/.test(line)) {
        inCodeFence = !inCodeFence;
        return line;
      }
      if (inCodeFence) return line;
      return line.replace(/^(\s*(?:>\s*)*)-\s+/, "$1• ");
    })
    .join("\n");
}

/**
 * Converts RuTracker BBCode-rendered `.post_body` HTML into Raycast-friendly Markdown.
 * Uses `• ` instead of unordered dash lists to avoid Windows Raycast red-dot rendering.
 */
export function convertPostHtmlToMarkdown(
  $: CheerioAPI,
  $body: Cheerio<AnyNode>,
  opts?: PostRenderOptions,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): PostMarkdownResult {
  const includeQuotes = opts?.include_quotes ?? true;
  const spoilerMode: SpoilerMode = opts?.spoilers ?? "expand";
  const spoilerFilter = opts?.spoiler_filter?.trim().toLowerCase() || "";
  const maxPostLength = opts?.max_post_length ?? 0;
  const maxSpoilersDepth = opts?.max_spoilers_depth ?? 10;

  const $clone = $body.clone();
  $clone.find("script, style, noscript").remove();

  const allImages = extractImageCandidatesFromNode($, $clone);
  const allSpoilers: SpoilerNode[] = [];

  const renderNode = (node: AnyNode, depth: number, spoilerPath: string[]): string => {
    if (node.type === "text") {
      return decodeHtmlEntities((node as { data?: string }).data || "");
    }
    if (node.type !== "tag") return "";

    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const $el = $(el);
    const cls = ($el.attr("class") || "").toLowerCase();

    if (tag === "br") return "\n";
    if (tag === "wbr") return "";
    if (tag === "hr" || cls.includes("post-hr")) return "\n\n---\n\n";
    if (tag === "u" && cls.includes("q-post")) return "";
    if (tag === "var" && cls.includes("postimg")) return "";
    if (tag === "img") {
      const src = ($el.attr("src") || "").trim();
      const alt = cleanInlineText($el.attr("alt") || "");
      if (src.includes("/smiles/") && alt) return ` ${alt} `;
      return "";
    }

    if (cls.includes("sp-wrap")) {
      const nextDepth = depth + 1;
      const $head = $el.children(".sp-head").first();
      const $spBody = $el.children(".sp-body").first();
      const title = cleanInlineText($head.text()) || "Spoiler";
      const curPath = [...spoilerPath, title];
      const pathStr = curPath.join(" > ");

      const spoilerImgs = $spBody.length ? extractImageCandidatesFromNode($, $spBody) : [];
      const spoilerEntry: SpoilerNode = {
        title,
        depth: nextDepth,
        path: pathStr,
        char_length: 0,
        ...(spoilerImgs.length > 0 ? { images_count: spoilerImgs.length } : {}),
      };
      allSpoilers.push(spoilerEntry);

      const rawExpanded = $spBody.length
        ? $spBody
            .contents()
            .toArray()
            .map((child) => renderNode(child, nextDepth, curPath))
            .join("")
            .replace(/\n{3,}/g, "\n\n")
            .trim()
        : "";
      spoilerEntry.char_length = rawExpanded.length;

      const matchesFilter =
        !spoilerFilter ||
        title.toLowerCase().includes(spoilerFilter) ||
        pathStr.toLowerCase().includes(spoilerFilter) ||
        rawExpanded.toLowerCase().includes(spoilerFilter);

      const shouldExpand = spoilerMode === "expand" && nextDepth <= maxSpoilersDepth && matchesFilter;

      if (spoilerMode === "none") {
        const imgNote = spoilerImgs.length > 0 ? ` (${spoilerImgs.length} images)` : "";
        return `\n\n[Spoiler: ${title}${imgNote}]\n\n`;
      }

      if (!shouldExpand) {
        const parts: string[] = [];
        if (rawExpanded.length > 0) parts.push(`${rawExpanded.length} chars`);
        if (spoilerImgs.length > 0) parts.push(`${spoilerImgs.length} images`);
        const meta = parts.length > 0 ? ` (${parts.join(", ")})` : "";
        return `\n\n**[Spoiler: ${title}${meta}]**\n\n`;
      }

      const imgNote =
        rawExpanded.length === 0 && spoilerImgs.length > 0 ? `(${spoilerImgs.length} images)` : rawExpanded;
      return `\n\n**[Spoiler: ${title}]**\n${imgNote}\n\n`;
    }

    if (cls.includes("q-wrap")) {
      if (!includeQuotes) return "";
      const $qHead = $el.children(".q-head").first();
      const $qBody = $el.children(".q").first();
      const qPostId = cleanInlineText($qBody.children("u.q-post").first().text());
      let header = cleanInlineText($qHead.text())
        .replace(/\s*писал(?:\(а\))?:?\s*$/i, "")
        .replace(/:$/, "")
        .trim();
      if (/^цитата$/i.test(header)) header = "";

      const bodyText = $qBody.length
        ? $qBody
            .contents()
            .toArray()
            .map((child) => renderNode(child, depth, spoilerPath))
            .join("")
            .replace(/\n{3,}/g, "\n\n")
            .trim()
        : "";
      if (!bodyText) return "";

      const attrParts: string[] = [];
      if (header) attrParts.push(header);
      if (qPostId && /^\d+$/.test(qPostId)) attrParts.push(`#${qPostId}`);
      const quoteHeader = attrParts.length > 0 ? `> **${attrParts.join(" ")}:**\n` : "";
      const quotedLines = bodyText
        .split("\n")
        .map((line) => (line.trim() ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n${quoteHeader}${quotedLines}\n\n`;
    }

    if (cls.includes("c-wrap")) {
      const $cBody = $el.children(".c-body").first();
      const target = $cBody.length ? $cBody : $el;
      const codeClone = target.clone();
      codeClone.find("br").replaceWith("\n");
      const codeText = decodeHtmlEntities(codeClone.text()).replace(/^\n+|\n+$/g, "");
      const longestTicks = (codeText.match(/`+/g) ?? []).reduce((m, s) => Math.max(m, s.length), 0);
      const fence = "`".repeat(Math.max(3, longestTicks + 1));
      return `\n\n${fence}\n${codeText}\n${fence}\n\n`;
    }
    if (tag === "pre") {
      const preClone = $el.clone();
      preClone.find("br").replaceWith("\n");
      const codeText = decodeHtmlEntities(preClone.text()).replace(/^\n+|\n+$/g, "");
      if (!codeText.trim()) return "";
      const longestTicks = (codeText.match(/`+/g) ?? []).reduce((m, s) => Math.max(m, s.length), 0);
      const fence = "`".repeat(Math.max(3, longestTicks + 1));
      return `\n\n${fence}\n${codeText}\n${fence}\n\n`;
    }

    if (tag === "table") {
      return renderMarkdownTable($, $el, (cell) =>
        $(cell)
          .contents()
          .toArray()
          .map((c) => renderNode(c, depth, spoilerPath))
          .join(""),
      );
    }

    if (tag === "ul" || tag === "ol") {
      const isOrdered = tag === "ol";
      let idx = 1;
      const lines: string[] = [];
      $el.children("li").each((_, li) => {
        const content = $(li)
          .contents()
          .toArray()
          .map((c) => renderNode(c, depth, spoilerPath))
          .join("")
          .replace(/\n{2,}/g, "\n  ")
          .trim();
        if (content) {
          // Use `• ` instead of unordered dash bullets to avoid Windows Raycast red-dot rendering.
          lines.push(isOrdered ? `${idx++}. ${content}` : `• ${content}`);
        }
      });
      return lines.length > 0 ? `\n\n${lines.join("\n")}\n\n` : "";
    }

    const inner = $el
      .contents()
      .toArray()
      .map((child) => renderNode(child, depth, spoilerPath))
      .join("");

    if (tag === "s" || tag === "strike" || tag === "del" || cls.includes("post-s")) {
      const t = inner.trim();
      return t ? `~~${t}~~` : "";
    }
    if (tag === "b" || tag === "strong" || cls.includes("post-b")) {
      const t = inner.trim();
      if (!t) return "";
      const lead = inner.startsWith(" ") ? " " : "";
      const trail = inner.endsWith(" ") ? " " : "";
      return `${lead}**${t}**${trail}`;
    }
    if (tag === "i" || tag === "em" || cls.includes("post-i")) {
      const t = inner.trim();
      if (!t) return "";
      const lead = inner.startsWith(" ") ? " " : "";
      const trail = inner.endsWith(" ") ? " " : "";
      return `${lead}*${t}*${trail}`;
    }
    if (tag === "a") {
      const rawHref = ($el.attr("href") || "").trim();
      const label = cleanInlineText(inner);
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:")) {
        return label;
      }
      const absHref = absolutizeUrl(rawHref, siteOrigin);
      if (!label) {
        const wrapsImage = $el.find("var.postImg, img").length > 0;
        if (
          wrapsImage &&
          (isDirectImageUrl(absHref) ||
            /(?:fastpic\.(?:org|ru)|imageban\.ru|ibb\.co|postimg\.cc|imgbox\.com|radikal\.)/i.test(absHref))
        ) {
          return "";
        }
        return absHref;
      }
      if (label === rawHref || label === absHref) {
        return absHref;
      }
      return `[${label}](${absHref})`;
    }
    if (tag === "p" || tag === "div" || tag === "blockquote" || /^h[1-6]$/.test(tag)) {
      const t = inner.trim();
      return t ? `\n${t}\n` : "";
    }

    return inner;
  };

  let md = $clone
    .contents()
    .toArray()
    .map((child) => renderNode(child, 0, []))
    .join("");

  md = md
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  md = sanitizeMarkdownUnorderedDashes(md);
  const trunc = truncateText(md, maxPostLength);

  return {
    text: trunc.text,
    text_truncated: trunc.truncated,
    text_length: trunc.originalLength,
    spoilers: allSpoilers,
    total_spoilers: allSpoilers.length,
    images: allImages,
    total_images: allImages.length,
  };
}
