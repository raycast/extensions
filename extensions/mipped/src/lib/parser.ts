import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import {
  buildSafeCodeBlock,
  escapeMarkdownCell,
  escapeMarkdownLinkLabel,
  inlineCode,
  sanitizeMarkdownForRaycast,
} from "./markdown";
import type {
  ActivityFeedItem,
  AlertItem,
  AuthorStats,
  BookmarkItem,
  DirectMessagePost,
  DirectMessageSummary,
  DirectMessageThread,
  ForumCategory,
  ForumPost,
  ForumPrefix,
  HideBlock,
  HideRequirement,
  PollOption,
  SearchItem,
  SpoilersMode,
  TagSummary,
  ThreadInfo,
  ThreadPoll,
  ThreadSummary,
  UserProfile,
} from "./types";
import { absolutizeUrl, extractConversationId, extractIdFromSegment, extractPostId, normalizeThreadRef } from "./urls";

const RUSSIAN_MONTHS: Record<string, number> = {
  янв: 1,
  фев: 2,
  мар: 3,
  апр: 4,
  май: 5,
  мая: 5,
  июн: 6,
  июл: 7,
  авг: 8,
  сен: 9,
  окт: 10,
  ноя: 11,
  дек: 12,
};

function cleanWs(s: string): string {
  return s
    .replace(/\u200b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseIntStat(val: string | undefined): number {
  const cleaned = (val || "").replace(/[^\d]/g, "");
  return cleaned ? Number(cleaned) : 0;
}

export function parseRussianDateDaysAgo(dateStr?: string | null): number | undefined {
  if (!dateStr) return undefined;
  const s = dateStr.trim().toLowerCase();
  const m1 = s.match(/(\d{1,2})\s+([а-яё]{3})[а-яё]*\s+(\d{4})/);
  if (m1) {
    const mon = RUSSIAN_MONTHS[m1[2]];
    if (mon) {
      const d = Date.UTC(Number(m1[3]), mon - 1, Number(m1[1]));
      return Math.max(0, Math.floor((Date.now() - d) / 86_400_000));
    }
  }
  const m2 = s.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  if (m2) {
    const d = Date.UTC(Number(m2[3]), Number(m2[2]) - 1, Number(m2[1]));
    return Math.max(0, Math.floor((Date.now() - d) / 86_400_000));
  }
  return undefined;
}

export function extractPageAuthMeta(html: string): {
  loggedIn: boolean;
  csrf: string;
  username?: string;
  userId?: number;
  unreadTotal: number;
} {
  const $ = cheerio.load(html);
  const htmlEl = $("html").first();
  const loggedIn = String(htmlEl.attr("data-logged-in") || "").toLowerCase() === "true";
  let csrf = String(htmlEl.attr("data-csrf") || "");
  if (!csrf) {
    csrf = String($('input[name="_xfToken"]').first().attr("value") || "");
  }
  const userNav = $(".p-navgroup-link--user").first();
  const username = cleanWs(userNav.attr("title") || userNav.text() || "") || undefined;
  const badge = String(userNav.attr("data-badge") || "0").trim();
  const unreadTotal = /^\d+$/.test(badge) ? Number(badge) : 0;
  const avatarUid = $(".p-navgroup-link--user [data-user-id]").first().attr("data-user-id");
  const userId = avatarUid && /^\d+$/.test(avatarUid) ? Number(avatarUid) : undefined;

  return { loggedIn, csrf, username, userId, unreadTotal };
}

/**
 * Extracts a human-readable XenForo error message from an HTML error page (if present).
 */
export function extractXenForoErrorMessage(html: string): string | null {
  if (!html || !html.includes("<")) return null;
  const $ = cheerio.load(html);
  const blockMsg = cleanWs(
    $(".blockMessage--error, .blockMessage--important, .p-body-content .blockMessage").first().text(),
  );
  if (blockMsg) return blockMsg;
  if ($('form[action*="/login/login"]').length > 0) {
    return "You must be signed in to Mipped to perform this action.";
  }
  return null;
}

function parseHideRequirements(titleText: string): HideRequirement[] {
  const reqs: HideRequirement[] = [];
  const patterns: Array<[string, RegExp]> = [
    ["posts", /(\d+)\s*(?:пост|сообщен)[а-яёa-z]*\s*\(У вас:\s*(\d+)\)/i],
    ["likes", /(\d+)\s*(?:лайк|симпат|реакц)[а-яёa-z]*\s*\(У вас:\s*(\d+)\)/i],
    ["days", /(\d+)\s*дн[а-яёa-z]*(?:\s+регистрации)?\s*\(У вас:\s*(\d+)\)/i],
    ["reputation", /(\d+)\s*репутац[а-яёa-z]*\s*\(У вас:\s*(\d+)\)/i],
  ];
  for (const [metric, re] of patterns) {
    const m = titleText.match(re);
    if (m) reqs.push({ metric, required: Number(m[1]), current: Number(m[2]) });
  }
  const mUsers = titleText.match(/(?:Скрытое содержимое|Контент)\s+(?:доступно\s+)?для\s+пользовател[яей]+:\s*(.+)/i);
  if (mUsers) reqs.push({ metric: "users", required: mUsers[1].trim() });
  return reqs;
}

function normalizeMarkdown(md: string): string {
  let inCode = false;
  const cleaned = md
    .replace(/\u200b/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => {
      if (l.trimStart().startsWith("```")) {
        inCode = !inCode;
        return l.trim();
      }
      return inCode ? l.trimEnd() : l.replace(/^\t+/, "").trimEnd();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return sanitizeMarkdownForRaycast(cleaned);
}

interface BbConvertContext {
  includeQuotes: boolean;
  spoilersMode: SpoilersMode;
  hides: HideBlock[];
  links: Set<string>;
  images: Set<string>;
}

function renderTable($: cheerio.CheerioAPI, tableEl: Element, ctx: BbConvertContext): string {
  const rows: string[][] = [];
  $(tableEl)
    .find("tr")
    .each((_, tr) => {
      const cells: string[] = [];
      $(tr)
        .children("th, td")
        .each((__, cell) => {
          const txt = escapeMarkdownCell(cleanWs(renderChildren($, cell, ctx)));
          cells.push(txt);
        });
      if (cells.length) rows.push(cells);
    });
  if (!rows.length) return "";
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

function renderChildren($: cheerio.CheerioAPI, el: Element, ctx: BbConvertContext): string {
  let out = "";
  for (const child of el.children || []) {
    out += renderNode($, child, ctx);
  }
  return out;
}

function renderNode($: cheerio.CheerioAPI, node: AnyNode, ctx: BbConvertContext): string {
  if (node.type === "text") {
    const data = (node as { data?: string }).data ?? "";
    return data.replace(/\r\n?/g, "\n");
  }
  if (node.type !== "tag") return "";

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "script" || tag === "style" || tag === "noscript") return "";

  const $el = $(el);
  const classAttr = $el.attr("class") || "";
  const classes = new Set(classAttr.split(/\s+/).filter(Boolean));

  if (classes.has("u-anchorTarget") || classes.has("hoverLink") || classes.has("js-expandLink")) {
    return "";
  }

  // Merged double-post timestamp divider
  if (classes.has("kl_amdp_merge_message")) {
    const t = $el.find("time").first();
    const ts =
      t.attr("datetime") ||
      cleanWs(`${t.attr("data-date") || ""} ${t.attr("data-time") || ""}`) ||
      cleanWs($el.text()).replace(/^-+\s*|\s*-+$/g, "");
    return `\n\n*(Added: ${ts})*\n\n`;
  }

  // Unauthenticated [MMO] Hide
  if (classes.has("block-mhhide")) {
    const msg = cleanWs($el.text());
    ctx.hides.push({ status: "locked_unauthenticated", title: msg || "Hidden Content" });
    return `\n> **[Hidden Content — Sign-In Required]**: ${msg}\n`;
  }

  // Authenticated [MMO] Hide
  if (classes.has("bbCodeBlock--hide")) {
    const titleEl = $el.children(".bbCodeBlock-title").first();
    const title =
      cleanWs((titleEl.length ? titleEl : $el.find(".bbCodeBlock-title").first()).text()) || "Hidden Content";
    const isHidden = classes.has("bbCodeBlock--hidden");
    const contentEl = $el.children(".bbCodeBlock-content").first()[0] as Element | undefined;
    const reqs = parseHideRequirements(title);

    if (!isHidden && contentEl) {
      const inner = normalizeMarkdown(renderChildren($, contentEl, ctx));
      ctx.hides.push({ status: "unlocked", title, ...(reqs.length ? { requirements: reqs } : {}) });
      const quoted = inner
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
      return `\n> **[Hidden Content — Unlocked]** (${title})\n${quoted}\n`;
    }
    ctx.hides.push({ status: "locked_requirements", title, ...(reqs.length ? { requirements: reqs } : {}) });
    return `\n> **[Hidden Content — Locked]**: ${title}\n`;
  }

  // Quotes
  if (classes.has("bbCodeBlock--quote") || tag === "blockquote") {
    if (!ctx.includeQuotes) return "";
    const qAuthor = ($el.attr("data-quote") || "").trim();
    const srcAttr = $el.attr("data-source") || "";
    const qPostId = srcAttr.match(/post:\s*(\d+)/)?.[1];
    const bodyEl = ($el.find(".bbCodeBlock-expandContent").first()[0] ||
      $el.find(".bbCodeBlock-content").first()[0]) as Element | undefined;
    const subCtx: BbConvertContext = {
      includeQuotes: false,
      spoilersMode: ctx.spoilersMode,
      hides: [],
      links: new Set(),
      images: new Set(),
    };
    const qText = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, subCtx)) : cleanWs($el.text());
    const header = (qAuthor ? `**${qAuthor}**` : "**Quote**") + (qPostId ? ` (#${qPostId})` : "");
    const lines = qText
      .split("\n")
      .map((l) => (l ? `> ${l}` : ">"))
      .join("\n");
    return `\n> ${header}:\n${lines}\n\n`;
  }

  // Spoilers (respects Summary / Expand All / Hide Spoilers setting)
  if (classes.has("bbCodeSpoiler")) {
    const spTitle = cleanWs($el.find(".bbCodeSpoiler-button-title").first().text()) || "Spoiler";
    const spBody = ($el.find(".bbCodeSpoiler-content .bbCodeBlock-content").first()[0] ||
      $el.find(".bbCodeSpoiler-content").first()[0]) as Element | undefined;
    const inner = spBody ? normalizeMarkdown(renderChildren($, spBody, ctx)) : "";

    if (ctx.spoilersMode === "none") {
      return `\n> **[Spoiler: ${spTitle}]** *(hidden)*\n`;
    }
    if (ctx.spoilersMode === "summary") {
      const charCount = inner.length;
      return `\n> **[Spoiler: ${spTitle}]** *(collapsed, ${charCount.toLocaleString("en-US")} chars — switch Spoilers mode to Expand All to view)*\n`;
    }
    const lines = inner
      .split("\n")
      .map((l) => (l ? `> ${l}` : ">"))
      .join("\n");
    return `\n> **[Spoiler: ${spTitle}]**\n${lines}\n`;
  }

  // Code block
  if (classes.has("bbCodeBlock--code")) {
    const codeText = ($el.find("code").first().text() || $el.find("pre").first().text() || $el.text()).replace(
      /^\r?\n|\r?\n$/g,
      "",
    );
    return `\n${buildSafeCodeBlock(codeText)}\n`;
  }

  // Table
  if (tag === "table") {
    return renderTable($, el, ctx);
  }

  // Image wrapper
  if (classes.has("bbImageWrapper")) {
    const img = $el.find("img").first();
    const src = absolutizeUrl($el.attr("data-src") || img.attr("data-url") || img.attr("src"));
    const alt = escapeMarkdownLinkLabel(cleanWs($el.attr("title") || img.attr("alt") || "Image")) || "Image";
    if (src && /^https?:\/\//i.test(src)) {
      ctx.images.add(src);
      return `![${alt}](${src})`;
    }
    return "";
  }

  if (tag === "img") {
    if (classes.has("smilie")) return $el.attr("alt") || $el.attr("data-shortname") || "";
    const src = absolutizeUrl($el.attr("data-url") || $el.attr("data-src") || $el.attr("src"));
    const alt = escapeMarkdownLinkLabel(cleanWs($el.attr("alt") || "Image")) || "Image";
    if (src && /^https?:\/\//i.test(src)) {
      ctx.images.add(src);
      return `![${alt}](${src})`;
    }
    return "";
  }

  if (tag === "br") return "\n";

  if (tag === "code") {
    const c = $el.text();
    return c ? inlineCode(c) : "";
  }

  // Strikethrough (useful for expired deals/prices)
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

  if (tag === "a") {
    const hrefRaw = ($el.attr("href") || "").trim();
    const inner = renderChildren($, el, ctx);
    if (!hrefRaw || hrefRaw.startsWith("#") || /^(?:javascript|vbscript|data):/i.test(hrefRaw)) return inner;
    const abs = absolutizeUrl(hrefRaw);
    if (!abs.includes("/f/goto/post")) ctx.links.add(abs);
    const label = escapeMarkdownLinkLabel(cleanWs(inner)) || abs;
    return label === abs ? abs : `[${label}](${abs})`;
  }

  if (/^h[1-6]$/.test(tag)) {
    const lvl = Number(tag[1]);
    const text = cleanWs(renderChildren($, el, ctx));
    return text ? `\n${"#".repeat(lvl)} ${text}\n` : "";
  }

  if (tag === "ul" || tag === "ol") {
    const ordered = tag === "ol";
    const items: string[] = [];
    $el.children("li").each((idx, li) => {
      const txt = cleanWs(renderChildren($, li, ctx));
      // Use Unicode bullet instead of hyphen list markers so Raycast for Windows never draws red accent dots.
      if (txt) items.push(`${ordered ? `${idx + 1}. ` : "• "}${txt}`);
    });
    return items.length ? `\n${items.join("\n")}\n` : "";
  }

  if (tag === "p") {
    return `\n${renderChildren($, el, ctx)}\n`;
  }

  return renderChildren($, el, ctx);
}

function parseAuthorExtras($: cheerio.CheerioAPI, article: cheerio.Cheerio<AnyNode>): AuthorStats | undefined {
  const stats: AuthorStats = {};
  article.find(".message-userExtras dl.pairs").each((_, dl) => {
    const label = cleanWs($(dl).find("dt").text()).toLowerCase();
    const val = parseIntStat($(dl).find("dd").text());
    if (label.includes("дней") || label.includes("days")) stats.days = val;
    else if (label.includes("сообщен") || label.includes("messages")) stats.messages = val;
    else if (label.includes("реакц") || label.includes("симпат") || label.includes("reaction")) stats.reactions = val;
    else if (label.includes("репутац") || label.includes("reputation")) stats.reputation = val;
  });
  return Object.keys(stats).length ? stats : undefined;
}

export interface ParsePostOptions {
  threadId?: number;
  page?: number;
  includeQuotes?: boolean;
  includeAuthorStats?: boolean;
  spoilersMode?: SpoilersMode;
  maxPostLength?: number;
}

export function parsePostArticle($: cheerio.CheerioAPI, el: Element, opts: ParsePostOptions = {}): ForumPost | null {
  const $art = $(el);
  const rawDc = $art.attr("data-content") || $art.attr("id") || $art.attr("itemid") || "";
  let postId: number;
  try {
    postId = extractPostId(rawDc);
  } catch {
    return null;
  }

  const userA = $art.find(".message-userDetails a.username, a.username").first();
  const author = ($art.attr("data-author") || cleanWs(userA.text()) || "Guest").trim();
  const uidStr = userA.attr("data-user-id") || "";
  const authorId = /^\d+$/.test(uidStr) ? Number(uidStr) : undefined;

  let permalink = `https://mipped.com/f/posts/${postId}/`;
  let number: string | undefined;
  $art.find(".message-attribution-opposite a").each((_, a) => {
    const href = $(a).attr("href") || "";
    const txt = cleanWs($(a).text());
    if (href.includes("/post-") || txt.startsWith("#")) {
      if (href) permalink = absolutizeUrl(href);
      if (txt.startsWith("#")) {
        number = txt;
        return false;
      }
    }
  });

  let threadId = opts.threadId;
  if (!threadId && permalink.includes("/threads/")) {
    threadId = normalizeThreadRef(permalink).threadId ?? undefined;
  }

  const timeEl = $art.find(".message-attribution-main time, time").first();
  const createdAt = timeEl.attr("datetime") || cleanWs(timeEl.text()) || "";
  const tsRaw = timeEl.attr("data-timestamp") || timeEl.attr("data-time") || "";
  const timestamp = /^\d+$/.test(tsRaw) ? Number(tsRaw) : undefined;

  const editTimeEl = $art.find(".message-lastEdit time").first();
  const editedAt = editTimeEl.length ? editTimeEl.attr("datetime") || cleanWs(editTimeEl.text()) : undefined;

  const bodyEl = ($art.find(".message-body .bbWrapper").first()[0] || $art.find(".bbWrapper").first()[0]) as
    Element | undefined;

  const ctx: BbConvertContext = {
    includeQuotes: opts.includeQuotes ?? true,
    spoilersMode: opts.spoilersMode ?? "summary",
    hides: [],
    links: new Set(),
    images: new Set(),
  };

  let text = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : "";

  const attachments: Array<{ url: string; name?: string }> = [];
  const seenAtt = new Set<string>();
  $art.find(".message-attachments a[href*='/attachments/']").each((_, a) => {
    const url = absolutizeUrl($(a).attr("href"));
    if (!url || seenAtt.has(url)) return;
    seenAtt.add(url);
    const name = cleanWs($(a).attr("title") || $(a).find("img").attr("alt") || $(a).text()) || undefined;
    attachments.push({ url, ...(name ? { name } : {}) });
    if (/\.(?:jpe?g|png|webp|gif)\b/i.test(url) || $(a).find("img").length > 0) {
      ctx.images.add(url);
    } else {
      ctx.links.add(url);
    }
  });

  const reactions = cleanWs($art.find(".reactionsBar").first().text()) || undefined;

  const maxLen = opts.maxPostLength ?? 0;
  let textTruncated: true | undefined;
  let textLength: number | undefined;
  if (maxLen > 0 && text.length > maxLen) {
    textLength = text.length;
    text = `${text.slice(0, maxLen)}…`;
    textTruncated = true;
  }

  const authorStats = opts.includeAuthorStats ? parseAuthorExtras($, $art) : undefined;

  return {
    post_id: postId,
    ...(threadId ? { thread_id: threadId } : {}),
    ...(opts.page ? { page: opts.page } : {}),
    ...(number ? { number } : {}),
    author,
    ...(authorId ? { author_id: authorId } : {}),
    ...(authorStats ? { author_stats: authorStats } : {}),
    created_at: createdAt,
    ...(timestamp ? { timestamp } : {}),
    ...(editedAt ? { edited_at: editedAt } : {}),
    permalink,
    text,
    ...(textTruncated ? { text_truncated: true, text_length: textLength } : {}),
    ...(ctx.hides.length ? { hides: ctx.hides } : {}),
    ...(ctx.links.size ? { links: Array.from(ctx.links) } : {}),
    ...(ctx.images.size ? { images: Array.from(ctx.images) } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(reactions ? { reactions } : {}),
  };
}

function parsePoll($: cheerio.CheerioAPI): ThreadPoll | undefined {
  const form = $("form[action*='/poll/vote'], .block[data-xf-init*='poll'], .pollResult").first();
  const container = form.length ? (form.closest(".block").length ? form.closest(".block") : form) : $();
  if (!container.length) return undefined;

  const question = cleanWs(container.find(".block-header, h2").first().text());
  if (!question) return undefined;

  const responseInputs = container.find('input[name="responses[]"]');
  const canVote = responseInputs.length > 0 || container.find('button[type="submit"]').length > 0;
  const multiple =
    responseInputs.filter((_, inp) => ($(inp).attr("type") || "").toLowerCase() === "checkbox").length > 0;
  const options: PollOption[] = [];

  container.find("li.pollResult, ul.listPlain > li, .block-row").each((_, li) => {
    const $li = $(li);
    const input = $li.find('input[name="responses[]"]').first();
    const idVal = input.attr("value");
    const id = idVal && /^\d+$/.test(idVal) ? Number(idVal) : null;
    const labelText = cleanWs($li.find(".pollResult-response, .iconic-label, label").first().text());
    if (!labelText) return;
    const votes = cleanWs($li.find(".pollResult-votes").first().text()) || undefined;
    const percent = cleanWs($li.find(".pollResult-percentage").first().text()) || undefined;
    options.push({ id, text: labelText, ...(votes ? { votes } : {}), ...(percent ? { percent } : {}) });
  });

  if (!options.length) return undefined;
  const totalVotes = cleanWs(container.find(".pollResult-voters, .block-footer-counter").first().text()) || undefined;
  return {
    question,
    ...(totalVotes ? { total_votes: totalVotes } : {}),
    can_vote: canVote,
    ...(multiple ? { multiple: true } : {}),
    options,
  };
}

export function parseMaxPage($: cheerio.CheerioAPI, fallbackCurrent = 1): number {
  let maxPage = fallbackCurrent;
  $(".pageNav-main a, .pageNavSimple a").each((_, a) => {
    const txt = cleanWs($(a).text());
    if (/^\d+$/.test(txt)) maxPage = Math.max(maxPage, Number(txt));
    const href = $(a).attr("href") || "";
    const m = href.match(/\/page-(\d+)/);
    if (m) maxPage = Math.max(maxPage, Number(m[1]));
    const qm = href.match(/[?&]page=(\d+)/);
    if (qm) maxPage = Math.max(maxPage, Number(qm[1]));
  });
  return maxPage;
}

export function parseThreadPage(
  html: string,
  fallbackUrl = "",
  opts: Omit<ParsePostOptions, "threadId" | "page"> = {},
): { info: ThreadInfo; posts: ForumPost[] } {
  const $ = cheerio.load(html);
  const canonHref = absolutizeUrl($('link[rel="canonical"]').attr("href"));
  const refUrl = canonHref || fallbackUrl;

  const htmlEl = $("html").first();
  const ck = htmlEl.attr("data-content-key") || "";
  const nk = htmlEl.attr("data-container-key") || "";
  let threadId = ck.match(/thread-(\d+)/)?.[1] ? Number(ck.match(/thread-(\d+)/)![1]) : undefined;
  const nodeId = nk.match(/node-(\d+)/)?.[1] ? Number(nk.match(/node-(\d+)/)![1]) : undefined;

  let canonicalUrl = refUrl;
  if (refUrl.includes("/threads/")) {
    const norm = normalizeThreadRef(refUrl);
    canonicalUrl = norm.url;
    if (!threadId && norm.threadId) threadId = norm.threadId;
  }

  const h1 = $("h1.p-title-value").first();
  let prefix: string | undefined;
  let title = "";
  if (h1.length) {
    const prefEl = h1.find(".label").first();
    if (prefEl.length) {
      prefix = cleanWs(prefEl.text()) || undefined;
      const full = cleanWs(h1.text());
      title = prefix && full.startsWith(prefix) ? full.slice(prefix.length).trim() : full;
    } else {
      title = cleanWs(h1.text());
    }
  }
  if (!title) title = cleanWs($("title").text()).split("|")[0].trim() || "Untitled Thread";

  const breadcrumbs: string[] = [];
  $("ul.p-breadcrumbs span[itemprop='name']").each((_, sp) => {
    const t = cleanWs($(sp).text());
    if (t && !breadcrumbs.includes(t)) breadcrumbs.push(t);
  });

  const desc = $(".p-description").first();
  const authorA = desc.find("a.username").first();
  const author = cleanWs(authorA.text()) || undefined;
  const authorUidStr = authorA.attr("data-user-id") || "";
  const authorId = /^\d+$/.test(authorUidStr) ? Number(authorUidStr) : undefined;
  const tm = desc.find("time").first();
  const createdAt = tm.length ? tm.attr("datetime") || cleanWs(tm.text()) : undefined;

  let currentPage = 1;
  const curText = cleanWs($(".pageNav-page--current a").first().text());
  if (/^\d+$/.test(curText)) {
    currentPage = Number(curText);
  } else {
    const mp = refUrl.match(/\/page-(\d+)/) || fallbackUrl.match(/\/page-(\d+)/);
    if (mp) currentPage = Number(mp[1]);
  }
  const totalPages = parseMaxPage($, currentPage);

  const isLocked = $(".blockStatus-message--locked").length > 0;
  const watchBtnText = cleanWs($('a[href*="/watch"]').first().text()).toLowerCase();
  const isWatched = watchBtnText.includes("перестать") || watchBtnText.includes("unwatch");

  const tags: string[] = [];
  $(".tagList a.tagItem").each((_, a) => {
    const t = cleanWs($(a).text());
    if (t) tags.push(t);
  });

  const poll = parsePoll($);

  const posts: ForumPost[] = [];
  $("article.message--post").each((_, art) => {
    const p = parsePostArticle($, art, {
      ...opts,
      threadId,
      page: currentPage,
    });
    if (p) posts.push(p);
  });

  const info: ThreadInfo = {
    thread_id: threadId || 0,
    ...(nodeId ? { node_id: nodeId } : {}),
    title,
    ...(prefix ? { prefix } : {}),
    url: canonicalUrl,
    breadcrumbs,
    ...(author ? { author } : {}),
    ...(authorId ? { author_id: authorId } : {}),
    ...(createdAt ? { created_at: createdAt } : {}),
    total_pages: totalPages,
    current_page: currentPage,
    is_locked: isLocked,
    is_watched: isWatched,
    ...(tags.length ? { tags } : {}),
    ...(poll ? { poll } : {}),
    ...(currentPage === 1 && posts[0] ? { first_post: posts[0] } : {}),
  };

  return { info, posts };
}

export function parseForumCategories(html: string): ForumCategory[] {
  const $ = cheerio.load(html);
  const categories: ForumCategory[] = [];
  const seen = new Set<string>();

  const pushCat = (c: ForumCategory) => {
    const key = `${c.node_id}|${c.url}`;
    if (seen.has(key)) return;
    seen.add(key);
    categories.push(c);
  };

  const blocks = $(".block--category").length ? $(".block--category") : $(".block");
  blocks.each((_, block) => {
    const $block = $(block);
    const parentCategory =
      cleanWs($block.find(".block-header .uix_categoryTitle, .block-header a, .block-header").first().text()) ||
      undefined;

    $block.find(".node--forum, .node--link").each((__, node) => {
      const $node = $(node);
      const cls = ($node.attr("class") || "").split(/\s+/);
      const idClass = cls.find((c) => /^node--id\d+$/.test(c));
      const nodeId = idClass ? Number(idClass.slice("node--id".length)) : 0;

      const titleA = $node.find(".node-title a").first();
      if (!titleA.length) return;
      const title = cleanWs(titleA.text());
      const href = titleA.attr("href") || "";
      const url = absolutizeUrl(href);
      const slug = href.match(/\/forums\/([^/?#]+)/)?.[1] || String(nodeId);

      const dds = $node
        .find(".node-stats dd")
        .map((___, dd) => cleanWs($(dd).text()))
        .get();
      const latestTitle = cleanWs($node.find(".node-extra-title a").first().text()) || undefined;

      pushCat({
        node_id: nodeId || extractIdFromSegment(slug) || 0,
        title,
        slug,
        url,
        ...(parentCategory ? { parent_category: parentCategory } : {}),
        ...(dds[0] ? { threads: dds[0] } : {}),
        ...(dds[1] ? { messages: dds[1] } : {}),
        ...(latestTitle ? { latest_thread: latestTitle } : {}),
        ...(cls.includes("node--unread") ? { unread: true } : {}),
      });

      $node.find("a.subNodeLink").each((___, subA) => {
        const $sub = $(subA);
        const subHref = $sub.attr("href") || "";
        if (!subHref.includes("/forums/")) return;
        const subSlug = subHref.match(/\/forums\/([^/?#]+)/)?.[1] || "";
        const subTitle = cleanWs($sub.text());
        if (!subTitle || !subSlug) return;
        pushCat({
          node_id: extractIdFromSegment(subSlug) || 0,
          title: subTitle,
          slug: subSlug,
          url: absolutizeUrl(subHref),
          ...(parentCategory ? { parent_category: parentCategory } : {}),
          parent_forum: title,
          is_subforum: true,
        });
      });
    });
  });

  return categories;
}

export function parseForumPage(html: string): {
  forum_title?: string;
  node_id?: number;
  subforums: ForumCategory[];
  prefixes: ForumPrefix[];
  threads: ThreadSummary[];
  total_pages: number;
  is_watched: boolean;
} {
  const $ = cheerio.load(html);
  const forumTitle = cleanWs($("h1.p-title-value").first().text()) || undefined;
  const nk = $("html").first().attr("data-container-key") || "";
  const nodeId = nk.match(/node-(\d+)/)?.[1] ? Number(nk.match(/node-(\d+)/)![1]) : undefined;

  const watchBtnText = cleanWs($('a[href*="/watch"]').first().text()).toLowerCase();
  const isWatched = watchBtnText.includes("перестать") || watchBtnText.includes("unwatch");

  const subforums: ForumCategory[] = [];
  const seenSub = new Set<string>();
  $(".node--forum").each((_, node) => {
    const $node = $(node);
    const cls = ($node.attr("class") || "").split(/\s+/);
    const idClass = cls.find((c) => /^node--id\d+$/.test(c));
    const nid = idClass ? Number(idClass.slice("node--id".length)) : 0;
    const titleA = $node.find(".node-title a").first();
    if (!titleA.length) return;
    const href = titleA.attr("href") || "";
    const url = absolutizeUrl(href);
    if (seenSub.has(url)) return;
    seenSub.add(url);
    const slug = href.match(/\/forums\/([^/?#]+)/)?.[1] || String(nid);
    const dds = $node
      .find(".node-stats dd")
      .map((__, dd) => cleanWs($(dd).text()))
      .get();
    subforums.push({
      node_id: nid || extractIdFromSegment(slug) || 0,
      title: cleanWs(titleA.text()),
      slug,
      url,
      ...(dds[0] ? { threads: dds[0] } : {}),
      ...(dds[1] ? { messages: dds[1] } : {}),
    });
  });

  const prefixes: ForumPrefix[] = [];
  const seenPref = new Set<number>();
  $('select[name="prefix_id"] option').each((_, opt) => {
    const val = $(opt).attr("value") || "";
    const id = /^\d+$/.test(val) ? Number(val) : 0;
    const title = cleanWs($(opt).text());
    if (id > 0 && title && !seenPref.has(id)) {
      seenPref.add(id);
      prefixes.push({ id, title });
    }
  });

  const threads = parseThreadList($, forumTitle);
  const totalPages = parseMaxPage($, 1);

  return {
    forum_title: forumTitle,
    node_id: nodeId,
    subforums,
    prefixes,
    threads,
    total_pages: totalPages,
    is_watched: isWatched,
  };
}

export function parseThreadList($: cheerio.CheerioAPI, defaultForum?: string): ThreadSummary[] {
  const threads: ThreadSummary[] = [];

  $("div.structItem--thread").each((_, item) => {
    const $item = $(item);
    const cls = ($item.attr("class") || "").split(/\s+/);
    let tid = 0;
    for (const c of cls) {
      const m = c.match(/^js-threadListItem-(\d+)$/);
      if (m) {
        tid = Number(m[1]);
        break;
      }
    }
    const parentCls = ($item.parent().attr("class") || "").split(/\s+/);
    let isPinned = parentCls.includes("structItemContainer-group--sticky");
    const isUnread = cls.includes("is-unread");

    let prefix: string | undefined;
    let title = "";
    let threadHref = "";
    $item.find(".structItem-title a").each((__, a) => {
      const $a = $(a);
      const href = $a.attr("href") || "";
      if ($a.hasClass("labelLink") || href.includes("prefix_id=")) {
        prefix = cleanWs($a.text()) || undefined;
      } else if (href.includes("/threads/")) {
        title = cleanWs($a.text());
        threadHref = href;
      }
    });
    if (!threadHref) return;

    const norm = normalizeThreadRef(threadHref);
    if (!tid && norm.threadId) tid = norm.threadId;

    const userA = $item.find(".structItem-parts a.username").first();
    const author = ($item.attr("data-author") || cleanWs(userA.text()) || "").trim() || undefined;
    const uidS = userA.attr("data-user-id") || "";
    const authorId = /^\d+$/.test(uidS) ? Number(uidS) : undefined;

    const startTm = $item.find(".structItem-startDate time").first();
    const createdAt = startTm.length ? startTm.attr("datetime") || cleanWs(startTm.text()) : undefined;

    const metaDd = $item
      .find(".structItem-cell--meta dd")
      .map((__, dd) => cleanWs($(dd).text()))
      .get();
    const latestTm = $item.find(".structItem-cell--latest time").first();
    const lastPostAt = latestTm.length ? latestTm.attr("datetime") || cleanWs(latestTm.text()) : undefined;
    const lastPostAuthor = cleanWs($item.find(".structItem-cell--latest .username").first().text()) || undefined;

    let lastPage = 1;
    $item.find(".structItem-pageJump a").each((__, a) => {
      const t = cleanWs($(a).text());
      if (/^\d+$/.test(t)) lastPage = Math.max(lastPage, Number(t));
    });

    const statuses = $item
      .find(".structItem-statuses i, .structItem-statuses span")
      .map((__, el) => String($(el).attr("title") || "").toLowerCase())
      .get();
    const isLocked = statuses.some((s) => s.includes("закрыт") || s.includes("locked"));
    if (statuses.some((s) => s.includes("закреп") || s.includes("sticky"))) isPinned = true;

    const forumA = $item.find(".structItem-parts a[href*='/forums/']").first();
    const forum = cleanWs(forumA.text()) || defaultForum;

    threads.push({
      thread_id: tid,
      title,
      ...(prefix ? { prefix } : {}),
      url: norm.url,
      ...(author ? { author } : {}),
      ...(authorId ? { author_id: authorId } : {}),
      ...(createdAt ? { created_at: createdAt } : {}),
      ...(metaDd[0] ? { replies: metaDd[0] } : {}),
      ...(metaDd[1] ? { views: metaDd[1] } : {}),
      ...(lastPostAt ? { last_post_at: lastPostAt } : {}),
      ...(lastPostAuthor ? { last_post_author: lastPostAuthor } : {}),
      last_page: lastPage,
      ...(isPinned ? { pinned: true } : {}),
      ...(isLocked ? { locked: true } : {}),
      ...(isUnread ? { unread: true } : {}),
      ...(forum ? { forum } : {}),
    });
  });

  return threads;
}

export function parseSearchResults(html: string): {
  items: SearchItem[];
  total_pages: number;
  older_url?: string;
} {
  const $ = cheerio.load(html);
  const totalPages = parseMaxPage($, 1);
  const olderHref = $('a[href*="/older"]').first().attr("href");
  const olderUrl = olderHref ? absolutizeUrl(olderHref) : undefined;

  const items: SearchItem[] = [];
  $("li.block-row").each((_, row) => {
    const $row = $(row);
    const titleH3 = $row.find("h3.contentRow-title").first();
    if (!titleH3.length) return;

    const prefEl = titleH3.find(".label").first();
    const prefix = prefEl.length ? cleanWs(prefEl.text()) : undefined;

    const linkA = titleH3
      .find("a")
      .filter((__, a) => {
        const h = $(a).attr("href") || "";
        return /\/(threads|posts|profile-posts|direct-messages|conversations)\//.test(h);
      })
      .first();
    const targetA = linkA.length ? linkA : titleH3.find("a").first();
    if (!targetA.length) return;

    const url = absolutizeUrl(targetA.attr("href"));
    const fullTitle = cleanWs(titleH3.text());
    const title = prefix && fullTitle.startsWith(prefix) ? fullTitle.slice(prefix.length).trim() : fullTitle;

    let kind: SearchItem["kind"] = "post";
    let postId: number | undefined;
    let threadId: number | undefined;
    let conversationId: number | undefined;

    if (url.includes("/direct-messages/") || url.includes("/conversations/")) {
      kind = "conversation_message";
      conversationId = extractConversationId(url).conversationId ?? undefined;
    } else if (url.includes("/profile-posts/")) {
      kind = "profile_post";
    } else {
      try {
        postId = extractPostId(url);
      } catch {
        kind = "thread";
      }
      if (url.includes("/threads/")) {
        threadId = normalizeThreadRef(url).threadId ?? undefined;
      }
    }

    const snippet = cleanWs($row.find("div.contentRow-snippet").first().text());
    const hasMaskedHide = /Скрытый текст:|недостаточно прав/i.test(snippet);

    const userA = $row.find(".contentRow-minor a.username").first();
    const author = ($row.attr("data-author") || cleanWs(userA.text()) || "").trim() || undefined;
    const uidS = userA.attr("data-user-id") || "";
    const authorId = /^\d+$/.test(uidS) ? Number(uidS) : undefined;

    const timeEl = $row.find(".contentRow-minor time").first();
    const createdAt = timeEl.length ? timeEl.attr("datetime") || cleanWs(timeEl.text()) : undefined;
    const tsS = timeEl.attr("data-timestamp") || timeEl.attr("data-time") || "";
    const timestamp = /^\d+$/.test(tsS) ? Number(tsS) : undefined;

    let postNumber: string | undefined;
    let forum: string | undefined;
    $row.find(".contentRow-minor li").each((__, li) => {
      const t = cleanWs($(li).text());
      const ruPostNum = t.match(/Сообщение\s*№\s*(\d+)/i);
      if (ruPostNum) {
        postNumber = `#${ruPostNum[1]}`;
      } else if (t.startsWith("#")) {
        postNumber = t;
      }
      const fa = $(li).find("a[href*='/forums/']").first();
      if (fa.length) forum = cleanWs(fa.text());
    });

    items.push({
      kind,
      ...(postId ? { post_id: postId } : {}),
      ...(threadId ? { thread_id: threadId } : {}),
      ...(conversationId ? { conversation_id: conversationId } : {}),
      title,
      ...(prefix ? { prefix } : {}),
      url,
      snippet,
      ...(hasMaskedHide ? { has_masked_hide: true } : {}),
      ...(author ? { author } : {}),
      ...(authorId ? { author_id: authorId } : {}),
      ...(postNumber ? { post_number: postNumber } : {}),
      ...(createdAt ? { created_at: createdAt } : {}),
      ...(timestamp ? { timestamp } : {}),
      ...(forum ? { forum } : {}),
    });
  });

  return { items, total_pages: totalPages, ...(olderUrl ? { older_url: olderUrl } : {}) };
}

export function parseUserStatsHtml(html: string, fallbackUrl = "", aboutHtml?: string): UserProfile {
  const $ = cheerio.load(html);
  const userA = $("h1 .username, .memberHeader-name .username, a.username").first();
  const username = cleanWs(userA.text()) || cleanWs($("h1.p-title-value").first().text()) || "Unknown";

  let uid = 0;
  const uidAttr = userA.attr("data-user-id") || $("[data-user-id]").first().attr("data-user-id") || "";
  if (/^\d+$/.test(uidAttr)) uid = Number(uidAttr);
  const href = userA.attr("href") || $('link[rel="canonical"]').attr("href") || fallbackUrl;
  const url = absolutizeUrl(href);
  if (!uid && url.includes("/members/")) {
    const seg = url.replace(/\/+$/, "").split("/").pop() || "";
    uid = extractIdFromSegment(seg) || 0;
  }

  const userTitle = cleanWs($(".userTitle, .memberHeader-blurb .userTitle").first().text()) || undefined;
  let registeredDate: string | undefined;
  let lastActivity: string | undefined;
  let messages = 0;
  let reactions = 0;
  let reputation = 0;
  let points = 0;

  $("dl.pairs").each((_, dl) => {
    const label = cleanWs($(dl).find("dt").text()).toLowerCase();
    const val = cleanWs($(dl).find("dd").text());
    if (label.includes("регистрац") || label.includes("joined")) registeredDate = val;
    else if (label.includes("активност") || label.includes("last seen")) lastActivity = val;
    else if (label.includes("сообщен") || label.includes("messages")) messages = parseIntStat(val);
    else if (label.includes("реакц") || label.includes("симпат") || label.includes("reaction")) {
      reactions = parseIntStat(val);
    } else if (label.includes("репутац") || label.includes("reputation")) reputation = parseIntStat(val);
    else if (label.includes("балл") || label.includes("points")) points = parseIntStat(val);
  });

  let about: Record<string, string> | undefined;
  if (aboutHtml) {
    const $a = cheerio.load(aboutHtml);
    $a("script, style, noscript, template").remove();
    const map: Record<string, string> = {};
    $a("dl.pairs").each((_, dl) => {
      const k = cleanWs($a(dl).find("dt").text());
      const v = cleanWs($a(dl).find("dd").text());
      if (k && v && !/переписка/i.test(k)) map[k] = v;
    });
    const bioEl = $a(".bbWrapper").first()[0] as Element | undefined;
    if (bioEl) {
      const subCtx: BbConvertContext = {
        includeQuotes: true,
        spoilersMode: "expand",
        hides: [],
        links: new Set(),
        images: new Set(),
      };
      const bio = normalizeMarkdown(renderChildren($a, bioEl, subCtx));
      if (bio) map["About"] = bio.length > 1200 ? `${bio.slice(0, 1200)}…` : bio;
    }
    if (Object.keys(map).length) about = map;
  }

  const daysReg = parseRussianDateDaysAgo(registeredDate);

  return {
    user_id: uid,
    username,
    url,
    ...(userTitle ? { user_title: userTitle } : {}),
    ...(registeredDate ? { registered_date: registeredDate } : {}),
    ...(daysReg !== undefined ? { days_registered: daysReg } : {}),
    ...(lastActivity ? { last_activity: lastActivity } : {}),
    messages,
    reactions,
    reputation,
    points,
    ...(about ? { about } : {}),
  };
}

export function parseDirectMessagesList(html: string): {
  conversations: DirectMessageSummary[];
  total_pages: number;
} {
  const $ = cheerio.load(html);
  const conversations: DirectMessageSummary[] = [];

  $(".structItem--conversation").each((_, item) => {
    const $item = $(item);
    const titleA = $item.find(".structItem-title a").first();
    const href = titleA.attr("href") || "";
    if (!href) return;
    const { url, conversationId } = extractConversationId(href);
    const title = cleanWs(titleA.text());
    const participants = $item
      .find(".structItem-parts a.username")
      .map((__, a) => cleanWs($(a).text()))
      .get()
      .filter(Boolean);
    const starter = $item.attr("data-author") || participants[0];
    const metaDd = $item
      .find(".structItem-cell--meta dd")
      .map((__, dd) => cleanWs($(dd).text()))
      .get();
    const latestTm = $item.find(".structItem-cell--latest time").first();
    const lastAt = latestTm.length ? latestTm.attr("datetime") || cleanWs(latestTm.text()) : undefined;
    const lastBy = cleanWs($item.find(".structItem-cell--latest .username").first().text()) || undefined;
    const unread = $item.hasClass("is-unread");
    const starred = $item.find(".structItem-status--starred").length > 0;

    conversations.push({
      conversation_id: conversationId || 0,
      title,
      url,
      ...(starter ? { starter } : {}),
      participants,
      ...(metaDd[0] ? { replies: metaDd[0] } : {}),
      ...(lastAt ? { last_message_at: lastAt } : {}),
      ...(lastBy ? { last_message_by: lastBy } : {}),
      ...(unread ? { unread: true } : {}),
      ...(starred ? { starred: true } : {}),
    });
  });

  return { conversations, total_pages: parseMaxPage($, 1) };
}

export function parseDirectMessageThread(html: string, fallbackUrl = ""): DirectMessageThread {
  const $ = cheerio.load(html);
  const canon = absolutizeUrl($('link[rel="canonical"]').attr("href")) || fallbackUrl;
  const { url, conversationId } = extractConversationId(canon);
  const title = cleanWs($("h1.p-title-value").first().text()) || "Direct Message";
  const participants = $(".p-body-sideNav a.username, .block--recipients a.username")
    .map((_, a) => cleanWs($(a).text()))
    .get()
    .filter(Boolean);

  let currentPage = 1;
  const curTxt = cleanWs($(".pageNav-page--current a").first().text());
  if (/^\d+$/.test(curTxt)) currentPage = Number(curTxt);
  const totalPages = parseMaxPage($, currentPage);

  const messages: DirectMessagePost[] = [];
  $("article.message--conversationMessage, article.message").each((_, el) => {
    const $art = $(el);
    const dc = $art.attr("data-content") || $art.attr("id") || "";
    const midMatch = dc.match(/(\d+)/);
    const messageId = midMatch ? Number(midMatch[1]) : 0;
    const userA = $art.find(".message-userDetails a.username, a.username").first();
    const author = ($art.attr("data-author") || cleanWs(userA.text()) || "Unknown").trim();
    const uidS = userA.attr("data-user-id") || "";
    const authorId = /^\d+$/.test(uidS) ? Number(uidS) : undefined;
    const tm = $art.find(".message-attribution-main time, time").first();
    const createdAt = tm.attr("datetime") || cleanWs(tm.text()) || "";
    const tsS = tm.attr("data-timestamp") || tm.attr("data-time") || "";
    const timestamp = /^\d+$/.test(tsS) ? Number(tsS) : undefined;

    const bodyEl = $art.find(".message-body .bbWrapper").first()[0] as Element | undefined;
    const ctx: BbConvertContext = {
      includeQuotes: true,
      spoilersMode: "expand",
      hides: [],
      links: new Set(),
      images: new Set(),
    };
    const text = bodyEl ? normalizeMarkdown(renderChildren($, bodyEl, ctx)) : "";

    messages.push({
      message_id: messageId,
      author,
      ...(authorId ? { author_id: authorId } : {}),
      created_at: createdAt,
      ...(timestamp ? { timestamp } : {}),
      text,
      ...(ctx.images.size ? { images: Array.from(ctx.images) } : {}),
      ...(ctx.links.size ? { links: Array.from(ctx.links) } : {}),
    });
  });

  return {
    conversation_id: conversationId || 0,
    title,
    url,
    participants: Array.from(new Set(participants)),
    current_page: currentPage,
    total_pages: totalPages,
    messages,
  };
}

export function parseAlertsPage(html: string): { alerts: AlertItem[]; total_pages: number } {
  const $ = cheerio.load(html);
  const alerts: AlertItem[] = [];
  $("li.alert, li.block-row").each((_, row) => {
    const $row = $(row);
    const main = $row.find(".contentRow-main").first();
    if (!main.length) return;
    const idRaw = $row.attr("data-alert-id") || "";
    const alertId = /^\d+$/.test(idRaw) ? Number(idRaw) : undefined;
    const tm = main.find("time").first();
    const createdAt = tm.length ? tm.attr("datetime") || cleanWs(tm.text()) : undefined;
    const tmText = cleanWs(tm.text());
    let text = cleanWs(main.text());
    if (tmText && text.endsWith(tmText)) text = text.slice(0, -tmText.length).trim();
    if (!text || /нет.*уведомлен/i.test(text) || /no alerts/i.test(text)) return;

    const actor = cleanWs(main.find("a.username").first().text()) || undefined;
    const link = main.find("a.fauxBlockLink-blockLink, a[href*='/posts/'], a[href*='/threads/']").first().attr("href");
    const cls = ($row.attr("class") || "").toLowerCase();
    const unread = cls.includes("is-unread") || cls.includes("is-unviewed") || cls.includes("highlighted");

    alerts.push({
      ...(alertId ? { alert_id: alertId } : {}),
      text,
      ...(actor ? { actor } : {}),
      ...(link ? { url: absolutizeUrl(link) } : {}),
      ...(createdAt ? { created_at: createdAt } : {}),
      ...(unread ? { unread: true } : {}),
    });
  });

  return { alerts, total_pages: parseMaxPage($, 1) };
}

export function parseBookmarksPage(html: string): { bookmarks: BookmarkItem[]; total_pages: number } {
  const $ = cheerio.load(html);
  const bookmarks: BookmarkItem[] = [];

  $("li.block-row").each((_, row) => {
    const $row = $(row);
    const titleA = $row.find(".contentRow-title a").first();
    if (!titleA.length) return;
    const title = cleanWs(titleA.text());
    const url = absolutizeUrl(titleA.attr("href"));
    let postId: number | undefined;
    try {
      postId = extractPostId(url);
    } catch {
      // Bookmark points to a non-post resource.
    }
    const note = cleanWs($row.find(".contentRow-snippet").first().text()) || undefined;
    const author = cleanWs($row.find(".contentRow-minor a.username").first().text()) || undefined;
    const tm = $row.find(".contentRow-minor time").first();
    const createdAt = tm.length ? tm.attr("datetime") || cleanWs(tm.text()) : undefined;
    const labels = $row
      .find(".tagItem")
      .map((__, t) => cleanWs($(t).text()))
      .get()
      .filter(Boolean);

    bookmarks.push({
      title,
      url,
      ...(postId ? { post_id: postId } : {}),
      ...(note ? { note } : {}),
      ...(labels.length ? { labels } : {}),
      ...(author ? { author } : {}),
      ...(createdAt ? { created_at: createdAt } : {}),
    });
  });

  return { bookmarks, total_pages: parseMaxPage($, 1) };
}

function safeDecodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function parseTagsPage(html: string): TagSummary[] {
  const $ = cheerio.load(html);
  const tags: TagSummary[] = [];
  const seen = new Set<string>();
  $("a.tagCloud-tag, .tagList a.tagItem, a[href*='/f/tags/']").each((_, a) => {
    const href = $(a).attr("href") || "";
    const m = href.match(/\/f\/tags\/([^/?#]+)/);
    if (!m) return;
    const slug = safeDecodeSlug(m[1]).trim();
    const tag = cleanWs($(a).text());
    if (!tag || !slug || seen.has(slug)) return;
    seen.add(slug);
    tags.push({ tag, slug, url: absolutizeUrl(href) });
  });
  return tags;
}

export function parseWatchedForums(html: string): ForumCategory[] {
  return parseForumCategories(html);
}

export function parseLatestActivity(html: string): ActivityFeedItem[] {
  const $ = cheerio.load(html);
  const out: ActivityFeedItem[] = [];
  $("li.block-row").each((_, row) => {
    const $row = $(row);
    const main = $row.find(".contentRow-main").first();
    if (!main.length) return;
    const actor = cleanWs(main.find("a.username").first().text()) || undefined;
    const title = cleanWs(main.find(".contentRow-title").first().text());
    const snippet = cleanWs(main.find(".contentRow-snippet").first().text());
    const text = snippet ? `${title} — ${snippet}` : title || cleanWs(main.text());
    if (!text) return;
    const link = main
      .find(".contentRow-title a[href*='/posts/'], .contentRow-title a[href*='/threads/'], .contentRow-title a")
      .last()
      .attr("href");
    const tm = main.find("time").first();
    const createdAt = tm.length ? tm.attr("datetime") || cleanWs(tm.text()) : undefined;
    out.push({
      ...(actor ? { actor } : {}),
      text,
      ...(link ? { url: absolutizeUrl(link) } : {}),
      ...(createdAt ? { created_at: createdAt } : {}),
    });
  });
  return out;
}
