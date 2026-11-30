import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { buildKeyValueTable, truncateText } from "./markdown";
import type {
  ImageCandidate,
  NewsArticleOptions,
  NewsArticleResult,
  NewsComment,
  NewsFeedItem,
  NewsFeedResult,
  NewsSearchResult,
} from "./types";
import { absolutizeUrl, formatDateIso, SITE_ORIGIN } from "./urls";

interface NewsRenderContext {
  listDepth: number;
  images: Map<string, ImageCandidate>;
}

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif|bmp|avif)(?:[?#].*)?$/i;
const TRACKER_OR_ICON_RE =
  /(?:\/(?:style_emoticons|emoticons|smiles|style_images)\/|(?:spacer|blank|pixel)\.gif|mc\.yandex\.ru|top-fwz1\.mail\.ru|counter\.yadro\.ru|google-analytics\.com|doubleclick\.net|facebook\.com\/tr|vk\.com\/rtrg)/i;
const ERID_RE = /\berid\s*:/i;

function cleanWs(input: string): string {
  return input
    .replace(/[\u200b\u00a0]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeNewsDate(raw: string | undefined, defaultTz: "utc" | "msk" = "utc"): string | undefined {
  if (!raw) return undefined;
  const cleaned = cleanWs(raw).replace(/\s*\|\s*/, ", ");
  if (!cleaned) return undefined;
  return formatDateIso(cleaned, { defaultTz }) ?? cleaned;
}

function normalizeMarkdown(md: string): string {
  let inCode = false;
  return md
    .replace(/\u200b/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      if (line.trimStart().startsWith("```")) {
        inCode = !inCode;
        return line.trim();
      }
      return inCode ? line.trimEnd() : line.replace(/^\t+/, "").trimEnd();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parsePositiveInt(raw?: string | null): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\s\u00a0]/g, "").trim();
  if (!/^\d+$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function parseNonNegInt(raw?: string | null): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\s\u00a0]/g, "").trim();
  if (!/^\d+$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

function extractArticleIdFromUrl(url?: string): number | undefined {
  if (!url) return undefined;
  const mDate = url.match(/\/\d{4}\/\d{2}\/\d{2}\/(\d+)(?:\/|$|\?|#)/);
  if (mDate) return Number(mDate[1]);
  const mParam = url.match(/[?&]p=(\d+)/i);
  if (mParam) return Number(mParam[1]);
  return undefined;
}

function extractUserIdFromHref(href?: string): number | undefined {
  if (!href) return undefined;
  const m = href.match(/[?&]showuser=(\d+)/i);
  return m ? Number(m[1]) : undefined;
}

function resolveImgSrc($img: cheerio.Cheerio<AnyNode>): string | undefined {
  const candidates = [
    $img.attr("data-original"),
    $img.attr("data-full"),
    $img.attr("data-src"),
    $img.attr("data-lazy-src"),
    $img.attr("src"),
  ];
  for (const raw of candidates) {
    const s = (raw || "").trim();
    if (!s || s.startsWith("data:") || s.startsWith("javascript:") || s === "about:blank") continue;
    return absolutizeUrl(s, SITE_ORIGIN + "/");
  }
  return undefined;
}

function isTrackerOrTinyIcon($img: cheerio.Cheerio<AnyNode>, absUrl: string): boolean {
  if (TRACKER_OR_ICON_RE.test(absUrl)) return true;
  const cls = ($img.attr("class") || "").toLowerCase();
  if (/\b(?:smilie|smiley|emo|emoji|icon|avatar-icon|pixel|tracker)\b/.test(cls)) return true;
  const w = parsePositiveInt($img.attr("width"));
  const h = parsePositiveInt($img.attr("height"));
  if ((w !== undefined && w <= 24) || (h !== undefined && h <= 24)) return true;
  return false;
}

function hasEridAttribute(el: Element): boolean {
  const attribs = el.attribs;
  if (attribs) {
    for (const val of Object.values(attribs)) {
      if (val && ERID_RE.test(val)) return true;
    }
  }
  return false;
}

function isInlineAdElement(el: Element): boolean {
  if (hasEridAttribute(el)) return true;
  const tag = el.tagName.toLowerCase();
  if (tag === "div" || tag === "aside" || tag === "section" || tag === "p") {
    for (const child of el.children || []) {
      if (child.type === "tag" && hasEridAttribute(child as Element)) {
        return true;
      }
    }
  }
  return false;
}

function addImageCandidate(ctx: NewsRenderContext, candidate: ImageCandidate): void {
  if (!candidate.url || candidate.url.startsWith("data:")) return;
  const existing = ctx.images.get(candidate.url);
  if (!existing) {
    ctx.images.set(candidate.url, candidate);
    return;
  }
  if (!existing.thumbnail_url && candidate.thumbnail_url) existing.thumbnail_url = candidate.thumbnail_url;
  if (!existing.alt && candidate.alt) existing.alt = candidate.alt;
  if (!existing.width && candidate.width) existing.width = candidate.width;
  if (!existing.height && candidate.height) existing.height = candidate.height;
}

function parseNewsPagination(
  $: cheerio.CheerioAPI,
  baseUrl?: string,
): { page: number; maxVisible: number; hasNextArrow: boolean; has_next: boolean } {
  const nav = $(".page-nav").first();
  let page = 1;

  if (nav.length) {
    const activeTxt = cleanWs(
      nav.find(".page.current, li.active, li.current, .current, strong, span.num").first().text(),
    );
    const activeNum = parsePositiveInt(activeTxt);
    if (activeNum !== undefined) {
      page = activeNum;
    }
  }

  if (page === 1) {
    const urlToCheck = baseUrl || $('link[rel="canonical"]').attr("href") || "";
    const m = urlToCheck.match(/\/page\/(\d+)(?:\/|$|\?)/);
    if (m) page = Math.max(1, Number(m[1]));
  }

  let maxVisible = page;
  let hasNextArrow = false;

  if (nav.length) {
    nav.find("a").each((_, aNode) => {
      const $a = $(aNode);
      const href = ($a.attr("href") || "").trim();
      const txt = cleanWs($a.text());
      const mHref = href.match(/\/page\/(\d+)(?:\/|$|\?)/);
      if (mHref) {
        maxVisible = Math.max(maxVisible, Number(mHref[1]));
      }
      const txtNum = parsePositiveInt(txt);
      if (txtNum !== undefined) {
        maxVisible = Math.max(maxVisible, txtNum);
      }
      const rel = ($a.attr("rel") || "").toLowerCase();
      const cls = ($a.attr("class") || "").toLowerCase();
      const isArrow =
        $a.find("i.icon-right-small, .icon-right-small").length > 0 ||
        rel === "next" ||
        /\bnext\b/.test(cls) ||
        $a.parent("li.next").length > 0 ||
        /^(?:далее|следующ|»|→)$/i.test(txt);
      if (isArrow && href && !href.startsWith("#")) {
        hasNextArrow = true;
      }
    });
  }

  return {
    page,
    maxVisible,
    hasNextArrow,
    has_next: hasNextArrow || page < maxVisible,
  };
}

/**
 * Parses 4PDA main news site homepage, category, and tag feeds (`https://4pda.to/`, `/news/`, `/reviews/`, `/tag/...`).
 * Strictly filters by semantic Schema.org markup (`article.post[itemtype$="schema.org/Article"]` containing
 * `h2[itemprop="headline"] a[itemprop="url"]`) so obfuscated classes and ad placeholders are never scraped.
 */
export function parseNewsFeed(html: string, baseUrl?: string): NewsFeedResult {
  const $ = cheerio.load(html);
  const items: NewsFeedItem[] = [];
  const seen = new Set<number>();

  $('article.post[itemtype="http://schema.org/Article"], article.post[itemtype="https://schema.org/Article"]').each(
    (_, node) => {
      const $art = $(node);
      const $link = $art.find('h2[itemprop="headline"] a[itemprop="url"]').first();
      if (!$link.length) return; // Automatically drops ad placeholders with empty/missing headlines

      const hrefRaw = ($link.attr("href") || "").trim();
      if (!hrefRaw) return;
      const url = absolutizeUrl(hrefRaw, SITE_ORIGIN + "/");

      const title = cleanWs(
        $link.find('span[itemprop="name"]').first().text() || $link.text() || $link.attr("title") || "",
      );
      if (!title) return;

      const articleId =
        parsePositiveInt($art.attr("itemid")) ??
        extractArticleIdFromUrl(url) ??
        parsePositiveInt(($art.attr("id") || "").match(/\d+/)?.[0]);
      if (articleId === undefined || seen.has(articleId)) return;
      seen.add(articleId);

      const excerpt = cleanWs($art.find('div[itemprop="description"]').first().text()) || undefined;
      const rawDate =
        cleanWs($art.find('meta[itemprop="datePublished"]').first().attr("content") || "") ||
        cleanWs($art.find("em.date, time").first().text()) ||
        undefined;
      const publishedAt = normalizeNewsDate(rawDate, "utc");

      const $authorLink = $art.find(".v-panel span.autor a, span.autor a").first();
      const author =
        cleanWs($authorLink.text()) ||
        cleanWs($art.find(".v-panel span.autor, span.autor").first().text()) ||
        undefined;
      const authorId = extractUserIdFromHref($authorLink.attr("href"));

      const commentsRaw = cleanWs($art.find(".v-panel a.v-count, a.v-count").first().text());
      const commentsMatch = commentsRaw.match(/\d+/);
      const commentsCount = commentsMatch ? Number(commentsMatch[0]) : undefined;

      const $thumbImg = $art.find('img[itemprop="image"]').first();
      const thumbnail = $thumbImg.length ? resolveImgSrc($thumbImg) : undefined;

      items.push({
        article_id: articleId,
        title,
        url,
        ...(excerpt ? { excerpt } : {}),
        ...(publishedAt ? { published_at: publishedAt } : {}),
        ...(author ? { author } : {}),
        ...(authorId !== undefined ? { author_id: authorId } : {}),
        ...(commentsCount !== undefined ? { comments_count: commentsCount } : {}),
        ...(thumbnail ? { thumbnail } : {}),
      });
    },
  );

  const pag = parseNewsPagination($, baseUrl);
  // 4PDA's `.page-nav` on feeds is a 7-page sliding window without a last-page link:
  // omit `total_pages` while `icon-right-small` / next arrow is present, and emit exact
  // `total_pages` only when on the final window without a next arrow.
  const totalPages = pag.hasNextArrow ? undefined : pag.maxVisible;

  return {
    ...(baseUrl ? { url: absolutizeUrl(baseUrl, SITE_ORIGIN + "/") } : {}),
    page: pag.page,
    ...(totalPages !== undefined ? { total_pages: totalPages } : {}),
    has_next: pag.has_next,
    items,
  };
}

/**
 * Parses 4PDA main news site search results (`GET https://4pda.to/?s={cp1251}`).
 */
export function parseNewsSearch(html: string, query?: string, baseUrl?: string): NewsSearchResult {
  const $ = cheerio.load(html);

  const resolvedQuery =
    query || cleanWs($('article.search-box input[name="s"], input[name="s"]').first().attr("value") || "") || undefined;

  let totalSiteResults: number | undefined;
  let totalForumResults: number | undefined;

  const $sCounts = $("article.search-box dl.s-count").length ? $("article.search-box dl.s-count") : $("dl.s-count");
  $sCounts.each((_, dlNode) => {
    const $dl = $(dlNode);
    const dtText = cleanWs($dl.find("dt").first().text());
    const $forumLink = $dl.find('a[href*="act=search"]').first();

    if (/на\s+форуме/i.test(dtText)) {
      if (totalForumResults === undefined) {
        const rawForum = $forumLink.length ? cleanWs($forumLink.text()) : cleanWs($dl.find("dd").first().text());
        const fm = rawForum.match(/\d[\d\s\u00a0]*/);
        if (fm) totalForumResults = parseNonNegInt(fm[0]);
      }
      return;
    }

    if ($forumLink.length && totalForumResults === undefined) {
      const fm = cleanWs($forumLink.text()).match(/\d[\d\s\u00a0]*/);
      if (fm) totalForumResults = parseNonNegInt(fm[0]);
    }

    if (totalSiteResults === undefined) {
      const cloned = $dl.clone();
      cloned.find('a[href*="act=search"]').remove();
      const ddText = cleanWs(cloned.find("dd").first().text());
      const rawSiteBlock = (ddText || cleanWs(cloned.text())).split(/на\s+форуме/i)[0] || "";
      const sm = rawSiteBlock.match(/\d[\d\s\u00a0]*/);
      if (sm) totalSiteResults = parseNonNegInt(sm[0]);
    }
  });

  const items: NewsFeedItem[] = [];
  const seen = new Set<string>();

  $("ul.search-list > li").each((_, liNode) => {
    const $li = $(liNode);
    const $link = $li
      .find(
        '.description .content h1 a[rel="bookmark"], .description h1 a, h1 a[rel="bookmark"], .content h2 a, h2 a[rel="bookmark"]',
      )
      .first();
    if (!$link.length) return;

    const hrefRaw = ($link.attr("href") || "").trim();
    if (!hrefRaw) return;
    const url = absolutizeUrl(hrefRaw, SITE_ORIGIN + "/");
    if (seen.has(url)) return;
    seen.add(url);

    const title = cleanWs($link.text() || $link.attr("title") || "");
    if (!title) return;

    const articleId = extractArticleIdFromUrl(url) ?? 0;

    const excerptParts: string[] = [];
    $li.find(".description .content > p").each((__, pNode) => {
      const t = cleanWs($(pNode).text());
      if (t) excerptParts.push(t);
    });
    const excerpt = excerptParts.join(" ") || undefined;

    const rawDate = cleanWs($li.find(".photo .v-panel em.date, .v-panel em.date, em.date").first().text()) || undefined;
    const publishedAt = normalizeNewsDate(rawDate, "utc");

    const $authorLink = $li.find('.photo .v-panel span.autor a, span.autor a[href*="showuser="], span.autor a').first();
    const author =
      cleanWs($authorLink.text()) ||
      cleanWs($li.find(".photo .v-panel span.autor, span.autor").first().text()) ||
      undefined;
    const authorId = extractUserIdFromHref($authorLink.attr("href"));

    const commentsRaw = cleanWs($li.find(".v-panel a.v-count, a.v-count").first().text());
    const commentsMatch = commentsRaw.match(/\d+/);
    const commentsCount = commentsMatch ? Number(commentsMatch[0]) : undefined;

    const $img = $li.find(".photo img").first();
    const thumbnail = $img.length ? resolveImgSrc($img) : undefined;

    items.push({
      article_id: articleId,
      title,
      url,
      ...(excerpt ? { excerpt } : {}),
      ...(publishedAt ? { published_at: publishedAt } : {}),
      ...(author ? { author } : {}),
      ...(authorId !== undefined ? { author_id: authorId } : {}),
      ...(commentsCount !== undefined ? { comments_count: commentsCount } : {}),
      ...(thumbnail ? { thumbnail } : {}),
    });
  });

  const pag = parseNewsPagination($, baseUrl);
  let totalPages: number | undefined;
  let hasNext: boolean;

  if (totalSiteResults !== undefined) {
    totalPages = totalSiteResults > 0 ? Math.max(1, Math.ceil(totalSiteResults / 30)) : undefined;
    hasNext = totalPages !== undefined ? pag.hasNextArrow || pag.page < totalPages : false;
  } else {
    totalPages = pag.hasNextArrow ? undefined : pag.maxVisible;
    hasNext = pag.has_next;
  }

  return {
    ...(resolvedQuery ? { query: resolvedQuery } : {}),
    ...(totalSiteResults !== undefined ? { total_site_results: totalSiteResults } : {}),
    ...(totalForumResults !== undefined ? { total_forum_results: totalForumResults } : {}),
    page: pag.page,
    ...(totalPages !== undefined ? { total_pages: totalPages } : {}),
    has_next: hasNext,
    items,
  };
}

/**
 * Extracts comment karma scores from inline `ModKarma({...}, userKarma)` script calls.
 * Supports both nested `{ "<articleId>": { "<commentId>": [myVote, hidden, canVote, likes, ...] } }`
 * and flat `{ "<commentId>": [myVote, hidden, canVote, likes, ...] }` shapes.
 * When `targetArticleId` is provided, scopes strictly to that article's entry when present
 * (preventing cross-article leakage from sidebar related-article entries).
 * Maps `entry[0]` status `2` (voting closed/archived) to `undefined` rather than `my_vote: 2`.
 */
export function parseModKarma(
  html: string,
  targetArticleId?: number,
): {
  articleId?: number;
  byCommentId: Map<number, { likes?: number; my_vote?: number }>;
} {
  const byCommentId = new Map<number, { likes?: number; my_vote?: number }>();
  let detectedArticleId: number | undefined;

  const callRe = /\bModKarma\s*\(/g;
  let match: RegExpExecArray | null;

  while ((match = callRe.exec(html)) !== null) {
    let idx = match.index + match[0].length;
    while (idx < html.length && /\s/.test(html[idx])) idx++;
    if (idx >= html.length || html[idx] !== "{") continue;

    // Balanced-brace scan (respects quoted strings and escapes)
    const start = idx;
    let depth = 0;
    let inString: '"' | "'" | null = null;
    let escaped = false;
    let end = -1;

    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === inString) {
          inString = null;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        inString = ch;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }

    if (end === -1) continue;
    const jsonStr = html.slice(start, end);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      continue;
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
    const rootObj = parsed as Record<string, unknown>;

    const recordEntry = (cidRaw: string, arr: unknown) => {
      if (!Array.isArray(arr)) return;
      const cid = parsePositiveInt(cidRaw);
      if (cid === undefined) return;
      const rawVote = typeof arr[0] === "number" && Number.isFinite(arr[0]) ? arr[0] : undefined;
      // ModKarma status 2 means voting is closed/archived, NOT a "+2" user vote
      const myVote = rawVote === 1 || rawVote === -1 || rawVote === 0 ? rawVote : undefined;
      const likes = typeof arr[3] === "number" && Number.isFinite(arr[3]) ? arr[3] : undefined;
      if (likes !== undefined || myVote !== undefined) {
        byCommentId.set(cid, {
          ...(likes !== undefined ? { likes } : {}),
          ...(myVote !== undefined ? { my_vote: myVote } : {}),
        });
      }
    };

    // If caller supplied targetArticleId and it exists as a comment-map object, scope strictly to it
    if (targetArticleId && targetArticleId > 0) {
      const targetVal = rootObj[String(targetArticleId)];
      if (targetVal && typeof targetVal === "object" && !Array.isArray(targetVal)) {
        detectedArticleId = targetArticleId;
        for (const [cidKey, cidVal] of Object.entries(targetVal as Record<string, unknown>)) {
          recordEntry(cidKey, cidVal);
        }
        continue;
      }
    }

    for (const [key, val] of Object.entries(rootObj)) {
      if (Array.isArray(val)) {
        // Flat commentId -> [myVote, hidden, canVote, likes] (skip sidebar [[2,0,0,0]] nested arrays)
        if (val.length > 0 && !Array.isArray(val[0])) {
          recordEntry(key, val);
        }
      } else if (val && typeof val === "object") {
        const aid = parsePositiveInt(key);
        if (aid !== undefined && detectedArticleId === undefined) {
          detectedArticleId = aid;
        }
        for (const [cidKey, cidVal] of Object.entries(val as Record<string, unknown>)) {
          recordEntry(cidKey, cidVal);
        }
      }
    }
  }

  return { articleId: detectedArticleId, byCommentId };
}

function extractCodeText($: cheerio.CheerioAPI, node: AnyNode): string {
  if (node.type === "text") {
    return ((node as { data?: string }).data ?? "").replace(/\r\n?/g, "\n");
  }
  if (node.type !== "tag") return "";
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "script" || tag === "style") return "";
  let inner = "";
  for (const child of el.children || []) {
    inner += extractCodeText($, child);
  }
  if (tag === "p" || tag === "div" || tag === "li") {
    return `${inner}\n`;
  }
  return inner;
}

function renderTable($: cheerio.CheerioAPI, tableEl: Element, ctx: NewsRenderContext): string {
  const rows: string[][] = [];
  $(tableEl)
    .find("tr")
    .each((_, tr) => {
      const cells: string[] = [];
      $(tr)
        .children("th, td")
        .each((__, cell) => {
          const text = cleanWs(renderChildren($, cell, ctx)).replace(/\|/g, "\\|");
          cells.push(text);
        });
      if (cells.length > 0) rows.push(cells);
    });
  if (rows.length === 0) return "";
  const cols = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: cols }, (_, i) => r[i] ?? "");
  const header = pad(rows[0]);
  const sep = Array.from({ length: cols }, () => "---");
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
    ...rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`),
  ];
  return `\n\n${lines.join("\n")}\n\n`;
}

function renderDefinitionList($: cheerio.CheerioAPI, dlEl: Element, ctx: NewsRenderContext): string {
  const flatItems: Element[] = [];
  for (const child of dlEl.children || []) {
    if (child.type !== "tag") continue;
    const cEl = child as Element;
    const cTag = cEl.tagName.toLowerCase();
    if (cTag === "dt" || cTag === "dd") {
      flatItems.push(cEl);
    } else if (cTag === "div") {
      for (const grand of cEl.children || []) {
        if (grand.type === "tag") {
          const gTag = (grand as Element).tagName.toLowerCase();
          if (gTag === "dt" || gTag === "dd") flatItems.push(grand as Element);
        }
      }
    }
  }

  if (flatItems.length === 0) return "";

  const pairs: Array<[string, string]> = [];
  const standalone: string[] = [];
  let pendingTerm: string | null = null;
  let pendingDefs: string[] = [];

  const flush = () => {
    if (pendingTerm !== null) {
      if (pendingDefs.length > 0) {
        const cleanTerm = pendingTerm
          .replace(/^\*\*|\*\*$/g, "")
          .replace(/:$/, "")
          .trim();
        pairs.push([cleanTerm, pendingDefs.join("; ")]);
      } else {
        const cleanTerm = pendingTerm.replace(/^\*\*|\*\*$/g, "").trim();
        standalone.push(`**${cleanTerm}**`);
      }
      pendingTerm = null;
      pendingDefs = [];
    } else if (pendingDefs.length > 0) {
      for (const d of pendingDefs) {
        standalone.push(`${standalone.length + 1}. ${d}`);
      }
      pendingDefs = [];
    }
  };

  for (const item of flatItems) {
    const tag = item.tagName.toLowerCase();
    const rawRendered = renderChildren($, item, ctx);
    if (tag === "dt") {
      const rendered = cleanWs(rawRendered);
      flush();
      if (rendered) pendingTerm = rendered;
    } else if (tag === "dd") {
      // Join `<br>`-separated lines cleanly with "; " so spec/benchmark values never glue together
      const ddParts = rawRendered
        .split("\n")
        .map((part) => cleanWs(part))
        .filter(Boolean);
      const rendered = ddParts.join("; ");
      if (rendered) pendingDefs.push(rendered);
    }
  }
  flush();

  const blocks: string[] = [];
  if (pairs.length > 0) {
    blocks.push(buildKeyValueTable(pairs, "Specification", "Details"));
  }
  if (standalone.length > 0) {
    blocks.push(standalone.join("\n\n"));
  }
  return blocks.length > 0 ? `\n\n${blocks.join("\n\n")}\n\n` : "";
}

function renderChildren($: cheerio.CheerioAPI, el: Element, ctx: NewsRenderContext): string {
  let out = "";
  for (const child of el.children || []) {
    let chunk = renderNode($, child, ctx);
    if (!chunk) continue;
    if (child.type === "text" && (out === "" || out.endsWith("\n"))) {
      chunk = chunk.replace(/^ +/, "");
    }
    out += chunk;
  }
  return out;
}

function renderNode($: cheerio.CheerioAPI, node: AnyNode, ctx: NewsRenderContext): string {
  if (node.type === "text") {
    // Collapse raw HTML source line-wraps and NBSPs like a browser (explicit <br> emits "\n")
    return ((node as { data?: string }).data ?? "").replace(/[\u200b\u00a0]/g, " ").replace(/[ \t\r\n]+/g, " ");
  }
  if (node.type !== "tag") return "";

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "script" || tag === "style" || tag === "noscript" || tag === "svg" || tag === "button") {
    return "";
  }
  if (tag === "wbr") return "";

  const $el = $(el);
  const cls = ($el.attr("class") || "").split(/\s+/).filter(Boolean);
  const classes = new Set(cls);

  // Strip article chrome, gallery counter/previews, share controls, and inline `erid:` ads
  if (
    classes.has("article-header") ||
    classes.has("article-footer") ||
    classes.has("article-gallery-previews") ||
    classes.has("article-gallery-count") ||
    classes.has("share") ||
    classes.has("social-share") ||
    classes.has("gallery-controls") ||
    classes.has("slider-nav") ||
    classes.has("copy-btn") ||
    isInlineAdElement(el)
  ) {
    return "";
  }

  if (tag === "iframe") {
    const src = ($el.attr("data-src") || $el.attr("src") || "").trim();
    if (src && (/^https?:\/\//i.test(src) || src.startsWith("//"))) {
      const abs = absolutizeUrl(src, SITE_ORIGIN + "/");
      return `\n\n[Видео](${abs})\n\n`;
    }
    return "";
  }

  // Review spec sheets & benchmark key-value blocks
  if (tag === "dl") {
    return renderDefinitionList($, el, ctx);
  }

  if (tag === "table") {
    return renderTable($, el, ctx);
  }

  if (tag === "figure") {
    const inner = normalizeMarkdown(renderChildren($, el, ctx));
    return inner ? `\n\n${inner}\n\n` : "";
  }

  if (tag === "figcaption") {
    const caption = cleanWs(renderChildren($, el, ctx));
    return caption ? `\n*${caption}*\n` : "";
  }

  if (tag === "details") {
    const summaryText = cleanWs($el.children("summary").first().text()) || "Спойлер";
    const bodyParts: string[] = [];
    for (const child of el.children || []) {
      if (child.type === "tag" && (child as Element).tagName.toLowerCase() === "summary") continue;
      bodyParts.push(renderNode($, child, ctx));
    }
    const inner = normalizeMarkdown(bodyParts.join(""));
    const quoted = inner
      .split("\n")
      .map((line) => (line ? `> ${line}` : ">"))
      .join("\n");
    return `\n\n> 📂 **[Спойлер: ${summaryText}]**\n${quoted}\n\n`;
  }

  // IPB-style post-block inside articles/comments
  if (classes.has("post-block")) {
    const titleText = cleanWs($el.children(".block-title").first().text());
    const bodyEl = $el.children(".block-body").first()[0] as Element | undefined;

    if (classes.has("spoil")) {
      const inner = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : "";
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `\n\n> 📂 **[Спойлер: ${titleText || "Спойлер"}]**\n${quoted}\n\n`;
    }
    if (classes.has("code")) {
      const rawCode = bodyEl ? extractCodeText($, bodyEl) : extractCodeText($, el);
      const codeBody = rawCode.replace(/^\n+|\n+$/g, "");
      return `\n\n\`\`\`\n${codeBody}\n\`\`\`\n\n`;
    }
    if (classes.has("quote")) {
      const inner = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : cleanWs($el.text());
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return titleText ? `\n\n> **${titleText}**:\n${quoted}\n\n` : `\n\n${quoted}\n\n`;
    }
  }

  if (tag === "blockquote") {
    const inner = normalizeMarkdown(renderChildren($, el, ctx));
    if (!inner) return "";
    const quoted = inner
      .split("\n")
      .map((line) => (line ? `> ${line}` : ">"))
      .join("\n");
    return `\n\n${quoted}\n\n`;
  }

  if (tag === "pre") {
    const codeBody = extractCodeText($, el).replace(/^\n+|\n+$/g, "");
    return `\n\n\`\`\`\n${codeBody}\n\`\`\`\n\n`;
  }

  if (tag === "code") {
    const c = $el.text();
    return c ? `\`${c}\`` : "";
  }

  if (tag === "br") return "\n";
  if (tag === "hr") return "\n\n---\n\n";

  if (tag === "img") {
    const abs = resolveImgSrc($el);
    if (!abs) return "";
    const alt = cleanWs($el.attr("alt") || $el.attr("title") || "");
    if (isTrackerOrTinyIcon($el, abs)) return "";
    const width = parsePositiveInt($el.attr("width"));
    const height = parsePositiveInt($el.attr("height"));
    addImageCandidate(ctx, {
      url: abs,
      ...(alt ? { alt } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
    });
    return `![${alt || "image"}](${abs})`;
  }

  if (tag === "a") {
    const hrefRaw = ($el.attr("href") || "").trim();
    if (!hrefRaw || hrefRaw.startsWith("#") || hrefRaw.startsWith("javascript:")) {
      return renderChildren($, el, ctx);
    }
    const abs = absolutizeUrl(hrefRaw, SITE_ORIGIN + "/");

    // Clean separator for `.article-row > a.article-col` cards ("Обсуждение на форуме — Открыть тему обсуждения")
    if (classes.has("article-col")) {
      const colTitle = cleanWs($el.find(".article-col-text").first().text());
      const colDesc = cleanWs($el.find(".article-col-description").first().text());
      if (colTitle || colDesc) {
        const label = colTitle && colDesc ? `${colTitle} — ${colDesc}` : colTitle || colDesc;
        return `\n\n[${label}](${abs})\n\n`;
      }
    }

    const childImg = $el.children("img").first();
    if (childImg.length && (IMAGE_EXT_RE.test(abs) || /4pda\.to\/s\//i.test(abs) || /4pda\.ws\//i.test(abs))) {
      const thumbUrl = resolveImgSrc(childImg);
      const alt = cleanWs(childImg.attr("alt") || $el.attr("title") || "");
      const width = parsePositiveInt(childImg.attr("width"));
      const height = parsePositiveInt(childImg.attr("height"));
      if (!isTrackerOrTinyIcon(childImg, abs)) {
        addImageCandidate(ctx, {
          url: abs,
          ...(thumbUrl && thumbUrl !== abs ? { thumbnail_url: thumbUrl } : {}),
          ...(alt ? { alt } : {}),
          ...(width ? { width } : {}),
          ...(height ? { height } : {}),
        });
      }
      return `![${alt || "image"}](${abs})`;
    }

    const inner = renderChildren($, el, ctx);
    const label = cleanWs(inner) || cleanWs($el.attr("title") || "") || abs;
    return label === abs ? abs : `[${label}](${abs})`;
  }

  if (tag === "s" || tag === "del" || tag === "strike" || /line-through/i.test($el.attr("style") || "")) {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    return inner.includes("\n") ? inner : `~~${trimmed}~~`;
  }

  if (tag === "b" || tag === "strong") {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    return trimmed && !inner.includes("\n") ? `**${trimmed}**` : inner;
  }

  if (tag === "i" || tag === "em") {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    return trimmed && !inner.includes("\n") ? `*${trimmed}*` : inner;
  }

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const text = cleanWs(renderChildren($, el, ctx));
    return text ? `\n\n${"#".repeat(level)} ${text}\n\n` : "";
  }

  if (tag === "ul" || tag === "ol") {
    const indent = "  ".repeat(ctx.listDepth);
    const nextCtx: NewsRenderContext = { ...ctx, listDepth: ctx.listDepth + 1 };
    const lines: string[] = [];
    let idx = 0;
    $el.children("li").each((_, li) => {
      idx += 1;
      const rendered = normalizeMarkdown(renderChildren($, li, nextCtx));
      if (!rendered) return;
      const prefix = `${idx}. `;
      const parts = rendered.split("\n");
      lines.push(`${indent}${prefix}${parts[0]}`);
      for (let i = 1; i < parts.length; i++) {
        lines.push(parts[i] ? `${indent}  ${parts[i]}` : "");
      }
    });
    if (lines.length === 0) return "";
    return ctx.listDepth === 0 ? `\n\n${lines.join("\n")}\n\n` : `\n${lines.join("\n")}`;
  }

  if (tag === "p") {
    const inner = renderChildren($, el, ctx);
    return inner.trim() ? `\n\n${inner.trim()}\n\n` : "";
  }

  if (tag === "div" || tag === "section") {
    const inner = renderChildren($, el, ctx);
    return inner.trim() ? `\n${inner}\n` : "";
  }

  return renderChildren($, el, ctx);
}

/**
 * Recursively parses nested comments from `div#comments > ul.comment-list` and joins
 * `ModKarma({...})` scores onto every comment.
 */
export function parseNewsComments(
  $: cheerio.CheerioAPI,
  karmaByCommentId: Map<number, { likes?: number; my_vote?: number }>,
  maxComments?: number,
): NewsComment[] {
  if (maxComments !== undefined && maxComments <= 0) return [];
  const commentsRoot = $("div#comments, #comments").first();
  if (!commentsRoot.length) return [];

  const result: NewsComment[] = [];
  const seen = new Set<number>();

  const walkList = ($ul: cheerio.Cheerio<AnyNode>, parentId: number | undefined, depth: number) => {
    $ul.children("li").each((_, liNode) => {
      if (maxComments !== undefined && result.length >= maxComments) return false;
      const $li = $(liNode);
      const $directBox = $li.children('div[id^="comment-"]').first();
      const $box = $directBox.length ? $directBox : $li;

      const boxIdAttr = $box.attr("id") || $li.attr("id") || "";
      let commentId = parsePositiveInt(boxIdAttr.replace(/^comment-/, ""));
      if (commentId === undefined) {
        const karmaAttr = $box.children(".heading").find("[data-karma]").first().attr("data-karma") || "";
        const km = karmaAttr.match(/\d+-(\d+)/);
        if (km) commentId = Number(km[1]);
      }

      if (commentId !== undefined && !seen.has(commentId)) {
        seen.add(commentId);

        // Guard against `<p class="deleted"><small>(отредактирован)</small></p>` on edited comments
        const realDeletedChild = $box.children(".deleted").filter((__, dNode) => {
          const txt = cleanWs($(dNode).text());
          return !/^\(?отредактирован\)?$/i.test(txt);
        });
        const deleted = $box.hasClass("deleted") || $li.hasClass("deleted") || realDeletedChild.length > 0;

        const $heading = $box.children(".heading").first();
        const authorIdAttr =
          parsePositiveInt($li.attr("data-author-id")) ?? parsePositiveInt($box.attr("data-author-id"));
        const avatarHref = $heading
          .find('a.comment-avatar[href*="showuser="], a[href*="showuser="]')
          .first()
          .attr("href");
        const authorId = authorIdAttr ?? extractUserIdFromHref(avatarHref);

        const author =
          cleanWs($heading.find("a.nickname, .nickname").first().text()) ||
          cleanWs($heading.find('a[href*="showuser="]').not(".comment-avatar").first().text()) ||
          (deleted ? "[Удалено]" : "Гость");

        const rawDate = cleanWs($heading.find("a.date, .date, time").first().text()) || undefined;
        const date = normalizeNewsDate(rawDate, "msk");

        // CRITICAL: use direct child `> p.content` / `> div.content` so nested replies inside
        // `> ul.comment-list` are NEVER concatenated into the parent comment body!
        const $contentNodes = $box.children("p.content, div.content");
        let text = "";
        if ($contentNodes.length) {
          const parts: string[] = [];
          $contentNodes.each((__, cNode) => {
            const subCtx: NewsRenderContext = { listDepth: 0, images: new Map() };
            const rendered = normalizeMarkdown(renderChildren($, cNode as Element, subCtx));
            if (rendered) parts.push(rendered);
          });
          text = parts.join("\n\n");
        } else if (deleted) {
          text = cleanWs($box.children("p, .deleted-text, span.deleted").first().text()) || "[Комментарий удалён]";
        }

        const karma = karmaByCommentId.get(commentId);

        result.push({
          comment_id: commentId,
          ...(parentId !== undefined ? { parent_id: parentId } : {}),
          depth,
          author,
          ...(authorId !== undefined ? { author_id: authorId } : {}),
          ...(date ? { date } : {}),
          ...(deleted ? { deleted: true } : {}),
          text,
          ...(karma?.likes !== undefined ? { likes: karma.likes } : {}),
          ...(karma?.my_vote !== undefined ? { my_vote: karma.my_vote } : {}),
        });
      }

      if (maxComments !== undefined && result.length >= maxComments) return false;

      // Recurse into nested reply lists (either direct child of `<li>` or inside `$box` if separate)
      const nextParentId = commentId ?? parentId;
      $li.children("ul.comment-list").each((__, childUl) => {
        if (maxComments !== undefined && result.length >= maxComments) return false;
        walkList($(childUl), nextParentId, depth + 1);
      });
      if ($directBox.length) {
        $directBox.children("ul.comment-list").each((__, childUl) => {
          if (maxComments !== undefined && result.length >= maxComments) return false;
          walkList($(childUl), nextParentId, depth + 1);
        });
      }
    });
  };

  commentsRoot.children("ul.comment-list").each((_, topUl) => {
    if (maxComments !== undefined && result.length >= maxComments) return false;
    walkList($(topUl), undefined, 0);
  });

  // Fallback if `ul.comment-list` is wrapped inside a helper div inside `#comments`
  if (result.length === 0) {
    const firstList = commentsRoot.find("ul.comment-list").first();
    if (firstList.length) {
      walkList(firstList, undefined, 0);
    }
  }

  return result;
}

function extractScopedArticleTags($: cheerio.CheerioAPI, bodyEl: Element | undefined): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();

  const pushTag = (raw: string) => {
    const t = cleanWs(raw);
    if (!t) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tags.push(t);
  };

  // Explicit article header/footer tag containers (safe from sidebar "Популярное" & top menu)
  $(
    '.article-footer-tags a[href*="/tag/"], .article-header .meta a[href*="/tag/"], .article-footer .meta a[href*="/tag/"], .article-tags a[href*="/tag/"], .article-meta a[href*="/tag/"], .product-detail > .meta a[href*="/tag/"], .product-detail .info-holder .meta a[href*="/tag/"]',
  ).each((_, a) => pushTag($(a).text()));

  // Scoped search within the immediate article container (explicitly stripping sidebar & related cards)
  if (tags.length === 0 && bodyEl) {
    const $container = $(bodyEl).closest(".article-container, .product-detail, .container, article, main");
    const $scope = $container.length ? $container.first() : $(bodyEl).parent();
    if ($scope.length && !$scope.is("body") && !$scope.is("html")) {
      const cloned = $scope.clone();
      cloned
        .find("aside, .sidebar, #comments, .similar, .related, .popular, .materials-box, .more-box, article.post")
        .remove();
      cloned.find('.meta a[href*="/tag/"], .tags a[href*="/tag/"], a[rel="tag"]').each((_, a) => {
        pushTag($(a).text());
      });
    }
  }

  return tags;
}

function normalizeExternalOrSiteUrl(href: string): string | undefined {
  const s = href.trim();
  if (!s || s.startsWith("#") || s.startsWith("javascript:")) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("//")) return "https:" + s;
  return absolutizeUrl(s, SITE_ORIGIN + "/");
}

/**
 * Parses a full 4PDA news article or review page (`https://4pda.to/YYYY/MM/DD/{id}/{slug}/` or `/?p={id}`).
 * Handles both modern v2 (`.article-header`, `div.article`, `.article-footer`) and legacy v1
 * (`.content-box`, `[itemprop="articleBody"]`) layouts, strips chrome/ads, converts `<dl>` spec sheets,
 * collects real images, normalizes UTC/date-only timestamps to ISO-8601, and joins nested comments
 * with scoped inline `ModKarma({...})` scores.
 */
export function parseNewsArticle(html: string, url?: string, options: NewsArticleOptions = {}): NewsArticleResult {
  const $ = cheerio.load(html);

  const rawUrl = url || $('link[rel="canonical"]').attr("href") || $('meta[property="og:url"]').attr("content") || "";
  const resolvedUrl = rawUrl ? absolutizeUrl(rawUrl, SITE_ORIGIN + "/") : `${SITE_ORIGIN}/`;

  const preArticleId =
    extractArticleIdFromUrl(resolvedUrl) ??
    parsePositiveInt($('input[name="comment_post_ID"]').first().attr("value")) ??
    parsePositiveInt($("article[itemid]").first().attr("itemid")) ??
    parsePositiveInt(($("[data-karma]").first().attr("data-karma") || "").match(/^(\d+)-/)?.[1]);

  const modKarma = parseModKarma(html, preArticleId);
  const articleId = preArticleId ?? modKarma.articleId ?? 0;

  // Title (v2 `.article-header h1` -> v1 `h1[itemprop="name"]` -> fallback)
  let title =
    cleanWs($(".article-header h1").first().text()) ||
    cleanWs($('h1[itemprop="name"], h1[itemprop="headline"]').first().text()) ||
    cleanWs($(".product-detail h1, .container h1, article h1, h1").first().text()) ||
    cleanWs($('meta[property="og:title"]').first().attr("content") || "");
  if (!title) {
    title = cleanWs($("title").first().text())
      .replace(/\s*[-—|]\s*4PDA.*$/i, "")
      .trim();
  }

  // Lead / summary (v2 `.article-header .article-anons > p`)
  const leadParts: string[] = [];
  $(".article-header .article-anons > p").each((_, p) => {
    const t = cleanWs($(p).text());
    if (t) leadParts.push(t);
  });
  let lead = leadParts.join("\n\n") || undefined;
  if (!lead) {
    const $anons = $(".article-header .article-anons, .article-anons").first();
    if ($anons.length) {
      const cloned = $anons.clone();
      cloned.find(".article-meta").remove();
      const anonsTxt = cleanWs(cloned.text());
      if (anonsTxt) lead = anonsTxt;
    }
  }

  // Published timestamp: prefer explicit UTC `meta[itemprop="datePublished"]`, then `time.article-meta-time[datatime]` (UTC)
  const $metaTime = $("time.article-meta-time").first();
  const rawPublished =
    cleanWs(
      $(
        'div.article > meta[itemprop="datePublished"], .article-header meta[itemprop="datePublished"], .product-detail meta[itemprop="datePublished"], head meta[itemprop="datePublished"], meta[itemprop="datePublished"]',
      )
        .first()
        .attr("content") || "",
    ) ||
    cleanWs($metaTime.attr("datatime") || $metaTime.attr("datetime") || $metaTime.text() || "") ||
    cleanWs(
      $(".info-holder em.date, .more-box em.date, .product-detail em.date, .article-header .date").first().text(),
    ) ||
    undefined;
  const publishedAt = normalizeNewsDate(rawPublished, "utc");

  // Author, author_id, source, source_url
  // 1) Try explicit header / v1 `.more-box` / `.info-holder` author selectors (strictly outside #comments & sidebar)
  const $authorLink = $(
    '.article-header .article-meta-author a, .article-meta-author a, .article-header .autor a, .article-header [itemprop="author"] a, .article-author a[href*="showuser="], .product-detail .more-box span.name a[href*="showuser="], .product-detail .info-holder .name a[href*="showuser="], .info-holder .autor a[href*="showuser="], .product-detail span.name a[href*="showuser="]',
  ).first();
  let author =
    cleanWs($authorLink.text()) ||
    cleanWs(
      $(
        ".article-header .article-meta-author, .article-meta-author, .product-detail .info-holder .name, .info-holder .autor",
      )
        .first()
        .text(),
    ) ||
    undefined;
  let authorId = extractUserIdFromHref($authorLink.attr("href"));

  let source: string | undefined;
  let sourceUrl: string | undefined;

  // 2) Modern v2 `.article-footer` metadata (`Автор: ...`, `Источник: ...`)
  $(".article-footer .article-footer-item").each((_, itemNode) => {
    const $item = $(itemNode);
    const txt = cleanWs($item.text());
    if (!txt) return;

    if (!author && /^Автор\s*:/i.test(txt)) {
      const aLink = $item.find('a[href*="showuser="]').first();
      const extracted = txt.replace(/^Автор\s*:\s*/i, "").trim();
      if (extracted) author = extracted;
      if (authorId === undefined) authorId = extractUserIdFromHref(aLink.attr("href"));
      return;
    }

    if (!source && ($item.hasClass("article-footer-item-source") || /^Источник\s*:/i.test(txt))) {
      const $sLink = $item.find("a[href]").first();
      const sName = cleanWs($sLink.text()) || txt.replace(/^Источник\s*:\s*/i, "").trim();
      if (sName) source = sName;
      const sHref = $sLink.attr("href");
      if (sHref) sourceUrl = normalizeExternalOrSiteUrl(sHref);
    }
  });

  // 3) Legacy v1 source fallback (`p.mb_source`)
  if (!source) {
    const $v1Source = $("div.content-box p.mb_source, p.mb_source").first();
    if ($v1Source.length) {
      const $sLink = $v1Source.find("a[href]").first();
      const sName =
        cleanWs($sLink.text()) ||
        cleanWs($v1Source.text())
          .replace(/^Источник\s*:\s*/i, "")
          .trim();
      if (sName) source = sName;
      const sHref = $sLink.attr("href");
      if (sHref) sourceUrl = normalizeExternalOrSiteUrl(sHref);
    }
  }

  // Cover image
  let coverImage: string | undefined;
  const coverRaw =
    ($('link[rel="image_src"]').first().attr("href") || "").trim() ||
    ($('meta[property="og:image"]').first().attr("content") || "").trim();
  if (coverRaw && !coverRaw.startsWith("data:")) {
    coverImage = absolutizeUrl(coverRaw, SITE_ORIGIN + "/");
  } else {
    const $coverImg = $(
      '.article-header .article-img img, .product-detail .photo img[itemprop="image"], .photo img[itemprop="image"]',
    ).first();
    if ($coverImg.length) coverImage = resolveImgSrc($coverImg);
  }

  // Body container (modern v2 `div.article`, legacy v1 `div.content-box` / `[itemprop="articleBody"]`)
  const $body = $("div.article").first().length
    ? $("div.article").first()
    : $('[itemprop="articleBody"]').first().length
      ? $('[itemprop="articleBody"]').first()
      : $("div.content-box").first().length
        ? $("div.content-box").first()
        : $("article .content").first();
  const bodyEl = $body.length ? ($body[0] as Element) : undefined;

  // Scoped tags (never sidebar "Популярное" or top navigation menu!)
  const tags = extractScopedArticleTags($, bodyEl);

  // Convert body to Markdown + collect real images (chrome, gallery counter, and erid ads are skipped inside renderNode)
  const ctx: NewsRenderContext = {
    listDepth: 0,
    images: new Map(),
  };
  let text = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : "";

  let textTruncated: boolean | undefined;
  let textLength: number | undefined;
  if (options.max_text_length && options.max_text_length > 0) {
    const tr = truncateText(text, options.max_text_length);
    text = tr.text;
    if (tr.truncated) {
      textTruncated = true;
      textLength = tr.originalLength;
    }
  }

  // Comments + scoped ModKarma score join
  const includeComments = options.include_comments !== false;
  const comments = includeComments ? parseNewsComments($, modKarma.byCommentId, options.max_comments) : undefined;

  // Comments count (v2 `.article-meta-comment` + v1 `.more-box .number a` / `.b-count`)
  const commentsCountRaw = cleanWs(
    $(
      ".article-meta-comment a, .article-meta-comment, .product-detail .more-box .number a, .more-box .number a, .info-holder .b-count, .product-detail a.v-count",
    )
      .first()
      .text(),
  );
  const ccMatch = commentsCountRaw.match(/\d+/);
  let commentsCount = ccMatch ? Number(ccMatch[0]) : undefined;
  if (commentsCount === undefined && comments && comments.length > 0) {
    commentsCount = comments.length;
  }

  const images = Array.from(ctx.images.values());

  return {
    article_id: articleId,
    title,
    url: resolvedUrl,
    ...(lead ? { lead } : {}),
    ...(publishedAt ? { published_at: publishedAt } : {}),
    ...(author ? { author } : {}),
    ...(authorId !== undefined ? { author_id: authorId } : {}),
    ...(source ? { source } : {}),
    ...(sourceUrl ? { source_url: sourceUrl } : {}),
    ...(commentsCount !== undefined ? { comments_count: commentsCount } : {}),
    ...(coverImage ? { cover_image: coverImage } : {}),
    ...(tags.length ? { tags } : {}),
    text,
    ...(textTruncated ? { text_truncated: true, text_length: textLength } : {}),
    ...(images.length ? { images } : {}),
    ...(comments && comments.length ? { comments } : {}),
  };
}
