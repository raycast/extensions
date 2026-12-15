import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { truncateText } from "./markdown";
import type {
  ActionFeedback,
  BreadcrumbItem,
  DevDbDevice,
  DevDbSearchItem,
  DevDbSpecRow,
  EventNotificationItem,
  FavoriteItem,
  FavoritesPageResult,
  FavoriteTrackType,
  ForumCategoryNode,
  ForumIndexItem,
  ForumPost,
  ForumSubforumLink,
  ForumTreeItem,
  ImageCandidate,
  InspectorFavItem,
  InspectorQmsItem,
  MentionItem,
  MentionsPageResult,
  PageAuthState,
  PollOption,
  PollQuestion,
  PostAttachment,
  PostAuthorInfo,
  PostEditFormResult,
  PostRenderOptions,
  ReputationEntry,
  ReputationHistoryResult,
  SearchPostResult,
  SearchTopicItem,
  SearchTopicResult,
  SpoilerMode,
  SpoilerNode,
  SubforumPageResult,
  TopicPageResult,
  TopicPoll,
  TopicSectionKind,
  TopicSummary,
  UserDevice,
  UserProfile,
} from "./types";
import { absolutizeUrl, formatDateIso, FORUM_BASE, normalizeDevDbRef, SITE_ORIGIN } from "./urls";

// ---------------------------------------------------------------------------
// Internal text, numeric, URL, and pagination helpers
// ---------------------------------------------------------------------------

const DATE_RE = /(?:Сегодня|Вчера|\d{1,2}\.\d{1,2}\.\d{2,4})(?:\s*,\s*\d{1,2}:\d{2})?/i;
const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif|bmp|avif)(?:[?#]|$)/i;
const SIZE_RE = /\(\s*([\d.,]+\s*(?:ТБ|ГБ|МБ|КБ|байт[аов]?|Б|TB|GB|MB|KB|bytes?|B))\s*\)/i;
const DOWNLOADS_RE = /(?:Кол-во\s+скачиваний|Скачиваний|Downloads?)\s*:\s*(\d+)/i;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  quot: '"',
  apos: "'",
  amp: "&",
  lt: "<",
  gt: ">",
  laquo: "«",
  raquo: "»",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
  reg: "®",
  trade: "™",
};

function decodeResidualEntities(input: string): string {
  if (!input.includes("&")) return input;
  return input.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (full, dec, hex, named) => {
    if (dec) {
      const cp = Number(dec);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (hex) {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (named) {
      const mapped = NAMED_HTML_ENTITIES[String(named).toLowerCase()];
      return mapped !== undefined ? mapped : full;
    }
    return full;
  });
}

function cleanWs(input: string | undefined | null): string {
  if (!input) return "";
  return decodeResidualEntities(input)
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseIntCount(input: string | undefined | null): number {
  if (!input) return 0;
  const digits = input.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function parseSignedInt(input: string | undefined | null): number | undefined {
  if (!input) return undefined;
  const cleaned = input.replace(/\u00a0/g, "").replace(/\s+/g, "");
  const m = cleaned.match(/[+-]?\d+/);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}

function extractIdParam(href: string | undefined | null, param: string): number | undefined {
  if (!href) return undefined;
  const re = new RegExp(`(?:[?&]|&amp;)${param}=(\\d+)`, "i");
  const m = href.match(re);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function safeDecodeFilename(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function extractDateFromText(text: string): string | undefined {
  const m = cleanWs(text).match(DATE_RE);
  return m ? cleanWs(m[0]) : undefined;
}

function normalizeMarkdown(md: string): string {
  let inCode = false;
  return md
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      const trimmedStart = line.trimStart();
      if (trimmedStart.startsWith("```")) {
        inCode = !inCode;
        return line.trimEnd();
      }
      if (inCode) {
        return line.replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ").trimEnd();
      }
      return decodeResidualEntities(line)
        .replace(/[\u200b-\u200d\ufeff]/g, "")
        .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
        .replace(/^\t+/, "")
        .trimEnd();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function prefixQuoteLines(text: string): string {
  if (!text) return ">";
  return text
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

function extractAuthKeyFromPage($: cheerio.CheerioAPI, html: string): string | undefined {
  const md5Match = html.match(/ipb_md5_check\s*=\s*["']([a-f0-9]{32})["']/i);
  if (md5Match) return md5Match[1].toLowerCase();

  const logoutMatch = html.match(/act=auth&(?:amp;)?action=logout&(?:amp;)?k=([a-f0-9]{32})/i);
  if (logoutMatch) return logoutMatch[1].toLowerCase();

  const hiddenVal = ($('input[name="auth_key"]').first().attr("value") || "").trim();
  if (/^[a-f0-9]{32}$/i.test(hiddenVal)) return hiddenVal.toLowerCase();

  const genericMatch = html.match(/\bauth_key\s*[:=]\s*["']([a-f0-9]{32})["']/i);
  if (genericMatch) return genericMatch[1].toLowerCase();

  return undefined;
}

interface PaginationInfo {
  page: number;
  total_pages: number;
  total_items?: number;
  has_next: boolean;
}

function parsePagination(
  $: cheerio.CheerioAPI,
  html: string,
  defaultPerPage: number,
  fallbackSt?: number,
): PaginationInfo {
  let perPage = defaultPerPage;
  let totalItems: number | undefined;
  let totalPages = 1;
  let hasAuthoritativeTotal = false;
  let hasDetectedPages = false;

  // 1. Authoritative IPB JS array:
  //    Live 4PDA: ipb_pages_array[ipb_pages_shown]=["https://...", perPage, totalItems]
  //    Legacy/fixtures: ipb_pages_array[1]=["...", totalItems, perPage]
  const arrMatch =
    html.match(/ipb_pages_array\[([^\]]+)\]\s*=\s*\[\s*["'][^"']*["']\s*,\s*(\d+)\s*,\s*(\d+)/) ||
    html.match(/ipb_pages_array\[([^\]]+)\]\s*=\s*new\s+Array\(\s*["'][^"']*["']\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (arrMatch) {
    const key = arrMatch[1].trim();
    const arg1 = Number(arrMatch[2]);
    const arg2 = Number(arrMatch[3]);
    if (key === "ipb_pages_shown" || (arg1 === defaultPerPage && arg2 >= arg1)) {
      if (arg1 > 0) perPage = arg1;
      totalItems = arg2;
    } else {
      totalItems = arg1;
      if (arg2 > 0) perPage = arg2;
    }
    hasAuthoritativeTotal = true;
    totalPages = totalItems > 0 ? Math.max(1, Math.ceil(totalItems / perPage)) : 1;
  }

  // 2. Fallback / refine total pages from page-level .pagelink-menu / .pagelink / .pagelinklast
  $(".pagelink-menu, .pagelink, .pagelinklast").each((_, el) => {
    const $el = $(el);
    if ($el.closest(".minipagelink").length > 0) return;
    const txt = cleanWs($el.text());
    const pagesMatch = txt.match(/(\d+)\s+страниц/i);
    if (pagesMatch) {
      totalPages = Math.max(totalPages, Number(pagesMatch[1]));
      hasDetectedPages = true;
    }
    $el.find('a[href*="st="]').each((__, a) => {
      const st = extractIdParam($(a).attr("href"), "st");
      if (st !== undefined) {
        totalPages = Math.max(totalPages, Math.floor(st / perPage) + 1);
        hasDetectedPages = true;
      }
      const aTxt = cleanWs($(a).text());
      if (/^\d+$/.test(aTxt)) {
        totalPages = Math.max(totalPages, Number(aTxt));
        hasDetectedPages = true;
      }
    });
  });

  // Also inspect direct a.pagelink / a.pagelinklast elements
  $('a.pagelink[href*="st="], a.pagelinklast[href*="st="]').each((_, a) => {
    const st = extractIdParam($(a).attr("href"), "st");
    if (st !== undefined) {
      totalPages = Math.max(totalPages, Math.floor(st / perPage) + 1);
      hasDetectedPages = true;
    }
  });

  // 3. Determine current page from .pagecurrent / .pagecurrent-wa (excluding inline topic .minipagelink)
  let currentPage = fallbackSt !== undefined ? Math.floor(Math.max(0, fallbackSt) / perPage) + 1 : 1;
  let foundCurrentPage = false;
  $(".pagecurrent, .pagecurrent-wa").each((_, el) => {
    const $el = $(el);
    if ($el.closest(".minipagelink").length > 0) return;
    const txt = cleanWs($el.text()).replace(/^\[|\]$/g, "");
    if (/^\d+$/.test(txt)) {
      currentPage = Number(txt);
      foundCurrentPage = true;
      return false;
    }
  });

  // Out-of-range page safeguard: never let an unverified requested fallbackSt inflate total_pages!
  if (foundCurrentPage) {
    totalPages = Math.max(1, totalPages, currentPage);
  } else if (hasAuthoritativeTotal || hasDetectedPages) {
    // When 4PDA clamps an out-of-range page request, inspect "Предыдущая страница" link if present
    const prevHref = $('.pagelink a[title*="Предыдущая"], a[title*="Предыдущая"][href*="st="]').first().attr("href");
    const prevSt = extractIdParam(prevHref, "st");
    if (prevSt !== undefined) {
      currentPage = Math.floor(prevSt / perPage) + 2;
    }
    currentPage = Math.min(Math.max(1, currentPage), totalPages);
  } else {
    totalPages = 1;
    currentPage = 1;
  }

  return {
    page: currentPage,
    total_pages: totalPages,
    ...(totalItems !== undefined ? { total_items: totalItems } : {}),
    has_next: currentPage < totalPages,
  };
}

function parseBreadcrumbs($: cheerio.CheerioAPI): BreadcrumbItem[] {
  const crumbs: BreadcrumbItem[] = [];
  const seen = new Set<string>();
  $("#navstrip a").each((_, a) => {
    const $a = $(a);
    const href = ($a.attr("href") || "").trim();
    const title = cleanWs($a.text());
    if (!title || !href || href.startsWith("javascript:")) return;
    const url = absolutizeUrl(href);
    const key = `${title}|${url}`;
    if (seen.has(key)) return;
    seen.add(key);
    const fid = extractIdParam(href, "showforum");
    crumbs.push({
      title,
      url,
      ...(fid ? { forum_id: fid } : {}),
    });
  });
  return crumbs;
}

function parseKarmaMap(html: string): Record<string, [number, number, number?]> | undefined {
  const m = html.match(/(?:^|[\s;,(])(?:var\s+|window\.)?ka_p\s*=\s*(\{[\s\S]*?\})\s*(?:;|<\/script>|$)/m);
  if (!m) return undefined;
  let raw = m[1].trim();
  const tryParse = (str: string): Record<string, [number, number, number?]> | undefined => {
    const parsed = JSON.parse(str) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const out: Record<string, [number, number, number?]> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(v) && v.length >= 2 && typeof v[0] === "number" && typeof v[1] === "number") {
        out[String(k)] = [v[0], v[1], typeof v[2] === "number" ? v[2] : undefined];
      }
    }
    return Object.keys(out).length ? out : undefined;
  };
  try {
    return tryParse(raw);
  } catch {
    try {
      raw = raw
        .replace(/'/g, '"')
        .replace(/([{,]\s*)(\d+)(\s*:)/g, '$1"$2"$3')
        .replace(/,\s*}/g, "}");
      return tryParse(raw);
    } catch {
      return undefined;
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Page / Auth / Unread State & Inspector Feeds
// ---------------------------------------------------------------------------

export function parseAuthState(html: string): PageAuthState {
  const $ = cheerio.load(html);

  // Extract member_id from window.CONFIG inline script or #userlinks
  let memberId: number | undefined;
  const cfgMatch = html.match(/\bc\.member_id\s*=\s*(\d+)/);
  if (cfgMatch) {
    const id = Number(cfgMatch[1]);
    if (id > 0) memberId = id;
  }
  if (!memberId) {
    const userLinksHref =
      $('#userlinks a[href*="username-id="]').first().attr("href") ||
      $('#userlinks a[href*="showuser="]').first().attr("href");
    if (userLinksHref) {
      memberId = extractIdParam(userLinksHref, "username-id") ?? extractIdParam(userLinksHref, "showuser");
    }
  }

  const hasLoggedInNav =
    $(
      '#userlinks a[href*="act=qms"], #userlinks a[href*="act=fav"], #userlinks a[href*="act=mentions"], #userlinks a[href*="action=logout"]',
    ).length > 0;

  const loggedIn = Boolean((memberId && memberId > 0) || hasLoggedInNav);
  const authKey = extractAuthKeyFromPage($, html);

  // Unread QMS / events badge
  const eventsCountEl = $("#events-count").first();
  let qmsUnread: number | undefined;
  if (eventsCountEl.length) {
    const dc = (eventsCountEl.attr("data-count") || "").trim();
    if (/^\d+$/.test(dc)) {
      qmsUnread = Number(dc);
    } else {
      const txt = cleanWs(eventsCountEl.text());
      if (/^\d+$/.test(txt)) qmsUnread = Number(txt);
    }
  }

  // Individual notification items inside #events-list
  const events: EventNotificationItem[] = [];
  const eventsList = $("#events-list").first();
  if (eventsList.length) {
    const candidates = eventsList.find("[data-rev], [data-count], a[href]");
    const seenEl = new Set<Element>();
    candidates.each((_, node) => {
      if (node.type !== "tag") return;
      const el = node as Element;
      const $el = $(el);
      // Avoid double-visiting an <a> inside an already visited wrapper with data-rev
      if (el.tagName.toLowerCase() === "a") {
        const parentWrapper = $el.closest("[data-rev], [data-count]");
        if (parentWrapper.length && parentWrapper[0] !== el && seenEl.has(parentWrapper[0] as Element)) {
          return;
        }
      }
      seenEl.add(el);

      const linkEl = el.tagName.toLowerCase() === "a" ? $el : $el.find("a[href]").first();
      const rawHref = (linkEl.attr("href") || $el.attr("href") || "").trim();
      if (!rawHref || rawHref.startsWith("javascript:")) return;
      const href = absolutizeUrl(rawHref);

      const revAttr = $el.attr("data-rev") || linkEl.attr("data-rev") || "0";
      const cntAttr = $el.attr("data-count") || linkEl.attr("data-count") || "0";
      const rev = /^\d+$/.test(revAttr.trim()) ? Number(revAttr.trim()) : 0;
      const count = /^\d+$/.test(cntAttr.trim()) ? Number(cntAttr.trim()) : 0;

      let target = ($el.attr("data-target") || $el.attr("data-type") || linkEl.attr("data-target") || "").trim();
      if (!target) {
        if (/act=qms/i.test(href)) target = "qms";
        else if (/act=fav/i.test(href)) target = "fav";
        else if (/act=mentions/i.test(href)) target = "mentions";
        else if (/showtopic=/i.test(href)) target = "topic";
        else target = "event";
      }

      const titleAttr = cleanWs($el.attr("title") || linkEl.attr("title") || "");
      const headingText = cleanWs($el.find(".title, b, strong").first().text());
      const fullText = cleanWs($el.text());
      const title = titleAttr || headingText || fullText;
      if (!title) return;

      const subElText = cleanWs($el.find(".subtitle, .desc, small").first().text());
      const subtitle =
        subElText && subElText !== title
          ? subElText
          : headingText && fullText && fullText !== headingText && title === headingText
            ? cleanWs(fullText.slice(headingText.length))
            : undefined;

      events.push({
        target,
        rev,
        count,
        href,
        title,
        ...(subtitle ? { subtitle } : {}),
      });
    });
  }

  return {
    logged_in: loggedIn,
    ...(memberId ? { member_id: memberId } : {}),
    ...(authKey ? { auth_key: authKey } : {}),
    ...(qmsUnread !== undefined ? { qms_unread: qmsUnread } : {}),
    ...(events.length ? { events } : {}),
  };
}

/**
 * Tokenizes a single line from `act=inspector&CODE=fav|qms`.
 * Handles double-quoted strings containing escaped quotes (`\"`) and backslashes (`\\`).
 */
function tokenizeInspectorLine(line: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  const n = line.length;

  while (i < n) {
    while (i < n && /\s/.test(line[i])) i++;
    if (i >= n) break;

    if (line[i] === '"') {
      i++; // skip opening quote
      let val = "";
      while (i < n) {
        const ch = line[i];
        if (ch === "\\" && i + 1 < n) {
          const next = line[i + 1];
          if (next === '"' || next === "\\") {
            val += next;
            i += 2;
            continue;
          }
        }
        if (ch === '"') {
          i++; // skip closing quote
          break;
        }
        val += ch;
        i++;
      }
      tokens.push(val);
    } else {
      const start = i;
      while (i < n && !/\s/.test(line[i])) i++;
      tokens.push(line.slice(start, i));
    }
  }
  return tokens;
}

export function parseInspectorFav(text: string): InspectorFavItem[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const items: InspectorFavItem[] = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const tok = tokenizeInspectorLine(line);
    if (tok.length < 7) continue;

    const topicId = Number(tok[0]);
    const title = tok[1];
    const msgCount = Number(tok[2]);
    const lastUserId = Number(tok[3]);
    const lastUser = tok[4];
    const timestamp = Number(tok[5]);
    const lastReadTs = Number(tok[6]);
    const impRaw = tok[7] ?? "0";

    if (!Number.isFinite(topicId) || topicId <= 0) continue;

    items.push({
      topic_id: topicId,
      title,
      msg_count: Number.isFinite(msgCount) ? msgCount : 0,
      last_user_id: Number.isFinite(lastUserId) ? lastUserId : 0,
      last_user: lastUser,
      timestamp: Number.isFinite(timestamp) ? timestamp : 0,
      last_read_ts: Number.isFinite(lastReadTs) ? lastReadTs : 0,
      is_important: impRaw === "1" || impRaw.toLowerCase() === "true" || Number(impRaw) > 0,
    });
  }
  return items;
}

export function parseInspectorQms(text: string): InspectorQmsItem[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const items: InspectorQmsItem[] = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const tok = tokenizeInspectorLine(line);
    if (tok.length < 6) continue;

    const dialogId = Number(tok[0]);
    const title = tok[1];
    const userId = Number(tok[2]);
    const usernameRaw = tok[3];
    const timestamp = Number(tok[4]);
    const unreadCount = Number(tok[5]);

    if (!Number.isFinite(dialogId) || dialogId <= 0) continue;
    const isSystem = userId === 0;
    const username = usernameRaw || (isSystem ? "4PDA System" : "");

    items.push({
      dialog_id: dialogId,
      title,
      user_id: Number.isFinite(userId) ? userId : 0,
      username,
      timestamp: Number.isFinite(timestamp) ? timestamp : 0,
      unread_count: Number.isFinite(unreadCount) ? unreadCount : 0,
      ...(isSystem ? { is_system: true } : {}),
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// 2. Forum Tree, Rich Index & Subforum Page
// ---------------------------------------------------------------------------

export function parseForumTreeFromSearch(html: string): ForumTreeItem[] {
  const $ = cheerio.load(html);
  const select = $('select[name="forums[]"], select[name="forums"]').first();
  if (!select.length) return [];

  const items: ForumTreeItem[] = [];
  const depthStack: number[] = [];

  select.find("option").each((_, opt) => {
    const $opt = $(opt);
    const val = ($opt.attr("value") || "").trim();
    if (!val || val === "all" || !/^\d+$/.test(val)) return;
    const id = Number(val);
    if (!Number.isSafeInteger(id) || id <= 0) return;

    const rawText = $opt
      .text()
      .replace(/\u00a0/g, " ")
      .trim();
    if (!rawText) return;

    let depth = 0;
    let name = cleanWs(rawText);
    const m = rawText.match(/^\|(-+)\s*(.+)$/);
    if (m) {
      depth = Math.max(1, Math.floor(m[1].length / 2));
      name = cleanWs(m[2]);
    }
    if (!name) return;

    depthStack.length = depth;
    let parentId: number | undefined;
    for (let d = depth - 1; d >= 0; d--) {
      if (depthStack[d] !== undefined) {
        parentId = depthStack[d];
        break;
      }
    }
    depthStack[depth] = id;

    items.push({
      id,
      name,
      depth,
      ...(parentId !== undefined ? { parent_id: parentId } : {}),
      url: `${FORUM_BASE}?showforum=${id}`,
    });
  });

  return items;
}

function cleanForumDescription($: cheerio.CheerioAPI, $desc: cheerio.Cheerio<AnyNode>): string | undefined {
  const descClone = $desc.clone();
  descClone.find("hr.sfr, hr").remove();
  // Remove containers wrapping subforum links (avoids leaving behind ", , , , ,")
  descClone.find("b, strong, span, div").each((_, node) => {
    const $n = $(node);
    if ($n.find('a[href*="showforum="]').length > 0) {
      $n.remove();
    }
  });
  descClone.find("i, b").each((_, node) => {
    if (/подфорум/i.test($(node).text())) $(node).remove();
  });
  descClone.find('a[href*="showforum="]').remove();
  descClone.find("br").replaceWith(" ");
  const rawDesc = cleanWs(descClone.text())
    .replace(/Подфорумы\s*:[\s\S]*$/i, "")
    .replace(/(\S)(Модераторы\s*:)/gi, "$1 $2")
    .replace(/(?:,\s*){2,}/g, " ")
    .replace(/^[,\s;]+|[,\s;]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return rawDesc || undefined;
}

function parseForumRows($: cheerio.CheerioAPI, $container: cheerio.Cheerio<AnyNode>): ForumIndexItem[] {
  const forums: ForumIndexItem[] = [];
  const seen = new Set<number>();

  $container.find("table.ipbtable tr").each((_, tr) => {
    const $tr = $(tr);
    const titleLink = $tr.find('td.row2 b a[href*="showforum="], td b a[href*="showforum="]').first();
    if (!titleLink.length) return;

    const href = titleLink.attr("href") || "";
    const id = extractIdParam(href, "showforum");
    if (!id || seen.has(id)) return;
    seen.add(id);

    const name = cleanWs(titleLink.text());
    if (!name) return;
    const url = absolutizeUrl(href);

    const $titleTd = titleLink.closest("td");
    const $tds = $tr.children("td");
    let tdIdx = -1;
    $tds.each((i, td) => {
      if (td === $titleTd[0]) {
        tdIdx = i;
        return false;
      }
    });

    const $desc = $titleTd.find("span.forumdesc").first();
    const subforums: ForumSubforumLink[] = [];
    const seenSub = new Set<number>();
    let description: string | undefined;

    if ($desc.length) {
      $desc.find('a[href*="showforum="]').each((__, subA) => {
        const subHref = $(subA).attr("href") || "";
        const subId = extractIdParam(subHref, "showforum");
        const subName = cleanWs($(subA).text());
        if (subId && subName && subId !== id && !seenSub.has(subId)) {
          seenSub.add(subId);
          subforums.push({
            id: subId,
            name: subName,
            url: absolutizeUrl(subHref),
          });
        }
      });

      description = cleanForumDescription($, $desc);
    }

    let topicsCount: number | undefined;
    let repliesCount: number | undefined;
    let lastPostDate: string | undefined;
    let lastTopicId: number | undefined;
    let lastTopicTitle: string | undefined;
    let lastAuthor: string | undefined;
    let lastAuthorId: number | undefined;

    if (tdIdx >= 0) {
      const topicsCell = $tds.eq(tdIdx + 1);
      if (topicsCell.length && /\d/.test(topicsCell.text())) {
        topicsCount = parseIntCount(topicsCell.text());
      }
      const repliesCell = $tds.eq(tdIdx + 2);
      if (repliesCell.length && /\d/.test(repliesCell.text())) {
        repliesCount = parseIntCount(repliesCell.text());
      }
      const lastCell = $tds.eq(tdIdx + 3);
      if (lastCell.length) {
        lastPostDate = extractDateFromText(lastCell.text());

        // Pick the topic link (prefer the one with real visible title text rather than arrow icons)
        let topicAnchor: cheerio.Cheerio<AnyNode> | undefined;
        lastCell.find('a[href*="showtopic="]').each((__, a) => {
          const $a = $(a);
          if (!topicAnchor) topicAnchor = $a;
          const t = cleanWs($a.text());
          if (t.length > 0 && !/^[»«›‹→>-]+$/.test(t)) {
            topicAnchor = $a;
            return false;
          }
        });
        if (topicAnchor && topicAnchor.length) {
          const tHref = topicAnchor.attr("href") || "";
          lastTopicId = extractIdParam(tHref, "showtopic");
          const attrTitle = cleanWs(topicAnchor.attr("title") || "");
          const textTitle = cleanWs(topicAnchor.text());
          const isGenericJumpTitle = /^(?:перейти к|к последнему|к первому непрочитанному)/i.test(attrTitle);
          const picked = attrTitle && !isGenericJumpTitle ? attrTitle : textTitle || attrTitle;
          if (picked) lastTopicTitle = picked;
        }

        const authorAnchor = lastCell.find('a[href*="showuser="]').first();
        if (authorAnchor.length) {
          lastAuthor = cleanWs(authorAnchor.text()) || undefined;
          lastAuthorId = extractIdParam(authorAnchor.attr("href"), "showuser");
        }
      }
    }

    forums.push({
      id,
      name,
      url,
      ...(description ? { description } : {}),
      ...(subforums.length ? { subforums } : {}),
      ...(topicsCount !== undefined ? { topics_count: topicsCount } : {}),
      ...(repliesCount !== undefined ? { replies_count: repliesCount } : {}),
      ...(lastPostDate ? { last_post_date: lastPostDate } : {}),
      ...(lastTopicId ? { last_topic_id: lastTopicId } : {}),
      ...(lastTopicTitle ? { last_topic_title: lastTopicTitle } : {}),
      ...(lastAuthor ? { last_author: lastAuthor } : {}),
      ...(lastAuthorId ? { last_author_id: lastAuthorId } : {}),
    });
  });

  return forums;
}

function parseGuestForumRows($: cheerio.CheerioAPI, $container: cheerio.Cheerio<AnyNode>): ForumIndexItem[] {
  const forums: ForumIndexItem[] = [];
  const seen = new Set<number>();

  $container.find(".board_forum_row").each((_, row) => {
    const $row = $(row);
    const titleLink =
      $row.find('.board_forum_name a[href*="showforum="]').first().length > 0
        ? $row.find('.board_forum_name a[href*="showforum="]').first()
        : $row.find('a[href*="showforum="]').first();
    if (!titleLink.length) return;

    const href = titleLink.attr("href") || "";
    const id = extractIdParam(href, "showforum");
    if (!id || seen.has(id)) return;
    seen.add(id);

    const name = cleanWs(titleLink.text());
    if (!name) return;
    const url = absolutizeUrl(href);

    const $desc = $row.find(".board_forum_desc, .forumdesc").first();
    const subforums: ForumSubforumLink[] = [];
    const seenSub = new Set<number>();
    let description: string | undefined;

    if ($desc.length) {
      $desc.find('a[href*="showforum="]').each((__, subA) => {
        const subHref = $(subA).attr("href") || "";
        const subId = extractIdParam(subHref, "showforum");
        const subName = cleanWs($(subA).text());
        if (subId && subName && subId !== id && !seenSub.has(subId)) {
          seenSub.add(subId);
          subforums.push({ id: subId, name: subName, url: absolutizeUrl(subHref) });
        }
      });
      description = cleanForumDescription($, $desc);
    }

    const $lastPost = $row.find(".board-forum-lastpost, .board_forum_lastpost").first();
    let topicAnchor: cheerio.Cheerio<AnyNode> | undefined;
    ($lastPost.length ? $lastPost : $row).find('a[href*="showtopic="]').each((__, a) => {
      const $a = $(a);
      if (!topicAnchor) topicAnchor = $a;
      const t = cleanWs($a.text());
      if (t.length > 0 && !/^[»«›‹→>-]+$/.test(t)) {
        topicAnchor = $a;
        return false;
      }
    });
    let lastTopicId: number | undefined;
    let lastTopicTitle: string | undefined;
    if (topicAnchor && topicAnchor.length) {
      const tHref = topicAnchor.attr("href") || "";
      lastTopicId = extractIdParam(tHref, "showtopic");
      const attrTitle = cleanWs(topicAnchor.attr("title") || "");
      const textTitle = cleanWs(topicAnchor.text());
      const isGenericJumpTitle = /^(?:перейти к|к последнему|к первому непрочитанному)/i.test(attrTitle);
      const picked = attrTitle && !isGenericJumpTitle ? attrTitle : textTitle || attrTitle;
      if (picked) lastTopicTitle = picked;
    }

    const $dateBox = $row.find(".board_forum_date, .board-forum-date").first();
    const lastPostDate = extractDateFromText(($dateBox.length ? $dateBox : $row).text());
    const authorAnchor = ($dateBox.length ? $dateBox : $row).find('a[href*="showuser="]').first();
    const lastAuthor = authorAnchor.length ? cleanWs(authorAnchor.text()) || undefined : undefined;
    const lastAuthorId = extractIdParam(authorAnchor.attr("href"), "showuser");

    forums.push({
      id,
      name,
      url,
      ...(description ? { description } : {}),
      ...(subforums.length ? { subforums } : {}),
      ...(lastPostDate ? { last_post_date: lastPostDate } : {}),
      ...(lastTopicId ? { last_topic_id: lastTopicId } : {}),
      ...(lastTopicTitle ? { last_topic_title: lastTopicTitle } : {}),
      ...(lastAuthor ? { last_author: lastAuthor } : {}),
      ...(lastAuthorId ? { last_author_id: lastAuthorId } : {}),
    });
  });

  return forums;
}

export function parseForumIndex(html: string): ForumCategoryNode[] {
  const $ = cheerio.load(html);
  const categories: ForumCategoryNode[] = [];
  const seenCatIds = new Set<number>();

  $('[id^="fo_"]').each((_, block) => {
    const $block = $(block);
    const rawId = ($block.attr("id") || "").replace(/^fo_/, "");
    if (!/^\d+$/.test(rawId)) return; // skips fo_-1, fo_stat, and placeholders
    const catId = Number(rawId);
    if (catId <= 0 || seenCatIds.has(catId)) return;

    const header =
      $block.children(".maintitle").first().length > 0
        ? $block.children(".maintitle").first()
        : $block.children(".cat_name").first().length > 0
          ? $block.children(".cat_name").first()
          : $block.find(".maintitle, .cat_name").first();
    if (!header.length) return;

    const titleLinks = header.find('a[href*="showforum="]');
    const titleLink = titleLinks.length ? titleLinks.last() : header.find("a").last();
    const title = cleanWs(titleLink.text() || header.text());
    if (!title) return;

    const href = titleLink.attr("href") || `?showforum=${catId}`;
    const url = absolutizeUrl(href);

    let forums = parseForumRows($, $block);
    if (forums.length === 0) {
      forums = parseGuestForumRows($, $block);
    }

    seenCatIds.add(catId);
    categories.push({
      id: catId,
      title,
      url,
      forums,
    });
  });

  return categories;
}

export function parseSubforumPage(
  html: string,
  opts?: { fallback_forum_id?: number; page?: number; st?: number },
): SubforumPageResult {
  const $ = cheerio.load(html);
  const breadcrumbs = parseBreadcrumbs($);

  let forumId: number | undefined;
  const inputF = html.match(/\bipb_input_f\s*=\s*["']?(\d+)["']?/);
  if (inputF && Number(inputF[1]) > 0) forumId = Number(inputF[1]);
  if (!forumId) {
    for (let i = breadcrumbs.length - 1; i >= 0; i--) {
      if (breadcrumbs[i].forum_id) {
        forumId = breadcrumbs[i].forum_id;
        break;
      }
    }
  }
  if (!forumId && opts?.fallback_forum_id) forumId = opts.fallback_forum_id;
  const resolvedForumId = forumId ?? 0;

  // Title: prefer breadcrumb matching forumId, then non-modal .maintitle, then <title>
  let title = "";
  const matchingCrumb = [...breadcrumbs].reverse().find((b) => b.forum_id === resolvedForumId);
  if (matchingCrumb) title = matchingCrumb.title;
  if (!title) {
    $(".borderwrap > .maintitle").each((_, el) => {
      const txt = cleanWs($(el).text());
      if (txt && !/помощник|подфорумы|статистика/i.test(txt)) {
        title = txt;
        return false;
      }
    });
  }
  if (!title) {
    title = cleanWs($("title").text()).replace(/\s*(?:-|\.:.)\s*4PDA.*$/i, "");
  }

  // Child subforums (exclude #navstrip)
  const subforums: ForumIndexItem[] = [];
  const seenSub = new Set<number>();
  $(".borderwrap").each((_, block) => {
    const $block = $(block);
    if ($block.find('td b a[href*="showforum="]').length === 0) return;
    for (const sf of parseForumRows($, $block)) {
      if (sf.id !== resolvedForumId && !seenSub.has(sf.id)) {
        seenSub.add(sf.id);
        subforums.push(sf);
      }
    }
  });

  // Topic rows (7-column table, tracking section dividers)
  const topics: TopicSummary[] = [];
  const seenTopics = new Set<number>();
  let currentSection: TopicSectionKind = "regular";

  $("table.ipbtable").each((_, table) => {
    const $table = $(table);
    // Skip tables that only hold subforums or polls
    if ($table.find('a[href*="showtopic="]').length === 0) return;

    const $rows = $table.children("tbody").length ? $table.children("tbody").children("tr") : $table.children("tr");

    $rows.each((__, tr) => {
      const $tr = $(tr);
      const $tds = $tr.children("td");

      // Section divider rows (td.darkrow1 / td.darkrow3 / th)
      if ($tds.length < 7) {
        const dividerText = cleanWs($tr.find("td.darkrow1, td.darkrow3, th").text() || $tr.text()).toLowerCase();
        if (dividerText.includes("объявлен")) {
          currentSection = "announcement";
        } else if (dividerText.includes("важные темы") || dividerText.includes("закреплен")) {
          currentSection = "pinned";
        } else if (dividerText.includes("темы форума") || dividerText.includes("обычные темы")) {
          currentSection = "regular";
        }
        return;
      }

      const $td0 = $tds.eq(0);
      const $td2 = $tds.eq(2);
      const $td3 = $tds.eq(3);
      const $td4 = $tds.eq(4);
      const $td5 = $tds.eq(5);
      const $td6 = $tds.eq(6);

      // Find the primary topic link (excluding view=getnewpost / st= / minipagelink)
      let $topicLink: cheerio.Cheerio<AnyNode> | undefined;
      $td2.find('a[href*="showtopic="]').each((___, a) => {
        const $a = $(a);
        if ($a.closest(".minipagelink").length > 0) return;
        const href = $a.attr("href") || "";
        if (/[?&](?:view|st)=/i.test(href)) return;
        if (cleanWs($a.text()).length > 0) {
          $topicLink = $a;
          return false;
        }
      });
      if (!$topicLink || !$topicLink.length) return;

      const topicHref = $topicLink.attr("href") || "";
      const topicId = extractIdParam(topicHref, "showtopic");
      if (!topicId || seenTopics.has(topicId)) return;
      seenTopics.add(topicId);

      const topicTitle = cleanWs($topicLink.text());
      if (!topicTitle) return;

      const hasUnread = $td2.find('a[href*="view=getnewpost"]').length > 0;

      // Status icon checks in td[0]
      const statusImg = $td0.find("img").first();
      const statusAlt = (statusImg.attr("alt") || "").trim();
      const statusSrc = (statusImg.attr("src") || "").toLowerCase();
      const statusTitle = (statusImg.attr("title") || "").toLowerCase();
      const isClosed =
        /closed|lock|закрыт/i.test(statusAlt) || /closed|lock/i.test(statusSrc) || /закрыт|closed/i.test(statusTitle);

      // Inspect prefix text inside td[2] without description/curator spans
      const $td2Clone = $td2.clone();
      $td2Clone.find('span[id^="tid-desc-"], span.forumdesc, .minipagelink').remove();
      const td2PrefixText = cleanWs($td2Clone.text());
      const isPinned = currentSection === "pinned" || td2PrefixText.includes("(!)") || /^важно:/i.test(td2PrefixText);
      const hasPoll = td2PrefixText.includes("(?)") || statusAlt === "^" || /^опрос:/i.test(td2PrefixText);

      const subtitle = cleanWs($td2.find('span[id^="tid-desc-"]').first().text()) || undefined;

      // Topic curator: span.forumdesc containing "Куратор темы:"
      let curator: string | undefined;
      let curatorId: number | undefined;
      $td2.find("span.forumdesc, .desc").each((___, el) => {
        const $el = $(el);
        if (/куратор/i.test($el.text())) {
          const curA = $el.find('a[href*="showuser="]').first();
          if (curA.length) {
            curator = cleanWs(curA.text()) || undefined;
            curatorId = extractIdParam(curA.attr("href"), "showuser");
            return false;
          }
        }
      });

      // Inline mini page links -> pages_count
      let pagesCount: number | undefined;
      $td2.find('a[href*="showtopic="][href*="st="]').each((___, a) => {
        const $a = $(a);
        const aTxt = cleanWs($a.text());
        if (/^\d+$/.test(aTxt)) {
          const n = Number(aTxt);
          pagesCount = pagesCount ? Math.max(pagesCount, n) : n;
        } else {
          const st = extractIdParam($a.attr("href"), "st");
          if (st !== undefined) {
            const n = Math.floor(st / 20) + 1;
            pagesCount = pagesCount ? Math.max(pagesCount, n) : n;
          }
        }
      });

      const replies = parseIntCount($td3.text());
      const starterLink = $td4.find('a[href*="showuser="]').first();
      const author = cleanWs(starterLink.length ? starterLink.text() : $td4.text()) || undefined;
      const authorId = extractIdParam(starterLink.attr("href"), "showuser");
      const views = parseIntCount($td5.text());

      const lastPostDate = extractDateFromText($td6.text());
      const lastAuthorLink = $td6.find('a[href*="showuser="]').first();
      let lastPostAuthor = cleanWs(lastAuthorLink.text()) || undefined;
      const lastPostAuthorId = extractIdParam(lastAuthorLink.attr("href"), "showuser");
      if (!lastPostAuthor) {
        const pm = cleanWs($td6.text()).match(/Послед\.?:\s*(.+)$/i);
        if (pm) lastPostAuthor = cleanWs(pm[1]) || undefined;
      }

      topics.push({
        topic_id: topicId,
        title: topicTitle,
        url: `${FORUM_BASE}?showtopic=${topicId}`,
        ...(subtitle ? { subtitle } : {}),
        section: currentSection,
        ...(isPinned ? { is_pinned: true } : {}),
        ...(hasPoll ? { has_poll: true } : {}),
        ...(hasUnread ? { has_unread: true } : {}),
        ...(isClosed ? { is_closed: true } : {}),
        ...(curator ? { curator } : {}),
        ...(curatorId ? { curator_id: curatorId } : {}),
        replies,
        views,
        ...(author ? { author } : {}),
        ...(authorId ? { author_id: authorId } : {}),
        ...(lastPostDate ? { last_post_date: lastPostDate } : {}),
        ...(lastPostAuthor ? { last_post_author: lastPostAuthor } : {}),
        ...(lastPostAuthorId ? { last_post_author_id: lastPostAuthorId } : {}),
        ...(pagesCount && pagesCount > 1 ? { pages_count: pagesCount } : {}),
      });
    });
  });

  const fallbackSt = opts?.st ?? (opts?.page ? (opts.page - 1) * 30 : undefined);
  const pag = parsePagination($, html, 30, fallbackSt);

  return {
    forum_id: resolvedForumId,
    title,
    url: `${FORUM_BASE}?showforum=${resolvedForumId}`,
    breadcrumbs,
    ...(subforums.length ? { subforums } : {}),
    topics,
    page: pag.page,
    total_pages: pag.total_pages,
    has_next: pag.has_next,
  };
}

// ---------------------------------------------------------------------------
// 3. Post Body Recursive DOM->Markdown Walker, Spoiler Tree & Media Collector
// ---------------------------------------------------------------------------

interface ThumbMeta {
  width: number;
  height: number;
  size_label: string;
}

interface SpoilerMeta {
  node: SpoilerNode;
  directMatch: boolean;
  hasMatchingDescendant: boolean;
}

function normalizeBbcode(bb: string): string {
  let codeDepth = 0;
  return bb
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      const lower = line.toLowerCase();
      const opens = (lower.match(/\[code(?:=[^\]]+)?\]/g) || []).length;
      const closes = (lower.match(/\[\/code\]/g) || []).length;
      const inCodeNow = codeDepth > 0 || opens > 0;
      const out = inCodeNow
        ? line.replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ").trimEnd()
        : decodeResidualEntities(line)
            .replace(/[\u200b-\u200d\ufeff]/g, "")
            .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
            .replace(/[ \t]{2,}/g, " ")
            .trim();
      codeDepth = Math.max(0, codeDepth + opens - closes);
      return out;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface RenderContext {
  includeQuotes: boolean;
  outputFormat: "markdown" | "bbcode";
  spoilerMode: SpoilerMode;
  spoilerFilter: string; // normalized lowercase, empty when unset
  collectMedia: boolean;
  thumbMeta: Map<number, ThumbMeta>;
  spoilerMap: Map<Element, SpoilerMeta>;
  imagesByUrl: Map<string, ImageCandidate>;
  attachmentsByUrl: Map<string, PostAttachment>;
}

function parseThumbScripts($: cheerio.CheerioAPI, rootEl: Element): Map<number, ThumbMeta> {
  const map = new Map<number, ThumbMeta>();
  const $root = $(rootEl);

  // 1. Legacy inline <script>fix_linked_img_thumb("id-bb", w, h, "size")</script>
  $root.find("script").each((_, s) => {
    const code = $(s).text();
    if (!code.includes("fix_linked_img_thumb")) return;
    const re = /fix_linked_img_thumb\(\s*["'](\d+)[^"']*["']\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*["']([^"']+)["']\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(code)) !== null) {
      const id = Number(m[1]);
      const width = Number(m[2]);
      const height = Number(m[3]);
      const sizeLabel = cleanWs(m[4]);
      if (id > 0) {
        map.set(id, { width, height, size_label: sizeLabel });
      }
    }
  });

  // 2. Modern 4PDA table[data-attach-img-data='["757","365","41.55 КБ"]']
  $root.find('table[data-attach-img-data], table[id^="ipb-attach-table-"]').each((_, t) => {
    const $t = $(t);
    const dataRaw = ($t.attr("data-attach-img-data") || "").trim();
    if (!dataRaw) return;
    const idAttr = $t.attr("id") || "";
    const idMatch =
      idAttr.match(/ipb-attach-table-(\d+)/i) ||
      ($t.find("a[attach_id]").first().attr("attach_id") || "").match(/^(\d+)$/) ||
      ($t.find('img[id^="ipb-attach-img-"]').first().attr("id") || "").match(/ipb-attach-img-(\d+)/i);
    const id = idMatch ? Number(idMatch[1]) : 0;
    if (!id || map.has(id)) return;
    try {
      const parsed = JSON.parse(dataRaw) as unknown;
      if (Array.isArray(parsed) && parsed.length >= 2) {
        const width = Number(parsed[0]);
        const height = Number(parsed[1]);
        const sizeLabel = parsed[2] !== undefined ? cleanWs(String(parsed[2])) : "";
        if (Number.isFinite(width) && Number.isFinite(height)) {
          map.set(id, { width, height, size_label: sizeLabel });
        }
      }
    } catch {
      // Ignore malformed data-attach-img-data JSON
    }
  });

  return map;
}

function parseStylePx(style: string, prop: "width" | "height"): number {
  const m = style.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*px`, "i"));
  return m ? Number(m[1]) : 0;
}

function isSmileyOrUiIcon($img: cheerio.Cheerio<AnyNode>, src: string): boolean {
  if (!src || src.startsWith("data:")) return true;
  const cls = ($img.attr("class") || "").toLowerCase();
  const alt = cleanWs($img.attr("alt") || "");
  const lowerSrc = src.toLowerCase();
  const isExplicitAttach = /\b(?:ipb-attach|attach|attach-img)\b/.test(cls) || Boolean($img.attr("attach_id"));

  if (/\b(?:emoticon|smilie|smiley|emoji|post-icon)\b/.test(cls)) return true;
  if (
    /style_emoticons|style_images|\/emoticons\/|\/smiles\/|post_snapback|spacer\.gif|blank\.gif|attachicon|mime_types|folder_mime_types/i.test(
      lowerSrc,
    )
  ) {
    return true;
  }

  // Vision-incompatible vector/icon assets
  if (/\.(?:svg|ico)(?:[?#]|$)/i.test(lowerSrc)) {
    return true;
  }

  // Known UI icon alt markers on 4PDA
  if (
    alt === "*" ||
    alt === "->" ||
    alt === "V" ||
    /^перейти к сообщению$/i.test(alt) ||
    /^прикрепленный файл$/i.test(alt) ||
    /^цитата$/i.test(alt)
  ) {
    return true;
  }

  // Tiny GIF emoticons (e.g. smiley alt codes like :) :D :blush:)
  const isGif = /\.gif(?:[?#]|$)/i.test(lowerSrc);
  const isSmileyAlt = /^(?:[:;=8xX][-^oO']?[()DPOp/\\|*3$#@]|:[a-z0-9_+-]+:|\^_\^|o_O|O_o)$/.test(alt);
  if (isGif && isSmileyAlt) return true;

  const style = $img.attr("style") || "";
  const w = Number($img.attr("width") || 0) || parseStylePx(style, "width");
  const h = Number($img.attr("height") || 0) || parseStylePx(style, "height");
  if (!isExplicitAttach) {
    if ((w > 0 && w <= 32) || (h > 0 && h <= 32)) {
      return true;
    }
    if (isGif && w > 0 && w <= 36 && h > 0 && h <= 36) {
      return true;
    }
  }

  return false;
}

function getSpoilerTitleAndBody(
  $: cheerio.CheerioAPI,
  spoilEl: Element,
): { title: string; bodyEl?: Element; fallbackChildren: AnyNode[] } {
  const $el = $(spoilEl);
  const titleEl = $el.children("div.block-title, .block-title").first();
  const title = cleanWs(titleEl.text()) || "Spoiler";
  const bodyEl = $el.children("div.block-body, .block-body").first()[0] as Element | undefined;
  const fallbackChildren = bodyEl ? [] : (spoilEl.children || []).filter((c) => c !== titleEl[0]);
  return { title, bodyEl, fallbackChildren };
}

function formatSpoilerStub(node: SpoilerNode): string {
  const parts: string[] = [];
  if (node.char_length > 0) {
    parts.push(`${node.char_length} chars`);
  }
  if (node.images_count && node.images_count > 0) {
    parts.push(`${node.images_count} ${node.images_count === 1 ? "image" : "images"}`);
  }
  if (node.attachments_count && node.attachments_count > 0) {
    parts.push(`${node.attachments_count} ${node.attachments_count === 1 ? "file" : "files"}`);
  }
  if (parts.length === 0) {
    parts.push("0 chars");
  }
  return `\n[Spoiler: ${node.title} (${parts.join(", ")})]\n`;
}

/**
 * Single O(N) pre-pass over post body DOM to build the full spoiler outline in
 * document pre-order, compute exact expanded char_length, images_count, and
 * attachments_count for each spoiler, and propagate `hasMatchingDescendant`
 * for selective `spoiler_filter` expansion.
 */
function buildSpoilerIndex(
  $: cheerio.CheerioAPI,
  rootEl: Element,
  filterNeedle: string,
): { ordered: SpoilerNode[]; map: Map<Element, SpoilerMeta> } {
  const ordered: SpoilerNode[] = [];
  const map = new Map<Element, SpoilerMeta>();

  const measureNodes = (
    nodes: AnyNode[],
    depth: number,
    parentPath: string,
  ): { text: string; anyMatch: boolean; images: number; attachments: number } => {
    let text = "";
    let anyMatch = false;
    let images = 0;
    let attachments = 0;

    for (const node of nodes) {
      if (node.type === "text") {
        text += (node as { data?: string }).data ?? "";
        continue;
      }
      if (node.type !== "tag") continue;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === "script" || tag === "style" || tag === "noscript") continue;

      const $el = $(el);
      const classes = new Set(($el.attr("class") || "").split(/\s+/).filter(Boolean));
      if (classes.has("signature") || classes.has("post-edit-reason")) continue;

      // Do not include spoilers or media embedded inside quoted posts in this post's spoiler outline
      if (classes.has("post-block") && classes.has("quote")) {
        continue;
      }

      if (classes.has("post-block") && classes.has("spoil")) {
        const { title, bodyEl, fallbackChildren } = getSpoilerTitleAndBody($, el);
        const nextDepth = depth + 1;
        const path = parentPath ? `${parentPath} > ${title}` : title;
        const directMatch = filterNeedle ? path.toLowerCase().includes(filterNeedle) : false;

        const spoilerNode: SpoilerNode = {
          title,
          depth: nextDepth,
          path,
          char_length: 0,
        };
        const meta: SpoilerMeta = {
          node: spoilerNode,
          directMatch,
          hasMatchingDescendant: false,
        };
        ordered.push(spoilerNode);
        map.set(el, meta);

        const bodyNodes = bodyEl ? bodyEl.children || [] : fallbackChildren;
        const inner = measureNodes(bodyNodes, nextDepth, path);
        spoilerNode.char_length = normalizeMarkdown(inner.text).length;
        if (inner.images > 0) spoilerNode.images_count = inner.images;
        if (inner.attachments > 0) spoilerNode.attachments_count = inner.attachments;
        meta.hasMatchingDescendant = inner.anyMatch;

        if (directMatch || inner.anyMatch) anyMatch = true;
        images += inner.images;
        attachments += inner.attachments;
        text += `\n${inner.text}\n`;
        continue;
      }

      if (tag === "a") {
        const hrefRaw = ($el.attr("href") || "").trim();
        if (hrefRaw && !hrefRaw.startsWith("#") && !hrefRaw.startsWith("javascript:")) {
          const absUrl = absolutizeUrl(hrefRaw);
          const dlMatch = absUrl.match(/\/forum\/dl\/post\/(\d+)\/([^?#]+)/i);
          const legacyAttachId = /act=attach/i.test(absUrl) ? extractIdParam(absUrl, "id") : undefined;
          if (dlMatch || legacyAttachId) {
            const innerImg = $el.find("img").first();
            const thumbRaw = (innerImg.attr("src") || innerImg.attr("data-src") || "").trim();
            if (innerImg.length && thumbRaw && !isSmileyOrUiIcon(innerImg, absolutizeUrl(thumbRaw))) {
              images += 1;
              continue;
            }
            attachments += 1;
            const label = cleanWs($el.text());
            if (label) text += label;
            const filename = label || (dlMatch ? safeDecodeFilename(dlMatch[2]) : "");
            if (IMAGE_EXT_RE.test(filename) || IMAGE_EXT_RE.test(absUrl)) {
              images += 1;
            }
            continue;
          }
        }
      }

      if (tag === "img") {
        const rawSrc = ($el.attr("src") || $el.attr("data-src") || "").trim();
        if (rawSrc && !rawSrc.startsWith("data:")) {
          const absSrc = absolutizeUrl(rawSrc);
          if (!isSmileyOrUiIcon($el, absSrc)) {
            images += 1;
          }
        }
        continue;
      }

      if (tag === "br") {
        text += "\n";
        continue;
      }

      const sub = measureNodes(el.children || [], depth, parentPath);
      if (sub.anyMatch) anyMatch = true;
      images += sub.images;
      attachments += sub.attachments;
      text += tag === "p" || tag === "div" || tag === "li" || tag === "tr" ? `\n${sub.text}\n` : sub.text;
    }

    return { text, anyMatch, images, attachments };
  };

  measureNodes(rootEl.children || [], 0, "");
  return { ordered, map };
}

function addImageCandidate(ctx: RenderContext, candidate: ImageCandidate): void {
  if (!ctx.collectMedia || !candidate.url) return;
  const existing = ctx.imagesByUrl.get(candidate.url);
  if (!existing) {
    ctx.imagesByUrl.set(candidate.url, candidate);
  } else {
    // Merge richer metadata (e.g. thumbnail_url, attach_id, dimensions) if available
    if (!existing.thumbnail_url && candidate.thumbnail_url) existing.thumbnail_url = candidate.thumbnail_url;
    if (!existing.attach_id && candidate.attach_id) existing.attach_id = candidate.attach_id;
    if (!existing.alt && candidate.alt) existing.alt = candidate.alt;
    if (!existing.width && candidate.width) existing.width = candidate.width;
    if (!existing.height && candidate.height) existing.height = candidate.height;
    if (!existing.size_label && candidate.size_label) existing.size_label = candidate.size_label;
  }
}

function addAttachment(ctx: RenderContext, att: PostAttachment): void {
  if (!ctx.collectMedia || !att.url) return;
  if (!ctx.attachmentsByUrl.has(att.url)) {
    ctx.attachmentsByUrl.set(att.url, att);
  }
}

function collectFollowingAttachmentTail($: cheerio.CheerioAPI, anchorEl: Element): string {
  const parts: string[] = [];
  let cur: AnyNode | null = anchorEl.next;
  while (cur) {
    if (cur.type === "text") {
      const txt = (cur as { data?: string }).data ?? "";
      parts.push(txt);
      if (txt.includes("\n")) break;
    } else if (cur.type === "tag") {
      const tag = (cur as Element).tagName.toLowerCase();
      if (
        tag === "br" ||
        tag === "a" ||
        tag === "div" ||
        tag === "p" ||
        tag === "table" ||
        tag === "ul" ||
        tag === "ol"
      ) {
        break;
      }
      if (tag !== "script" && tag !== "style") {
        parts.push($(cur).text());
      }
    }
    cur = cur.next;
  }
  return cleanWs(parts.join(" "));
}

function renderTable($: cheerio.CheerioAPI, tableEl: Element, ctx: RenderContext): string {
  const rows: string[][] = [];
  const $table = $(tableEl);
  const $trs = $table.children("tbody").length ? $table.children("tbody").children("tr") : $table.children("tr");
  const effectiveTrs = $trs.length ? $trs : $table.find("tr");

  effectiveTrs.each((_, tr) => {
    const cells: string[] = [];
    $(tr)
      .children("th, td")
      .each((__, cell) => {
        const txt = cleanWs(renderChildren($, cell as Element, ctx)).replace(/\|/g, "\\|");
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

function extractRawCodeText($: cheerio.CheerioAPI, el: Element): string {
  let out = "";
  for (const child of el.children || []) {
    if (child.type === "text") {
      out += (child as { data?: string }).data ?? "";
    } else if (child.type === "tag") {
      const cEl = child as Element;
      const tag = cEl.tagName.toLowerCase();
      if (tag === "br") out += "\n";
      else if (tag === "script" || tag === "style") continue;
      else out += extractRawCodeText($, cEl);
    }
  }
  return out;
}

function renderChildren($: cheerio.CheerioAPI, el: Element, ctx: RenderContext): string {
  return renderNodeList($, el.children || [], ctx);
}

function renderNodeList($: cheerio.CheerioAPI, nodes: AnyNode[], ctx: RenderContext): string {
  let out = "";
  for (const child of nodes) {
    out += renderNode($, child, ctx);
  }
  return out;
}

function renderNode($: cheerio.CheerioAPI, node: AnyNode, ctx: RenderContext): string {
  if (node.type === "text") {
    return ((node as { data?: string }).data ?? "").replace(/\r\n?/g, "\n");
  }
  if (node.type !== "tag") return "";

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "script" || tag === "style" || tag === "noscript") return "";

  const $el = $(el);
  const classAttr = $el.attr("class") || "";
  const classes = new Set(classAttr.split(/\s+/).filter(Boolean));

  // Skip noise / duplicate metadata blocks if encountered inside body
  if (classes.has("signature") || classes.has("post-edit-reason")) return "";
  if (tag === "span" && classes.has("edit") && /отредактировал|edited/i.test($el.text())) {
    return "";
  }

  // Highlighted search match spans -> transparent
  if (classes.has("searchlite")) {
    return renderChildren($, el, ctx);
  }

  // -------------------------------------------------------------------------
  // 4PDA post-block structures: spoil, quote, code, hide, cur, mod, ex
  // -------------------------------------------------------------------------
  if (classes.has("post-block")) {
    // 1. Nested Spoilers
    if (classes.has("spoil")) {
      const { title, bodyEl, fallbackChildren } = getSpoilerTitleAndBody($, el);
      const meta = ctx.spoilerMap.get(el);
      const stubNode: SpoilerNode = meta?.node ?? { title, depth: 1, path: title, char_length: 0 };

      const renderSpoilerBody = (): string => {
        const innerRaw = bodyEl ? renderChildren($, bodyEl, ctx) : renderNodeList($, fallbackChildren, ctx);
        if (ctx.outputFormat === "bbcode") {
          const inner = normalizeBbcode(innerRaw);
          const openTag = title && title !== "Spoiler" && title !== "Спойлер" ? `[spoiler=${title}]` : "[spoiler]";
          return `\n${openTag}\n${inner}\n[/spoiler]\n`;
        }
        const inner = normalizeMarkdown(innerRaw);
        return `\n\n> 📂 **[Spoiler: ${title}]**\n${prefixQuoteLines(inner)}\n> [/Spoiler]\n\n`;
      };

      if (ctx.spoilerFilter) {
        if (meta?.directMatch || meta?.hasMatchingDescendant) {
          return renderSpoilerBody();
        }
        if (ctx.spoilerMode === "none") return "";
        return formatSpoilerStub(stubNode);
      }

      if (ctx.spoilerMode === "none") return "";
      if (ctx.spoilerMode === "summary") {
        // Still collect images[] and attachments[] inside collapsed spoilers in summary mode
        if (ctx.collectMedia) {
          if (bodyEl) renderChildren($, bodyEl, ctx);
          else renderNodeList($, fallbackChildren, ctx);
        }
        return formatSpoilerStub(stubNode);
      }
      return renderSpoilerBody();
    }

    // 2. Quotes
    if (classes.has("quote")) {
      const titleEl = $el.children("div.block-title, .block-title").first();
      const bodyEl = $el.children("div.block-body, .block-body").first()[0] as Element | undefined;

      const snapHref = titleEl.find('a[href*="findpost"], a[href*="pid="], a[href*="p="]').first().attr("href") || "";
      const pid = extractIdParam(snapHref, "pid") ?? extractIdParam(snapHref, "p");

      const rawTitle = cleanWs(titleEl.text())
        .replace(/^Цитата\s*\((.*)\)\s*$/i, "$1")
        .trim();
      const authorOnly = rawTitle.includes("@") ? cleanWs(rawTitle.split("@")[0]) : rawTitle;

      if (!ctx.includeQuotes) {
        if (ctx.outputFormat === "bbcode") return "";
        const label = authorOnly || "Quote";
        return `\n[Quote: ${label}${pid ? ` #${pid}` : ""}]\n`;
      }

      const quoteCtx: RenderContext = {
        ...ctx,
        collectMedia: false, // Never leak quoted screenshots/attachments into this post's media
      };
      const innerRaw = bodyEl
        ? renderChildren($, bodyEl, quoteCtx)
        : renderNodeList(
            $,
            (el.children || []).filter((c) => c !== titleEl[0]),
            quoteCtx,
          );
      if (ctx.outputFormat === "bbcode") {
        const inner = normalizeBbcode(innerRaw);
        const attrs: string[] = [];
        if (authorOnly) attrs.push(`name="${authorOnly.replace(/(["\\])/g, "\\$1")}"`);
        if (pid) attrs.push(`post="${pid}"`);
        const openTag = attrs.length ? `[quote ${attrs.join(" ")}]` : "[quote]";
        return `\n${openTag}\n${inner}\n[/quote]\n`;
      }
      const inner = normalizeMarkdown(innerRaw);
      const header = (rawTitle ? `**${rawTitle}**` : "**Quote**") + (pid ? ` (#${pid})` : "");
      return `\n\n> 💬 ${header}:\n${prefixQuoteLines(inner)}\n\n`;
    }

    // 3. Code Blocks (preserve whitespace verbatim)
    if (classes.has("code")) {
      const titleEl = $el.children("div.block-title, .block-title").first();
      const bodyEl = $el.children("div.block-body, .block-body").first()[0] as Element | undefined;
      const rawLabel = cleanWs(titleEl.text());
      const lang =
        rawLabel && !/^(?:код|code)$/i.test(rawLabel) && /^[a-z0-9_+#.-]{1,20}$/i.test(rawLabel)
          ? rawLabel.toLowerCase()
          : "";
      const codeText = (bodyEl ? extractRawCodeText($, bodyEl) : extractRawCodeText($, el)).replace(
        /^\r?\n|\r?\n$/g,
        "",
      );
      if (ctx.outputFormat === "bbcode") {
        return `\n[code]\n${codeText}\n[/code]\n`;
      }
      return `\n\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
    }

    // 4. Hidden / Staff Blocks (.hide / .cur / .mod / .ex)
    if (classes.has("hide") || classes.has("cur") || classes.has("mod") || classes.has("ex")) {
      let badge = "Hidden";
      let bbTag = "hide";
      if (classes.has("cur")) {
        badge = "Curator";
        bbTag = "cur";
      } else if (classes.has("mod")) {
        badge = "Moderator";
        bbTag = "mod";
      } else if (classes.has("ex")) {
        badge = "Admin";
        bbTag = "ex";
      }

      const titleEl = $el.children("div.block-title, .block-title").first();
      const bodyEl = $el.children("div.block-body, .block-body").first()[0] as Element | undefined;
      const customTitle = cleanWs(titleEl.text());
      const isDefaultRoleTitle =
        customTitle.toLowerCase() === badge.toLowerCase() || /^(?:скрыто|куратор|модератор|админ)$/i.test(customTitle);
      const header = customTitle && !isDefaultRoleTitle ? `[${badge}: ${customTitle}]` : `[${badge}]`;
      const innerRaw = bodyEl
        ? renderChildren($, bodyEl, ctx)
        : renderNodeList(
            $,
            (el.children || []).filter((c) => c !== titleEl[0]),
            ctx,
          );
      if (ctx.outputFormat === "bbcode") {
        const inner = normalizeBbcode(innerRaw);
        return `\n[${bbTag}]${inner}[/${bbTag}]\n`;
      }
      const inner = normalizeMarkdown(innerRaw);
      return `\n\n> **${header}**\n${prefixQuoteLines(inner)}\n\n`;
    }
  }

  // Tables (unwrap 4PDA thumbnail attachment wrapper tables directly without Markdown table chrome!)
  if (tag === "table") {
    const tblId = ($el.attr("id") || "").toLowerCase();
    if (tblId.startsWith("ipb-attach-table-") || $el.attr("data-attach-img-data") !== undefined) {
      const cellOutputs: string[] = [];
      $el.find("td").each((_, td) => {
        const raw = renderChildren($, td as Element, ctx);
        const out = ctx.outputFormat === "bbcode" ? normalizeBbcode(raw) : normalizeMarkdown(raw);
        if (out) cellOutputs.push(out);
      });
      return cellOutputs.length ? `\n${cellOutputs.join("\n")}\n` : "";
    }
    if (ctx.outputFormat === "bbcode") {
      const rowLines: string[] = [];
      const $trs = $el.children("tbody").length ? $el.children("tbody").children("tr") : $el.children("tr");
      ($trs.length ? $trs : $el.find("tr")).each((_, tr) => {
        const cells: string[] = [];
        $(tr)
          .children("th, td")
          .each((__, cell) => {
            const txt = cleanWs(renderChildren($, cell as Element, ctx));
            if (txt) cells.push(txt);
          });
        if (cells.length) rowLines.push(cells.join(" | "));
      });
      return rowLines.length ? `\n${rowLines.join("\n")}\n` : "";
    }
    return renderTable($, el, ctx);
  }

  // Links (including thumbnail image attachments & file attachments!)
  if (tag === "a") {
    const hrefRaw = ($el.attr("href") || "").trim();
    if (!hrefRaw || hrefRaw.startsWith("#") || hrefRaw.startsWith("javascript:")) {
      return renderChildren($, el, ctx);
    }

    const absUrl = absolutizeUrl(hrefRaw);
    const dlMatch = absUrl.match(/\/forum\/dl\/post\/(\d+)\/([^?#]+)/i);
    const legacyAttachId = /act=attach/i.test(absUrl) ? extractIdParam(absUrl, "id") : undefined;
    const isAttachLink = Boolean(dlMatch || legacyAttachId);

    if (isAttachLink) {
      const attachId = dlMatch ? Number(dlMatch[1]) : legacyAttachId;
      const innerImg = $el.find("img").first();

      // Case A: Linked thumbnail image attachment (a[href*="/forum/dl/post/"] > img.attach)
      if (
        innerImg.length &&
        !isSmileyOrUiIcon(innerImg, absolutizeUrl(innerImg.attr("src") || innerImg.attr("data-src") || ""))
      ) {
        const thumbRaw = (innerImg.attr("src") || innerImg.attr("data-src") || "").trim();
        const thumbUrl = thumbRaw ? absolutizeUrl(thumbRaw) : undefined;
        const imgIdAttr = innerImg.attr("attach_id") || innerImg.attr("id") || "";
        const fallbackImgAttachId = imgIdAttr.match(/(\d+)/)?.[1] ? Number(imgIdAttr.match(/(\d+)/)![1]) : undefined;
        const resolvedId = attachId ?? fallbackImgAttachId;
        const meta = resolvedId ? ctx.thumbMeta.get(resolvedId) : undefined;
        const alt =
          cleanWs(innerImg.attr("alt") || $el.attr("title") || (dlMatch ? safeDecodeFilename(dlMatch[2]) : "")) ||
          undefined;

        addImageCandidate(ctx, {
          url: absUrl,
          ...(thumbUrl && thumbUrl !== absUrl ? { thumbnail_url: thumbUrl } : {}),
          ...(resolvedId ? { attach_id: resolvedId } : {}),
          ...(alt ? { alt } : {}),
          ...(meta ? { width: meta.width, height: meta.height, size_label: meta.size_label } : {}),
        });

        const label = alt || "image";
        if (ctx.outputFormat === "bbcode") {
          return `[url=${absUrl}]${label}[/url]`;
        }
        return `![${label}](${absUrl})`;
      }

      // Case B: File attachment (APK/ZIP/PDF/etc. or text link to attached image)
      const textLabel = cleanWs(renderChildren($, el, ctx));
      const filename =
        textLabel ||
        (dlMatch ? safeDecodeFilename(dlMatch[2]) : "") ||
        cleanWs($el.attr("title") || "") ||
        `attachment-${attachId ?? "file"}`;
      const tail = collectFollowingAttachmentTail($, el);
      const size = tail.match(SIZE_RE)?.[1];
      const dlCountStr = tail.match(DOWNLOADS_RE)?.[1];
      const downloads = dlCountStr ? Number(dlCountStr) : undefined;
      const isImageFile = IMAGE_EXT_RE.test(filename) || IMAGE_EXT_RE.test(absUrl);

      addAttachment(ctx, {
        ...(attachId ? { id: attachId } : {}),
        filename,
        url: absUrl,
        ...(size ? { size } : {}),
        ...(downloads !== undefined ? { downloads } : {}),
        ...(isImageFile ? { is_image: true } : {}),
      });

      if (isImageFile) {
        addImageCandidate(ctx, {
          url: absUrl,
          ...(attachId ? { attach_id: attachId } : {}),
          alt: filename,
          ...(size ? { size_label: size } : {}),
        });
      }

      if (ctx.outputFormat === "bbcode") {
        return `[url=${absUrl}]${filename}[/url]`;
      }
      return `[${filename}](${absUrl})`;
    }

    // Regular hyperlink (with compact rendering for icon-only reply snapback arrows)
    const inner = renderChildren($, el, ctx);
    const cleanedInner = cleanWs(inner);
    if (!cleanedInner) {
      const isSnapback =
        /[?&]act=findpost\b/i.test(absUrl) ||
        (/^перейти к сообщению$/i.test(cleanWs($el.attr("title") || "")) && /[?&](?:pid|p)=\d+/i.test(absUrl));
      if (isSnapback) {
        const pid = extractIdParam(absUrl, "pid") ?? extractIdParam(absUrl, "p");
        if (pid) return ctx.outputFormat === "bbcode" ? `[snapback]${pid}[/snapback]` : `↳ (#${pid})`;
      }
    }
    const label = cleanedInner || absUrl;
    if (ctx.outputFormat === "bbcode") {
      return label === absUrl ? absUrl : `[url=${absUrl}]${label}[/url]`;
    }
    return label === absUrl ? absUrl : `[${label}](${absUrl})`;
  }

  // Standalone <img> (inline attached image or regular image vs smiley/UI icon)
  if (tag === "img") {
    const rawSrc = ($el.attr("src") || $el.attr("data-src") || "").trim();
    if (!rawSrc || rawSrc.startsWith("data:")) return "";
    const absSrc = absolutizeUrl(rawSrc);

    if (isSmileyOrUiIcon($el, absSrc)) {
      const alt = cleanWs($el.attr("alt") || "");
      // Preserve textual emoticons like :) or :D, drop UI icon alt text
      if (alt && /^(?:[:;=8xX][-^oO']?[()DPOp/\\|*3$#@]|:[a-z0-9_+-]+:|\^_\^|o_O|O_o)$/.test(alt)) {
        return alt;
      }
      return "";
    }

    const attachIdAttr = ($el.attr("attach_id") || "").trim();
    const attachId = /^\d+$/.test(attachIdAttr) ? Number(attachIdAttr) : undefined;
    const alt = cleanWs($el.attr("alt") || $el.attr("title") || "") || undefined;
    const meta = attachId ? ctx.thumbMeta.get(attachId) : undefined;

    addImageCandidate(ctx, {
      url: absSrc,
      ...(attachId ? { attach_id: attachId } : {}),
      ...(alt ? { alt } : {}),
      ...(meta ? { width: meta.width, height: meta.height, size_label: meta.size_label } : {}),
    });

    if (ctx.outputFormat === "bbcode") {
      return `[img]${absSrc}[/img]`;
    }
    return `![${alt || "image"}](${absSrc})`;
  }

  if (tag === "br") return "\n";
  if (tag === "hr") return ctx.outputFormat === "bbcode" ? "\n[hr]\n" : "\n\n---\n\n";

  if (tag === "code") {
    const c = $el.text();
    if (!c) return "";
    return ctx.outputFormat === "bbcode" ? `[code]${c}[/code]` : `\`${c}\``;
  }

  if (tag === "pre") {
    const c = extractRawCodeText($, el).replace(/^\r?\n|\r?\n$/g, "");
    if (!c) return "";
    return ctx.outputFormat === "bbcode" ? `\n[code]\n${c}\n[/code]\n` : `\n\n\`\`\`\n${c}\n\`\`\`\n\n`;
  }

  // Strikethrough (<s>, <del>, <strike>, or CSS line-through)
  if (tag === "s" || tag === "del" || tag === "strike" || /line-through/i.test($el.attr("style") || "")) {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    if (ctx.outputFormat === "bbcode") return `[s]${trimmed}[/s]`;
    return inner.includes("\n") ? inner : `~~${trimmed}~~`;
  }

  // Underline (<u> or CSS underline — native BBCode [u]...[/u])
  if (tag === "u" || /text-decoration\s*:\s*[^;]*underline/i.test($el.attr("style") || "")) {
    const inner = renderChildren($, el, ctx);
    if (ctx.outputFormat === "bbcode") {
      const trimmed = inner.trim();
      return trimmed ? `[u]${trimmed}[/u]` : inner;
    }
    return inner;
  }

  if (tag === "b" || tag === "strong") {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    if (ctx.outputFormat === "bbcode") return `[b]${trimmed}[/b]`;
    return !inner.includes("\n") ? `**${trimmed}**` : inner;
  }

  if (tag === "i" || tag === "em") {
    const inner = renderChildren($, el, ctx);
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    if (ctx.outputFormat === "bbcode") return `[i]${trimmed}[/i]`;
    return !inner.includes("\n") ? `*${trimmed}*` : inner;
  }

  if (/^h[1-6]$/.test(tag)) {
    const lvl = Number(tag[1]);
    const text = cleanWs(renderChildren($, el, ctx));
    if (!text) return "";
    return ctx.outputFormat === "bbcode" ? `\n\n[b]${text}[/b]\n\n` : `\n\n${"#".repeat(lvl)} ${text}\n\n`;
  }

  if (tag === "ul" || tag === "ol") {
    const ordered = tag === "ol";
    const items: string[] = [];
    $el.children("li").each((idx, li) => {
      const raw = renderChildren($, li as Element, ctx);
      const txt = ctx.outputFormat === "bbcode" ? normalizeBbcode(raw) : normalizeMarkdown(raw);
      if (!txt) return;
      if (ctx.outputFormat === "bbcode") {
        items.push(`[*]${txt}`);
      } else {
        const prefix = `${idx + 1}. `;
        const indented = txt.replace(/\n/g, "\n   ");
        items.push(`${prefix}${indented}`);
      }
    });
    if (!items.length) return "";
    if (ctx.outputFormat === "bbcode") {
      return `\n[list${ordered ? "=1" : ""}]\n${items.join("\n")}\n[/list]\n`;
    }
    return `\n\n${items.join("\n")}\n\n`;
  }

  if (tag === "p") {
    return `\n\n${renderChildren($, el, ctx)}\n\n`;
  }

  if (tag === "div" || tag === "blockquote") {
    const inner = renderChildren($, el, ctx);
    return inner ? `\n${inner}\n` : "";
  }

  return renderChildren($, el, ctx);
}

export interface RenderedPostBody {
  text: string;
  spoilers: SpoilerNode[];
  total_spoilers: number;
  images: ImageCandidate[];
  total_images: number;
  attachments: PostAttachment[];
}

export function renderPostBody($: cheerio.CheerioAPI, bodyEl: Element, opts: PostRenderOptions = {}): RenderedPostBody {
  const outputFormat = opts.output_format === "bbcode" ? "bbcode" : "markdown";
  const spoilerMode: SpoilerMode = opts.spoilers ?? "expand";
  const spoilerFilter = (opts.spoiler_filter || "").trim().toLowerCase();
  const thumbMeta = parseThumbScripts($, bodyEl);
  const { ordered, map } = buildSpoilerIndex($, bodyEl, spoilerFilter);

  const ctx: RenderContext = {
    includeQuotes: opts.include_quotes ?? true,
    outputFormat,
    spoilerMode,
    spoilerFilter,
    collectMedia: true,
    thumbMeta,
    spoilerMap: map,
    imagesByUrl: new Map(),
    attachmentsByUrl: new Map(),
  };

  const rawRendered = renderChildren($, bodyEl, ctx);
  const text = outputFormat === "bbcode" ? normalizeBbcode(rawRendered) : normalizeMarkdown(rawRendered);

  let spoilersOut = ordered;
  if (opts.max_spoilers_depth !== undefined && opts.max_spoilers_depth > 0) {
    spoilersOut = spoilersOut.filter((s) => s.depth <= opts.max_spoilers_depth!);
  }
  if (opts.max_spoilers_outline !== undefined && opts.max_spoilers_outline >= 0) {
    spoilersOut = spoilersOut.slice(0, opts.max_spoilers_outline);
  }

  const allImages = Array.from(ctx.imagesByUrl.values());
  let imagesOut = allImages;
  if (
    opts.max_images_outline !== undefined &&
    opts.max_images_outline > 0 &&
    allImages.length > opts.max_images_outline
  ) {
    imagesOut = allImages.slice(0, opts.max_images_outline);
  }

  return {
    text,
    spoilers: spoilersOut,
    total_spoilers: ordered.length,
    images: imagesOut,
    total_images: allImages.length,
    attachments: Array.from(ctx.attachmentsByUrl.values()),
  };
}

// ---------------------------------------------------------------------------
// 3B. Post Table Parser, Poll Parser & Full Topic Page Parser
// ---------------------------------------------------------------------------

function parseAuthorSidebar(
  $: cheerio.CheerioAPI,
  $sidebar: cheerio.Cheerio<AnyNode>,
  username: string,
  userId?: number,
): PostAuthorInfo | undefined {
  if (!$sidebar.length) return undefined;

  const avatarSrc =
    $sidebar.find("a.user-avatar img[src], img.user-avatar[src]").first().attr("src") ||
    $sidebar.find('img[src*="/avatars/"], img[src*="/av-"]').first().attr("src");
  const avatar = avatarSrc ? absolutizeUrl(avatarSrc) : undefined;

  const title = cleanWs($sidebar.find(".mem-title").first().text()) || undefined;

  // Convert <br> to newlines on a clone for clean line-by-line label extraction
  const $clone = $sidebar.clone();
  $clone.find("script, style").remove();
  $clone.find("br").replaceWith("\n");
  const linesText = $clone.text().replace(/\u00a0/g, " ");

  let online: boolean | undefined;
  if (/\[online\]/i.test(linesText) || $sidebar.find('font[color="green"]').length > 0) {
    online = true;
  } else if (/\[offline\]/i.test(linesText) || $sidebar.find('font[color="red"]').length > 0) {
    online = false;
  }

  let group: string | undefined;
  const grpMatch = linesText.match(/Группа\s*:\s*([^\r\n]+)/i);
  if (grpMatch) group = cleanWs(grpMatch[1]) || undefined;

  let postsCount: number | undefined;
  const postsMatch = linesText.match(/Сообщений\s*:\s*([\d\s]+)/i);
  if (postsMatch) postsCount = parseIntCount(postsMatch[1]);

  let regDate: string | undefined;
  const regMatch = linesText.match(/Регистрация\s*:\s*([\d.]+)/i);
  if (regMatch) regDate = regMatch[1];

  let reputation: number | undefined;
  const repLink = $sidebar.find('a[href*="act=rep&view=history&mid="]').first();
  if (repLink.length) {
    reputation = parseSignedInt(repLink.text());
  } else {
    const repMatch = linesText.match(/Репутация\s*:\s*([+-]?\d+)/i);
    if (repMatch) reputation = parseSignedInt(repMatch[1]);
  }

  const devLink = $sidebar.find('a[href*="/devdb/"]').first();
  const deviceName = devLink.length ? cleanWs(devLink.text()) || undefined : undefined;
  const deviceUrl =
    devLink.length && devLink.attr("href") ? absolutizeUrl(devLink.attr("href")!, SITE_ORIGIN + "/") : undefined;

  const hasExtras = Boolean(
    avatar ||
    title ||
    group ||
    online !== undefined ||
    postsCount !== undefined ||
    regDate ||
    reputation !== undefined ||
    deviceName,
  );
  if (!hasExtras) return undefined;

  return {
    username,
    ...(userId ? { user_id: userId } : {}),
    ...(avatar ? { avatar } : {}),
    ...(title ? { title } : {}),
    ...(group ? { group } : {}),
    ...(online !== undefined ? { online } : {}),
    ...(postsCount !== undefined ? { posts_count: postsCount } : {}),
    ...(regDate ? { reg_date: regDate } : {}),
    ...(reputation !== undefined ? { reputation } : {}),
    ...(deviceName ? { device_name: deviceName } : {}),
    ...(deviceUrl ? { device_url: deviceUrl } : {}),
  };
}

export interface ParsePostTableOptions extends PostRenderOptions {
  topic_id?: number;
  topic_title?: string;
  karma_map?: Record<string, [number, number, number?]>;
  fallback_post_id?: number;
}

export function parsePostTable(
  $: cheerio.CheerioAPI,
  tableEl: Element,
  opts: ParsePostTableOptions = {},
): ForumPost | null {
  const $table = $(tableEl);

  let postId = Number($table.attr("data-post") || 0);
  if (!postId) {
    const entryName = $table.find('a[name^="entry"]').first().attr("name") || "";
    const em = entryName.match(/^entry(\d+)$/i);
    if (em) postId = Number(em[1]);
  }
  if (!postId) {
    const postDivId = $table.find('div.postcolor[id^="post-"]').first().attr("id") || "";
    const pm = postDivId.match(/^post-(\d+)$/i);
    if (pm) postId = Number(pm[1]);
  }
  if (!postId && opts.fallback_post_id) postId = opts.fallback_post_id;
  if (!Number.isSafeInteger(postId) || postId <= 0) return null;

  const $rows = $table.children("tbody").length ? $table.children("tbody").children("tr") : $table.children("tr");
  const $row0 = $rows.eq(0);
  const $row1 = $rows.eq(1);
  const $row2 = $rows.eq(2);

  // Row 0: author + post number + date
  const $h0 = $row0.children("td").eq(0);
  const $h1 = $row0.children("td").eq(1);

  const $authorLink = $h0.find('.normalname a[href*="showuser="], a[href*="showuser="]').first();
  const author =
    cleanWs($authorLink.length ? $authorLink.text() : $h0.find(".normalname").first().text() || $h0.text()) || "Guest";
  const authorId = extractIdParam($authorLink.attr("href"), "showuser");

  const $numLink =
    $h1.find('a[onclick*="link_to_post"]').first().length > 0
      ? $h1.find('a[onclick*="link_to_post"]').first()
      : $h1
          .find('a[href*="view=findpost"], a[href*="act=findpost"]')
          .filter((_, a) => /^#?\d+$/.test(cleanWs($(a).text())))
          .first();

  let postNumber: number | undefined;
  if ($numLink.length) {
    const nm = cleanWs($numLink.text()).match(/#?(\d+)/);
    if (nm) postNumber = Number(nm[1]);
  }

  let topicId = opts.topic_id;
  const numHref = $numLink.attr("href") || "";
  if (!topicId && numHref) {
    topicId = extractIdParam(numHref, "showtopic") ?? extractIdParam(numHref, "t");
  }
  if (!topicId && $row2.length) {
    const repHref = $row2.find('a[href*="act=report"]').first().attr("href") || "";
    topicId = extractIdParam(repHref, "t");
  }

  const url = numHref
    ? absolutizeUrl(numHref)
    : topicId
      ? `${FORUM_BASE}?showtopic=${topicId}&view=findpost&p=${postId}`
      : `${FORUM_BASE}?act=findpost&pid=${postId}`;

  const date = extractDateFromText($h1.text()) || "";

  // Row 1: author sidebar + post body
  const $sidebar = $row1.children("td").eq(0);
  const $contentCell = $row1.children("td").eq(1);
  const authorInfo = parseAuthorSidebar($, $sidebar, author, authorId);
  const authorGroup = authorInfo?.group;
  const includeAuthorInfo = opts.include_author_info !== false;

  const bodyEl =
    ($contentCell.find(`div.postcolor#post-${postId}`).first()[0] as Element | undefined) ??
    ($contentCell.find("div.postcolor").first()[0] as Element | undefined) ??
    ($table.find("div.postcolor").first()[0] as Element | undefined);

  // Extract edit notice, structured edited_at/edited_by, & edit reason
  let editNotice: string | undefined;
  $contentCell.find("span.edit").each((_, sp) => {
    const txt = cleanWs($(sp).text());
    if (/отредактировал|edited/i.test(txt)) {
      editNotice = txt;
    }
  });
  let editedAt: string | undefined;
  let editedBy: string | undefined;
  if (editNotice) {
    const editMatch = editNotice.match(/(?:Сообщение\s+отредактировал|Edited\s+by)\s+(.+?)\s+-\s+(.+)$/i);
    if (editMatch) {
      editedBy = cleanWs(editMatch[1]) || undefined;
      const rawEditDate = extractDateFromText(editMatch[2]) || cleanWs(editMatch[2]);
      editedAt = formatDateIso(rawEditDate, { defaultTz: "msk" }) ?? (rawEditDate || undefined);
    } else {
      const rawEditDate = extractDateFromText(editNotice);
      if (rawEditDate) {
        editedAt = formatDateIso(rawEditDate, { defaultTz: "msk" }) ?? rawEditDate;
      }
    }
  }
  const rawReason = cleanWs($contentCell.find("div.post-edit-reason").first().text());
  const editReason = rawReason
    ? rawReason.replace(/^Причина редактирования\s*:\s*/i, "").trim() || undefined
    : undefined;

  const rendered: RenderedPostBody = bodyEl
    ? renderPostBody($, bodyEl, opts)
    : { text: "", spoilers: [], total_spoilers: 0, images: [], total_images: 0, attachments: [] };

  let text = rendered.text;
  let textTruncated: boolean | undefined;
  let textLength: number | undefined;
  if (opts.max_post_length && opts.max_post_length > 0 && text.length > opts.max_post_length) {
    const t = truncateText(text, opts.max_post_length);
    text = t.text;
    textTruncated = t.truncated;
    textLength = t.originalLength;
  }

  // Karma from ka_p map
  const karmaTuple = opts.karma_map?.[String(postId)];
  const karma = karmaTuple ? karmaTuple[1] : undefined;
  const myVote = karmaTuple && karmaTuple[0] !== 0 ? karmaTuple[0] : undefined;
  const spoilersCapped = rendered.total_spoilers > rendered.spoilers.length;
  const imagesCapped = rendered.total_images > rendered.images.length;

  return {
    post_id: postId,
    ...(postNumber !== undefined ? { post_number: postNumber } : {}),
    ...(topicId ? { topic_id: topicId } : {}),
    ...(opts.topic_title ? { topic_title: opts.topic_title } : {}),
    date,
    author,
    ...(authorId ? { author_id: authorId } : {}),
    ...(authorGroup ? { author_group: authorGroup } : {}),
    ...(includeAuthorInfo && authorInfo ? { author_info: authorInfo } : {}),
    text,
    ...(textTruncated ? { text_truncated: true, text_length: textLength } : {}),
    ...(rendered.spoilers.length ? { spoilers: rendered.spoilers } : {}),
    ...(spoilersCapped ? { total_spoilers: rendered.total_spoilers } : {}),
    ...(rendered.images.length ? { images: rendered.images } : {}),
    ...(imagesCapped ? { total_images: rendered.total_images } : {}),
    ...(rendered.attachments.length ? { attachments: rendered.attachments } : {}),
    ...(editNotice ? { edit_notice: editNotice } : {}),
    ...(editReason ? { edit_reason: editReason } : {}),
    ...(editedAt ? { edited_at: editedAt } : {}),
    ...(editedBy ? { edited_by: editedBy } : {}),
    ...(karma !== undefined ? { karma } : {}),
    ...(myVote !== undefined ? { my_vote: myVote } : {}),
    url,
  };
}

export function parsePollForm(input: string | cheerio.CheerioAPI): TopicPoll | undefined {
  const $ = typeof input === "string" ? cheerio.load(input) : input;

  let $form = $('form[action*="addpoll=1"]').first();
  if (!$form.length) {
    $form = $('form[action*="showtopic="]')
      .filter((_, el) => {
        const $el = $(el);
        return $el.find('input[name^="choice"]').length > 0 || /Всего голосов\s*:/i.test($el.text());
      })
      .first();
  }
  if (!$form.length) return undefined;

  const rawAction = ($form.attr("action") || "").trim();
  const actionUrl = rawAction ? absolutizeUrl(rawAction) : undefined;

  const title =
    cleanWs($form.find('table.ipbtable th[colspan="3"] b, th[colspan="3"] b, th[colspan="3"]').first().text()) ||
    "Опрос";

  const votesMatch = $form.text().match(/Всего голосов\s*:\s*(\d+)/i);
  const totalVotes = votesMatch ? Number(votesMatch[1]) : 0;

  let $qBlocks = $form.find('td.row1[colspan="3"] > div.borderwrap, td[colspan="3"] > div.borderwrap');
  if (!$qBlocks.length) {
    $qBlocks = $form.find("div.borderwrap").filter((_, el) => $(el).find("table.ipbtable").length > 0);
  }
  if (!$qBlocks.length) return undefined;

  const questions: PollQuestion[] = [];
  let canVote = false;
  let hasResults = false;

  $qBlocks.each((qArrIdx, qEl) => {
    const $q = $(qEl);
    const qTitle = cleanWs($q.find(".postdetails strong, .postdetails b, .maintitle").first().text());
    const options: PollOption[] = [];
    // Consistent 1-based positional question/option index across voting and &mode=show results modes
    // (exact submission keys/values are preserved verbatim in input_name and input_value).
    const qIndex = qArrIdx + 1;
    let multiSelect = false;

    $q.find("table.ipbtable tr").each((rowIdx, tr) => {
      const $tr = $(tr);
      const $input = $tr.find('input[type="checkbox"], input[type="radio"]').first();

      if ($input.length) {
        canVote = true;
        const inputType = ($input.attr("type") || "").toLowerCase() === "checkbox" ? "checkbox" : "radio";
        const inputName = ($input.attr("name") || "").trim();
        const inputValue = ($input.attr("value") || "").trim();
        if (inputType === "checkbox") multiSelect = true;

        const label =
          cleanWs($tr.find("td.post2 b, td b, label").first().text()) || cleanWs($tr.find("td.post2, td").text());
        if (!label) return;

        options.push({
          index: options.length + 1,
          label,
          ...(inputName ? { input_name: inputName } : {}),
          input_type: inputType,
          ...(inputValue ? { input_value: inputValue } : {}),
        });
        return;
      }

      // Results mode: 3 td.post2 (or td) cells -> [label, "[ votes ]", "bar [percent%]"]
      const $tds = $tr.children("td.post2").length >= 3 ? $tr.children("td.post2") : $tr.children("td");
      if ($tds.length >= 3) {
        const label = cleanWs($tds.eq(0).text());
        if (!label) return;
        const votesText = cleanWs($tds.eq(1).text());
        const pctText = cleanWs($tds.eq(2).text());
        const pctMatch = pctText.match(/([\d.,]+)\s*%/);
        if (!/\d/.test(votesText) && !pctMatch) return;

        hasResults = true;
        const votes = parseIntCount(votesText);
        const percent = pctMatch ? Number(pctMatch[1].replace(",", ".")) : undefined;

        options.push({
          index: options.length + 1,
          label,
          votes,
          ...(percent !== undefined && Number.isFinite(percent) ? { percent } : {}),
        });
      } else if (rowIdx >= 0) {
        return;
      }
    });

    if (options.length) {
      questions.push({
        index: qIndex,
        title: qTitle || title,
        multi_select: multiSelect,
        options,
      });
    }
  });

  if (!questions.length) return undefined;

  return {
    title,
    total_votes: totalVotes,
    can_vote: canVote,
    has_results: hasResults,
    ...(actionUrl ? { action_url: actionUrl } : {}),
    questions,
  };
}

export interface ParseTopicPageOptions extends PostRenderOptions {
  page?: number;
  st?: number;
  fallback_topic_id?: number;
}

export function parseTopicPage(html: string, opts: ParseTopicPageOptions = {}): TopicPageResult {
  const $ = cheerio.load(html);
  const authKey = extractAuthKeyFromPage($, html);
  const breadcrumbs = parseBreadcrumbs($);

  let topicId = 0;
  const inputT = html.match(/\bipb_input_t\s*=\s*["']?(\d+)["']?/);
  if (inputT && Number(inputT[1]) > 0) topicId = Number(inputT[1]);
  if (!topicId) {
    const linkT =
      $('form[action*="showtopic="]').first().attr("action") || $('a[href*="showtopic="]').first().attr("href");
    topicId = extractIdParam(linkT, "showtopic") ?? opts.fallback_topic_id ?? 0;
  }

  let forumId: number | undefined;
  const inputF = html.match(/\bipb_input_f\s*=\s*["']?(\d+)["']?/);
  if (inputF && Number(inputF[1]) > 0) forumId = Number(inputF[1]);
  if (!forumId) {
    for (let i = breadcrumbs.length - 1; i >= 0; i--) {
      if (breadcrumbs[i].forum_id) {
        forumId = breadcrumbs[i].forum_id;
        break;
      }
    }
  }

  // Topic title & subtitle from .borderwrap > .maintitle containing topicmenu-options
  let title = "";
  let subtitle: string | undefined;

  let $mainTitle = $(".borderwrap > .maintitle")
    .filter((_, el) => {
      const $el = $(el);
      return $el.find("#topicmenu-options").length > 0 || ($.html(el) || "").includes("topicmenu-options");
    })
    .first();

  if (!$mainTitle.length) {
    $mainTitle = $(".borderwrap > .maintitle")
      .filter((_, el) => {
        const txt = cleanWs($(el).text());
        return Boolean(txt) && !/помощник|опрос|быстрый ответ/i.test(txt);
      })
      .first();
  }

  if ($mainTitle.length) {
    const $clone = $mainTitle.clone();
    $clone.find('#topicmenu-options, .popmenubutton, script, style, table, img, a[href^="javascript:"]').remove();
    const $b = $clone.find("b, strong").first();
    if ($b.length) {
      title = cleanWs($b.text());
      $b.remove();
      const rest = cleanWs($clone.text())
        .replace(/^[\s|,\-–—:]+/, "")
        .trim();
      if (rest) subtitle = rest;
    } else {
      const full = cleanWs($clone.text());
      const pipeIdx = full.indexOf("|");
      if (pipeIdx > 0) {
        title = cleanWs(full.slice(0, pipeIdx));
        subtitle = cleanWs(full.slice(pipeIdx + 1)) || undefined;
      } else {
        title = full;
      }
    }
  }
  if (!title) {
    title = cleanWs($("title").text()).replace(/\s*(?:-|\.:.)\s*4PDA.*$/i, "");
  }

  // Topic curator
  let curator: string | undefined;
  let curatorId: number | undefined;
  const curMatch = html.match(
    /Куратор(?:\s+темы)?:\s*<a[^>]+href=["'][^"']*showuser=(\d+)[^"']*["'][^>]*>([^<]+)<\/a>/i,
  );
  if (curMatch) {
    curatorId = Number(curMatch[1]);
    curator = cleanWs(curMatch[2]) || undefined;
  }

  // Favorite state & fav_id from topicmenu-options script
  let isFavorite: boolean | undefined;
  let favId: number | undefined;
  const menuMatch = html.match(/menu_build_menu\(\s*["']topicmenu-options["']\s*,[\s\S]*?\)\s*;/);
  if (menuMatch) {
    const menuStr = menuMatch[0];
    const delMatch =
      menuStr.match(/act=fav[^"']*tact=delete[^"']*selectedtids=(\d+)/i) ||
      menuStr.match(/act=fav[^"']*selectedtids=(\d+)[^"']*tact=delete/i);
    if (delMatch) {
      isFavorite = true;
      favId = Number(delMatch[1]);
    } else if (/act=fav[^"']*type=add/i.test(menuStr)) {
      isFavorite = false;
    }
  }

  // Pagination & karma map
  const fallbackSt = opts.st ?? (opts.page ? (opts.page - 1) * 20 : undefined);
  const pag = parsePagination($, html, 20, fallbackSt);
  const karmaMap = parseKarmaMap(html);

  // Parse posts
  const rawPosts: ForumPost[] = [];
  $("table.ipbtable[data-post]").each((_, el) => {
    const post = parsePostTable($, el as Element, {
      ...opts,
      topic_id: topicId || undefined,
      topic_title: title || undefined,
      karma_map: karmaMap,
    });
    if (post) rawPosts.push(post);
  });

  // Deterministic Pinned Header (Шапка) detection & deduplication
  let hasPinnedHeader: boolean | undefined;
  let pinnedHeader: ForumPost | undefined;
  let posts = rawPosts;

  const isLaterPage =
    pag.page > 1 ||
    (opts.st !== undefined &&
      opts.st > 0 &&
      rawPosts.length > 1 &&
      rawPosts[0].post_number === 1 &&
      rawPosts[1].post_number !== undefined &&
      rawPosts[1].post_number > 2);

  if (isLaterPage && rawPosts.length > 0) {
    const first = rawPosts[0];
    const second = rawPosts[1];
    const isGap =
      first.post_number !== undefined &&
      second?.post_number !== undefined &&
      first.post_number < second.post_number - 1;

    if (first.post_number === 1 || isGap) {
      hasPinnedHeader = true;
      pinnedHeader = { ...first, is_pinned_header: true };
      posts = rawPosts.slice(1);
    }
  } else if (!isLaterPage && rawPosts.length === 21 && rawPosts[0].post_number === 1) {
    hasPinnedHeader = true;
    rawPosts[0] = { ...rawPosts[0], is_pinned_header: true };
  }

  const totalPosts =
    pag.total_items !== undefined
      ? pag.total_items
      : pag.total_pages === 1 && rawPosts.length > 0
        ? rawPosts.length
        : undefined;

  const poll = parsePollForm($);

  return {
    topic_id: topicId,
    ...(forumId ? { forum_id: forumId } : {}),
    title,
    ...(subtitle ? { subtitle } : {}),
    url: `${FORUM_BASE}?showtopic=${topicId}`,
    breadcrumbs,
    ...(curator ? { curator } : {}),
    ...(curatorId ? { curator_id: curatorId } : {}),
    ...(isFavorite !== undefined ? { is_favorite: isFavorite } : {}),
    ...(favId ? { fav_id: favId } : {}),
    ...(hasPinnedHeader ? { has_pinned_header: true } : {}),
    ...(pinnedHeader ? { pinned_header: pinnedHeader } : {}),
    ...(poll ? { poll } : {}),
    page: pag.page,
    total_pages: pag.total_pages,
    ...(totalPosts !== undefined ? { total_posts: totalPosts } : {}),
    posts,
    ...(authKey ? { auth_key: authKey } : {}),
  };
}

// ---------------------------------------------------------------------------
// 4. Search (Posts & Topics), Users, Reputation, Favorites, Mentions, DevDB
// ---------------------------------------------------------------------------

export function parseSearchPosts(
  html: string,
  opts: PostRenderOptions & { query?: string; page?: number; st?: number } = {},
): SearchPostResult {
  const $ = cheerio.load(html);
  const karmaMap = parseKarmaMap(html);
  const posts: ForumPost[] = [];
  const seenPostIds = new Set<number>();

  $("div.borderwrap[data-post]").each((_, wrap) => {
    const $wrap = $(wrap);
    const wrapPid = Number($wrap.attr("data-post") || 0);
    const topicLink = $wrap.children("div.maintitle").find('a[href*="showtopic="]').first();
    const topicId = extractIdParam(topicLink.attr("href"), "showtopic");
    const topicTitle = cleanWs(topicLink.text()) || undefined;

    const tableEl =
      ($wrap.find("table.ipbtable[data-post]").first()[0] as Element | undefined) ??
      ($wrap.find("table.ipbtable").first()[0] as Element | undefined);
    if (!tableEl) return;

    const post = parsePostTable($, tableEl, {
      ...opts,
      topic_id: topicId,
      topic_title: topicTitle,
      karma_map: karmaMap,
      fallback_post_id: wrapPid || undefined,
    });
    if (post && !seenPostIds.has(post.post_id)) {
      seenPostIds.add(post.post_id);
      posts.push(post);
    }
  });

  // Fallback if search page renders direct tables without data-post on .borderwrap
  if (posts.length === 0) {
    $("table.ipbtable[data-post]").each((_, el) => {
      const $wrap = $(el).closest("div.borderwrap");
      const topicLink = $wrap.children("div.maintitle").find('a[href*="showtopic="]').first();
      const post = parsePostTable($, el as Element, {
        ...opts,
        topic_id: extractIdParam(topicLink.attr("href"), "showtopic"),
        topic_title: cleanWs(topicLink.text()) || undefined,
        karma_map: karmaMap,
      });
      if (post && !seenPostIds.has(post.post_id)) {
        seenPostIds.add(post.post_id);
        posts.push(post);
      }
    });
  }

  const fallbackSt = opts.st ?? (opts.page ? (opts.page - 1) * 20 : undefined);
  const pag = parsePagination($, html, 20, fallbackSt);

  return {
    ...(opts.query ? { query: opts.query } : {}),
    page: pag.page,
    total_pages: pag.total_pages,
    has_next: pag.has_next,
    posts,
  };
}

export function parseSearchTopics(
  html: string,
  opts: { query?: string; page?: number; st?: number } = {},
): SearchTopicResult {
  const $ = cheerio.load(html);
  const topics: SearchTopicItem[] = [];
  const seen = new Set<number>();

  $("table.ipbtable tr").each((_, tr) => {
    const $tr = $(tr);
    const $tds = $tr.children("td");
    if ($tds.length < 8) return;

    const $td2 = $tds.eq(2);
    let $topicLink: cheerio.Cheerio<AnyNode> | undefined;
    $td2.find('a[href*="showtopic="]').each((__, a) => {
      const $a = $(a);
      if ($a.closest(".minipagelink").length > 0) return;
      const href = $a.attr("href") || "";
      if (/[?&](?:view|st)=/i.test(href)) return;
      if (cleanWs($a.text()).length > 0) {
        $topicLink = $a;
        return false;
      }
    });
    if (!$topicLink || !$topicLink.length) return;

    const topicId = extractIdParam($topicLink.attr("href"), "showtopic");
    if (!topicId || seen.has(topicId)) return;
    seen.add(topicId);

    const title = cleanWs($topicLink.text());
    if (!title) return;
    const subtitle = cleanWs($td2.find('span[id^="tid-desc-"], .desc').first().text()) || undefined;
    const hasUnread = $td2.find('a[href*="view=getnewpost"]').length > 0;

    const $td3 = $tds.eq(3);
    const forumLink = $td3.find('a[href*="showforum="]').first();
    const forumId = extractIdParam(forumLink.attr("href"), "showforum");
    const forumName = cleanWs(forumLink.length ? forumLink.text() : $td3.text()) || undefined;

    const $td4 = $tds.eq(4);
    const authorLink = $td4.find('a[href*="showuser="]').first();
    const author = cleanWs(authorLink.length ? authorLink.text() : $td4.text()) || undefined;
    const authorId = extractIdParam(authorLink.attr("href"), "showuser");

    const replies = parseIntCount($tds.eq(5).text());
    const views = parseIntCount($tds.eq(6).text());

    const $td7 = $tds.eq(7);
    const lastPostDate = extractDateFromText($td7.text());
    const lastAuthorLink = $td7.find('a[href*="showuser="]').first();
    let lastPostAuthor = cleanWs(lastAuthorLink.text()) || undefined;
    if (!lastPostAuthor) {
      const pm = cleanWs($td7.text()).match(/Послед\.?:\s*(.+)$/i);
      if (pm) lastPostAuthor = cleanWs(pm[1]) || undefined;
    }

    topics.push({
      topic_id: topicId,
      title,
      url: `${FORUM_BASE}?showtopic=${topicId}`,
      ...(subtitle ? { subtitle } : {}),
      ...(forumId ? { forum_id: forumId } : {}),
      ...(forumName ? { forum_name: forumName } : {}),
      ...(author ? { author } : {}),
      ...(authorId ? { author_id: authorId } : {}),
      replies,
      views,
      ...(lastPostDate ? { last_post_date: lastPostDate } : {}),
      ...(lastPostAuthor ? { last_post_author: lastPostAuthor } : {}),
      ...(hasUnread ? { has_unread: true } : {}),
    });
  });

  const fallbackSt = opts.st ?? (opts.page ? (opts.page - 1) * 50 : undefined);
  const pag = parsePagination($, html, 50, fallbackSt);

  return {
    ...(opts.query ? { query: opts.query } : {}),
    page: pag.page,
    total_pages: pag.total_pages,
    has_next: pag.has_next,
    topics,
  };
}

export function parseUserProfile(html: string, fallbackUserId?: number): UserProfile {
  const $ = cheerio.load(html);

  let userId = fallbackUserId ?? 0;
  if (!userId) {
    const qmsHref = $('a[href*="act=qms&mid="]').first().attr("href");
    const repHref = $('a[href*="act=rep&view=history&mid="]').first().attr("href");
    const showHref = $('link[rel="canonical"]').attr("href") || $('a[href*="showuser="]').first().attr("href");
    userId =
      extractIdParam(qmsHref, "mid") ?? extractIdParam(repHref, "mid") ?? extractIdParam(showHref, "showuser") ?? 0;
  }

  const $userBox = $(".user-box").first();
  const username =
    cleanWs($userBox.find("h1").first().text()) ||
    cleanWs($("h1").first().text()) ||
    cleanWs($("title").text()).replace(/\s*(?:-|\.:.)\s*4PDA.*$/i, "");
  const group = cleanWs($userBox.find("h2").first().text()) || undefined;
  const avatarSrc = $userBox.find(".photo img[src], img[src]").first().attr("src");
  const avatar = avatarSrc ? absolutizeUrl(avatarSrc) : undefined;
  const status = cleanWs($userBox.find(".u-note, .title").first().text()) || undefined;

  let regDate: string | undefined;
  let lastSeen: string | undefined;
  let gender: string | undefined;
  let city: string | undefined;
  let birthday: string | undefined;
  let localTime: string | undefined;
  let signature: string | undefined;
  let about: string | undefined;
  let note: string | undefined;

  const devices: UserDevice[] = [];
  const seenDev = new Set<string>();
  const info: Record<string, string> = {};

  $("ul.info-list > li, .info-list li").each((_, li) => {
    const $li = $(li);
    if ($li.closest(".statistic-box").length > 0) return;
    // Collect any DevDB links inside profile info
    $li.find('a[href*="/devdb/"]').each((__, devA) => {
      const href = ($(devA).attr("href") || "").trim();
      const name = cleanWs($(devA).text());
      if (!href || !name) return;
      const devUrl = absolutizeUrl(href, SITE_ORIGIN + "/");
      if (seenDev.has(devUrl)) return;
      seenDev.add(devUrl);
      const slugMatch = devUrl.match(/\/devdb\/([^/?#]+)/i);
      devices.push({
        name,
        url: devUrl,
        ...(slugMatch ? { slug: slugMatch[1] } : {}),
      });
    });

    const label = cleanWs($li.find("span.title, .title").first().text()).replace(/:$/, "");
    const $area = $li.find("div.area, .area").first();
    const val = cleanWs($area.length ? $area.text() : "");
    if (!label || !val) return;

    const lower = label.toLowerCase();
    if (lower.includes("устройств") && $li.find('a[href*="/devdb/"]').length > 0) {
      return;
    }

    if (lower.includes("регистрац")) regDate = val;
    else if (lower.includes("последнее посещен") || lower.includes("последний визит")) lastSeen = val;
    else if (lower === "пол" || lower.startsWith("пол ")) gender = val;
    else if (lower.includes("город")) city = val;
    else if (lower.includes("рождени")) birthday = val;
    else if (lower.includes("время")) localTime = val;
    else if (lower.includes("подпис")) signature = val;
    else if (lower.includes("о себе")) about = val;
    else if (lower.includes("примечан") || lower.includes("заметк")) note = val;
    else info[label] = val;
  });

  // Statistics (.statistic-box — site stats & forum stats)
  let siteKarma: number | undefined;
  let sitePosts: number | undefined;
  let siteComments: number | undefined;
  let forumReputation: number | undefined;
  let forumTopics: number | undefined;
  let forumPosts: number | undefined;

  const $statBox = $(".statistic-box");
  if ($statBox.length) {
    // Link-based exact extractions first
    const repLink = $statBox.find('a[href*="act=rep&view=history&mid="]').first();
    if (repLink.length) forumReputation = parseSignedInt(repLink.text());

    const topicsLink = $statBox.find('a[href*="result=topics"], a[href*="source=top"]').first();
    if (topicsLink.length) forumTopics = parseIntCount(topicsLink.text());

    const postsLink = $statBox.find('a[href*="source=pst"]').first();
    if (postsLink.length) forumPosts = parseIntCount(postsLink.text());

    // Section-aware parsing for site vs forum stat items
    const parseStatSection = ($sec: cheerio.Cheerio<AnyNode>, scope: "site" | "forum" | "auto") => {
      $sec.find("li").each((_, li) => {
        const $li = $(li);
        const label = cleanWs($li.find(".title, span.title").first().text()).toLowerCase();
        const numEl = $li.find(".area, .num, a, strong, b").last();
        const rawVal = cleanWs(numEl.length ? numEl.text() : $li.text().replace(label, ""));
        if (!label || !rawVal) return;

        const isForum =
          scope === "forum" || $li.find('a[href*="/forum/"], a[href*="act=rep"], a[href*="act=search"]').length > 0;

        if (label.includes("карм")) {
          siteKarma = siteKarma ?? parseSignedInt(rawVal);
        } else if (label.includes("коммент")) {
          siteComments = siteComments ?? parseIntCount(rawVal);
        } else if (label.includes("репутац")) {
          forumReputation = forumReputation ?? parseSignedInt(rawVal);
        } else if (label.includes("тем")) {
          forumTopics = forumTopics ?? parseIntCount(rawVal);
        } else if (label.includes("пост") || label.includes("сообщ")) {
          if (isForum) {
            forumPosts = forumPosts ?? parseIntCount(rawVal);
          } else {
            sitePosts = sitePosts ?? parseIntCount(rawVal);
          }
        }
      });
    };

    const $siteBlock = $statBox.find(".site, .site-stat").first();
    const $forumBlock = $statBox.find(".forum, .forum-stat").first();
    if ($siteBlock.length || $forumBlock.length) {
      if ($siteBlock.length) parseStatSection($siteBlock, "site");
      if ($forumBlock.length) parseStatSection($forumBlock, "forum");
    } else {
      // Detect sub-blocks by heading text ("Сайт" vs "Форум")
      let handledSubBlocks = false;
      $statBox.find("ul, div").each((_, sub) => {
        const $sub = $(sub);
        const heading = cleanWs($sub.children("h3, .title, .heading").first().text()).toLowerCase();
        if (heading === "сайт") {
          handledSubBlocks = true;
          parseStatSection($sub, "site");
        } else if (heading === "форум") {
          handledSubBlocks = true;
          parseStatSection($sub, "forum");
        }
      });
      if (!handledSubBlocks) {
        parseStatSection($statBox, "auto");
      }
    }
  }

  return {
    user_id: userId,
    username,
    url: `${FORUM_BASE}?showuser=${userId}`,
    ...(group ? { group } : {}),
    ...(avatar ? { avatar } : {}),
    ...(status ? { status } : {}),
    ...(regDate ? { reg_date: regDate } : {}),
    ...(lastSeen ? { last_seen: lastSeen } : {}),
    ...(gender ? { gender } : {}),
    ...(city ? { city } : {}),
    ...(birthday ? { birthday } : {}),
    ...(localTime ? { local_time: localTime } : {}),
    ...(signature ? { signature } : {}),
    ...(about ? { about } : {}),
    ...(note ? { note } : {}),
    ...(devices.length ? { devices } : {}),
    ...(siteKarma !== undefined ? { site_karma: siteKarma } : {}),
    ...(sitePosts !== undefined ? { site_posts: sitePosts } : {}),
    ...(siteComments !== undefined ? { site_comments: siteComments } : {}),
    ...(forumReputation !== undefined ? { forum_reputation: forumReputation } : {}),
    ...(forumTopics !== undefined ? { forum_topics: forumTopics } : {}),
    ...(forumPosts !== undefined ? { forum_posts: forumPosts } : {}),
    ...(Object.keys(info).length ? { info } : {}),
  };
}

export function parseReputationHistory(
  html: string,
  opts: { user_id?: number; mode?: "to" | "from"; page?: number; st?: number } = {},
): ReputationHistoryResult {
  const $ = cheerio.load(html);

  let userId = opts.user_id ?? 0;
  if (!userId) {
    const midHref =
      $('a[href*="act=rep"][href*="mid="]').first().attr("href") || $('a[href*="showuser="]').first().attr("href");
    userId = extractIdParam(midHref, "mid") ?? extractIdParam(midHref, "showuser") ?? 0;
  }

  const mode: "to" | "from" = opts.mode ?? "to";

  let username: string | undefined;
  $(".maintitle, h1").each((_, el) => {
    const txt = cleanWs($(el).text());
    if (!txt || /помощник/i.test(txt)) return;
    const nameMatch = txt.match(/(?:участника|пользовател[яю]|для|от)\s+(.+?)(?:\s*\[|$)/i);
    if (nameMatch) {
      username = cleanWs(nameMatch[1]) || undefined;
      if (username) return false;
    }
  });

  const entries: ReputationEntry[] = [];
  $("table.ipbtable tr").each((_, tr) => {
    const $tr = $(tr);
    if ($tr.find("th, td.titlemedium").length > 0) return;
    const $tds = $tr.children("td");
    if ($tds.length < 5) return;

    const $td0 = $tds.eq(0);
    const $td1 = $tds.eq(1);
    const $td2 = $tds.eq(2);
    const $td3 = $tds.eq(3);
    const $td4 = $tds.eq(4);

    const userLink = $td0.find('a[href*="showuser="]').first();
    const user = cleanWs(userLink.length ? userLink.text() : $td0.text());
    if (!user) return;
    const entryUserId = extractIdParam(userLink.attr("href"), "showuser");

    const targetLink = $td1.find("a[href]").first();
    const targetTitle = cleanWs(targetLink.length ? targetLink.text() : $td1.text()) || undefined;
    const targetHref = (targetLink.attr("href") || "").trim();
    const targetUrl = targetHref && !targetHref.startsWith("javascript:") ? absolutizeUrl(targetHref) : undefined;

    const reason = cleanWs($td2.text());

    const dirImg = $td3.find("img").first();
    const dirAttr =
      `${dirImg.attr("src") || ""} ${dirImg.attr("alt") || ""} ${dirImg.attr("title") || ""} ${$td3.html() || ""}`.toLowerCase();
    const isDown = /minus|down|neg|red|ponizh|уменьш|пониж/.test(dirAttr) || cleanWs($td3.text()) === "-";
    const direction: "up" | "down" = isDown ? "down" : "up";

    const date = extractDateFromText($td4.text()) || cleanWs($td4.text());

    entries.push({
      user,
      ...(entryUserId ? { user_id: entryUserId } : {}),
      ...(targetTitle ? { target_title: targetTitle } : {}),
      ...(targetUrl ? { target_url: targetUrl } : {}),
      reason,
      direction,
      date,
    });
  });

  const fallbackSt = opts.st ?? (opts.page ? (opts.page - 1) * 100 : undefined);
  const pag = parsePagination($, html, 100, fallbackSt);

  return {
    user_id: userId,
    ...(username ? { username } : {}),
    mode,
    page: pag.page,
    total_pages: pag.total_pages,
    has_next: pag.has_next,
    entries,
  };
}

function mapTrackLabelToType(labelOrVal: string): FavoriteTrackType | undefined {
  const s = labelOrVal.trim().toLowerCase();
  if (!s) return undefined;
  if (s === "none" || s.includes("не уведомл")) return "none";
  if (s === "delayed" || s.includes("первый раз") || s.includes("задерж")) return "delayed";
  if (s === "immediate" || s.includes("каждый раз") || s.includes("немедл")) return "immediate";
  if (s === "daily" || s.includes("каждый день") || s.includes("ежеднев")) return "daily";
  if (s === "weekly" || s.includes("каждую неделю") || s.includes("еженед")) return "weekly";
  if (s === "pinned" || s.includes("первого поста") || s.includes("шапк")) return "pinned";
  return undefined;
}

export function parseFavorites(html: string, opts: { page?: number; st?: number } = {}): FavoritesPageResult {
  const $ = cheerio.load(html);

  const emptyCell = $('td.row1[colspan="7"], td[colspan="7"]')
    .filter((_, el) => /у вас нет избранных|нет подписок/i.test($(el).text()))
    .first();
  if (emptyCell.length) {
    return { items: [], page: 1, total_pages: 1, has_next: false };
  }

  const items: FavoriteItem[] = [];
  const seenFavIds = new Set<number>();

  $("table.ipbtable tr").each((_, tr) => {
    const $tr = $(tr);
    if ($tr.find("th, td.titlemedium").length > 0) return;

    // Extract fav_id from data-item-fid or selectedtids checkbox or delete link
    let favId = 0;
    const fidAttr = $tr.attr("data-item-fid") || $tr.find("[data-item-fid]").first().attr("data-item-fid");
    if (fidAttr && /^\d+$/.test(fidAttr.trim())) {
      favId = Number(fidAttr.trim());
    }
    if (!favId) {
      const cb = $tr.find('input[type="checkbox"]').first();
      if (cb.length) {
        const cbName = (cb.attr("name") || "").trim();
        const cbVal = (cb.attr("value") || "").trim();
        const bracketMatch = cbName.match(/selectedtids\[(\d+)\]/i) || cbName.match(/^id_(\d+)$/i);
        if (bracketMatch) {
          favId = Number(bracketMatch[1]);
        } else if (/^\d+$/.test(cbVal) && Number(cbVal) > 0) {
          favId = Number(cbVal);
        }
      }
    }
    if (!favId) {
      const selHref = $tr.find('a[href*="selectedtids="]').first().attr("href");
      favId = extractIdParam(selHref, "selectedtids") ?? 0;
    }

    // Find topic or forum link
    let $mainLink: cheerio.Cheerio<AnyNode> | undefined;
    let topicId: number | undefined;
    let forumId: number | undefined;

    $tr.find('a[href*="showtopic="]').each((__, a) => {
      const $a = $(a);
      if ($a.closest(".minipagelink").length > 0) return;
      const href = $a.attr("href") || "";
      if (/[?&](?:view|st)=/i.test(href)) return;
      if (cleanWs($a.text()).length > 0) {
        $mainLink = $a;
        topicId = extractIdParam(href, "showtopic");
        return false;
      }
    });

    if (!$mainLink) {
      const $fLink = $tr.find('a[href*="showforum="]').first();
      if ($fLink.length && cleanWs($fLink.text()).length > 0) {
        $mainLink = $fLink;
        forumId = extractIdParam($fLink.attr("href"), "showforum");
      }
    }

    if (!$mainLink || (!topicId && !forumId)) return;
    if (!favId) favId = topicId ?? forumId ?? 0;
    if (!favId || seenFavIds.has(favId)) return;
    seenFavIds.add(favId);

    const title = cleanWs($mainLink.text());
    const url = topicId ? `${FORUM_BASE}?showtopic=${topicId}` : `${FORUM_BASE}?showforum=${forumId}`;
    const hasUnread = $tr.find('a[href*="view=getnewpost"]').length > 0;

    const $tds = $tr.children("td");
    const $titleTd = $mainLink.closest("td");
    let tIdx = -1;
    $tds.each((i, td) => {
      if (td === $titleTd[0]) {
        tIdx = i;
        return false;
      }
    });

    const isPinned =
      $tr.attr("data-item-pin") === "1" ||
      $tr.find('[data-item-pin="1"]').length > 0 ||
      $titleTd.text().includes("(!)") ||
      $tr.find('img[src*="pin"], img[alt*="Закреп"], .pinned').length > 0;

    let replies: number | undefined;
    let author: string | undefined;
    let authorId: number | undefined;
    let lastPostDate: string | undefined;
    let lastPostAuthor: string | undefined;
    let trackLabel: string | undefined;
    let trackType: FavoriteTrackType | undefined;

    if (tIdx >= 0) {
      const $repTd = $tds.eq(tIdx + 1);
      if ($repTd.length && /\d/.test($repTd.text())) {
        replies = parseIntCount($repTd.text());
      }

      const $authTd = $tds.eq(tIdx + 2);
      if ($authTd.length) {
        const aLink = $authTd.find('a[href*="showuser="]').first();
        author = cleanWs(aLink.length ? aLink.text() : $authTd.text()) || undefined;
        authorId = extractIdParam(aLink.attr("href"), "showuser");
      }

      const $lastTd = $tds.eq(tIdx + 3);
      if ($lastTd.length) {
        lastPostDate = extractDateFromText($lastTd.text());
        const lLink = $lastTd.find('a[href*="showuser="]').first();
        lastPostAuthor = cleanWs(lLink.text()) || undefined;
        if (!lastPostAuthor) {
          const pm = cleanWs($lastTd.text()).match(/Послед\.?:\s*(.+)$/i);
          if (pm) lastPostAuthor = cleanWs(pm[1]) || undefined;
        }
      }

      const $trackTd = $tds.eq(tIdx + 4);
      if ($trackTd.length) {
        const selOpt = $trackTd.find("option[selected]").first();
        if (selOpt.length) {
          trackLabel = cleanWs(selOpt.text()) || undefined;
          trackType = mapTrackLabelToType(selOpt.attr("value") || trackLabel || "");
        } else {
          trackLabel = cleanWs($trackTd.text()) || undefined;
          trackType = mapTrackLabelToType(
            $trackTd.attr("data-track-type") || $tr.attr("data-track-type") || trackLabel || "",
          );
        }
      }
    }

    items.push({
      fav_id: favId,
      ...(topicId ? { topic_id: topicId } : {}),
      ...(forumId ? { forum_id: forumId } : {}),
      title,
      url,
      ...(isPinned ? { is_pinned: true } : {}),
      ...(hasUnread ? { has_unread: true } : {}),
      ...(replies !== undefined ? { replies } : {}),
      ...(author ? { author } : {}),
      ...(authorId ? { author_id: authorId } : {}),
      ...(lastPostDate ? { last_post_date: lastPostDate } : {}),
      ...(lastPostAuthor ? { last_post_author: lastPostAuthor } : {}),
      ...(trackType ? { track_type: trackType } : {}),
      ...(trackLabel ? { track_label: trackLabel } : {}),
    });
  });

  const fallbackSt = opts.st ?? (opts.page ? (opts.page - 1) * 30 : undefined);
  const pag = parsePagination($, html, 30, fallbackSt);

  return {
    items,
    page: pag.page,
    total_pages: pag.total_pages,
    has_next: pag.has_next,
  };
}

export function parseMentions(
  html: string,
  opts: PostRenderOptions & { page?: number; st?: number } = {},
): MentionsPageResult {
  const $ = cheerio.load(html);

  const emptyCell = $('td.row1[colspan="7"], td[colspan="7"]')
    .filter((_, el) => /у вас тут ничего нет/i.test($(el).text()))
    .first();
  if (emptyCell.length) {
    return { items: [], page: 1, total_pages: 1, has_next: false };
  }

  const karmaMap = parseKarmaMap(html);
  const items: MentionItem[] = [];
  const seenPostIds = new Set<number>();

  $("div.borderwrap").each((_, wrap) => {
    const $wrap = $(wrap);
    const tableEl =
      ($wrap.find("table.ipbtable[data-post]").first()[0] as Element | undefined) ??
      ($wrap
        .find("table.ipbtable")
        .filter((__, t) => $(t).find(".postcolor").length > 0)
        .first()[0] as Element | undefined);
    if (!tableEl) return;

    const isRead = $wrap.hasClass("read");
    const topicLink = $wrap.children("div.maintitle").find('a[href*="showtopic="]').first();
    const topicId = extractIdParam(topicLink.attr("href"), "showtopic");
    const topicTitle = cleanWs(topicLink.text()) || undefined;
    const wrapPid = Number($wrap.attr("data-post") || 0);

    const post = parsePostTable($, tableEl, {
      ...opts,
      topic_id: topicId,
      topic_title: topicTitle,
      karma_map: karmaMap,
      fallback_post_id: wrapPid || undefined,
    });
    if (!post || seenPostIds.has(post.post_id)) return;
    seenPostIds.add(post.post_id);

    items.push({
      is_read: isRead,
      ...((post.topic_id ?? topicId) ? { topic_id: post.topic_id ?? topicId } : {}),
      ...(topicTitle ? { topic_title: topicTitle } : {}),
      post,
    });
  });

  const fallbackSt = opts.st ?? (opts.page ? (opts.page - 1) * 20 : undefined);
  const pag = parsePagination($, html, 20, fallbackSt);

  return {
    items,
    page: pag.page,
    total_pages: pag.total_pages,
    has_next: pag.has_next,
  };
}

export function parseDevDbDevice(html: string, slugOrUrl: string): DevDbDevice {
  const $ = cheerio.load(html);

  let slug = slugOrUrl.trim();
  let url = `${SITE_ORIGIN}/devdb/${slug.replace(/^\/+|\/+$/g, "")}`;
  try {
    const norm = normalizeDevDbRef(slugOrUrl);
    slug = norm.slug;
    url = norm.url;
  } catch {
    // Keep fallback slug/url if caller passed a display slug
  }

  const title =
    cleanWs($(".product-name h1, .device-title h1, .device-header h1, h1").first().text()) ||
    cleanWs($("title").text()).replace(/\s*(?:-|\||—)\s*4PDA.*$/i, "") ||
    slug;

  const photoSrc =
    $(".product-photo img[src], .device-frame img[src], .photo img[src]").first().attr("src") ||
    $('meta[property="og:image"]').attr("content") ||
    $('link[rel="image_src"]').attr("href");
  const photo = photoSrc ? absolutizeUrl(photoSrc, SITE_ORIGIN + "/") : undefined;

  const specs: DevDbSpecRow[] = [];
  let currentSection: string | undefined;

  const pushSpec = (keyRaw: string, valueRaw: string, section?: string) => {
    const key = cleanWs(keyRaw).replace(/:$/, "");
    const value = cleanWs(valueRaw);
    if (!key || !value) return;
    specs.push({
      ...(section ? { section } : {}),
      key,
      value,
    });
  };

  const extractValueWithBreaks = ($el: cheerio.Cheerio<AnyNode>): string => {
    const $c = $el.clone();
    $c.find("script, style, ul.dropdown-menu, .dropdown-menu").remove();
    $c.find("br").replaceWith(", ");
    return cleanWs($c.text()).replace(/,\s*,+/g, ", ");
  };

  const parseSpecListCollection = ($lists: cheerio.Cheerio<AnyNode>) => {
    $lists.each((_, listEl) => {
      const $list = $(listEl);
      // Check preceding heading for section title if present
      const prevHeading = cleanWs($list.prev("h2, h3, h4, .specifications-title").text());
      if (prevHeading) currentSection = prevHeading;

      $list.children().each((__, child) => {
        const $child = $(child);
        const tag = child.type === "tag" ? (child as Element).tagName.toLowerCase() : "";

        if (
          tag === "h2" ||
          tag === "h3" ||
          tag === "h4" ||
          $child.hasClass("specifications-title") ||
          $child.hasClass("title")
        ) {
          const sec = cleanWs($child.text());
          if (sec) currentSection = sec;
          return;
        }

        if (tag === "dt") {
          const $dd = $child.next("dd");
          if ($dd.length) {
            pushSpec($child.text(), extractValueWithBreaks($dd), currentSection);
          }
          return;
        }

        if (tag === "dl" || tag === "div") {
          const $dts = $child.children("dt").length ? $child.children("dt") : $child.find("dt");
          if ($dts.length) {
            $dts.each((___, dt) => {
              const $dt = $(dt);
              const $dd = $dt.next("dd");
              if ($dd.length) {
                pushSpec($dt.text(), extractValueWithBreaks($dd), currentSection);
              }
            });
            return;
          }
          if (tag === "div") {
            const $kEl = $child.find(".title, .name, .spec-name").first();
            const $vEl = $child.find(".value, .desc, .spec-value, .area").first();
            if ($kEl.length && $vEl.length && $kEl[0] !== $vEl[0]) {
              pushSpec($kEl.text(), extractValueWithBreaks($vEl), currentSection);
            }
          }
          return;
        }

        if (tag === "li") {
          // Section header li (e.g. <li class="title"><h3>Экран</h3></li>)
          const hasOnlyHeading =
            $child.children("h2, h3, h4").length > 0 && $child.find("dt, dd, .value, .desc").length === 0;
          if (hasOnlyHeading) {
            const sec = cleanWs($child.text());
            if (sec) currentSection = sec;
            return;
          }

          // Nested <dl><dt>Key</dt><dd>Value</dd></dl> inside <li>
          const $dts = $child.find("dt");
          if ($dts.length) {
            $dts.each((___, dt) => {
              const $dt = $(dt);
              const $dd = $dt.next("dd");
              if ($dd.length) {
                pushSpec($dt.text(), extractValueWithBreaks($dd), currentSection);
              }
            });
            return;
          }

          // Classic DevDB row: <span class="title">Key</span><span class="value">Val</span>
          const $kEl = $child.find(".title, .name, .spec-name, th").first();
          const $vEl = $child.find(".value, .desc, .spec-value, .area, td").first();
          if ($kEl.length && $vEl.length && $kEl[0] !== $vEl[0]) {
            pushSpec($kEl.text(), extractValueWithBreaks($vEl), currentSection);
            return;
          }

          // Fallback: two direct spans/divs
          const $spans = $child.children("span, div");
          if ($spans.length >= 2) {
            pushSpec($spans.eq(0).text(), extractValueWithBreaks($spans.eq(1)), currentSection);
          }
        }
      });
    });
  };

  const $allSpecLists = $(".specifications-list");
  if ($allSpecLists.length) {
    // Prefer full sectioned .content .specifications-list over the duplicated 6-row .item-info summary box
    const $nonSummaryLists = $allSpecLists.filter((_, el) => $(el).closest(".item-info").length === 0);
    if ($nonSummaryLists.length) {
      parseSpecListCollection($nonSummaryLists);
    }
    if (specs.length === 0) {
      currentSection = undefined;
      parseSpecListCollection($allSpecLists);
    }
  } else {
    // Fallback table/dl specs layout
    $("table.specifications-table tr, .specifications tr").each((_, tr) => {
      const $tr = $(tr);
      const $cells = $tr.children("th, td");
      if ($cells.length === 1) {
        const sec = cleanWs($cells.text());
        if (sec) currentSection = sec;
      } else if ($cells.length >= 2) {
        pushSpec($cells.eq(0).text(), extractValueWithBreaks($cells.eq(1)), currentSection);
      }
    });
  }

  return {
    slug,
    title,
    url,
    ...(photo ? { photo } : {}),
    specs,
  };
}

const DEVDB_NON_DEVICE_SLUGS = new Set([
  "search",
  "phones",
  "tablets",
  "smartwatch",
  "smartwatches",
  "ebook",
  "ebooks",
  "pda",
  "pnd",
  "compare",
  "brands",
  "all",
  "new",
]);

export function parseDevDbSearch(html: string): DevDbSearchItem[] {
  const $ = cheerio.load(html);
  const items: DevDbSearchItem[] = [];
  const seenSlugs = new Set<string>();

  const tryAdd = (href: string, rawTitle: string, thumbSrc?: string) => {
    const title = cleanWs(rawTitle);
    if (!href || !title) return;
    let norm: { slug: string; url: string };
    try {
      norm = normalizeDevDbRef(href);
    } catch {
      return;
    }
    const lowerSlug = norm.slug.toLowerCase();
    if (
      !norm.slug ||
      DEVDB_NON_DEVICE_SLUGS.has(lowerSlug) ||
      lowerSlug.startsWith("search") ||
      seenSlugs.has(lowerSlug)
    ) {
      return;
    }
    seenSlugs.add(lowerSlug);
    const thumbnail = thumbSrc ? absolutizeUrl(thumbSrc, SITE_ORIGIN + "/") : undefined;
    items.push({
      slug: norm.slug,
      title,
      url: norm.url,
      ...(thumbnail ? { thumbnail } : {}),
    });
  };

  // Primary: live 4PDA DevDB search cards (.frame > .name > a) — clean text without broken "XiaomiXiaomi" img title
  $(".frame").each((_, frameEl) => {
    const $frame = $(frameEl);
    const $nameLink = $frame.find('.name a[href*="/devdb/"]').first();
    const $link = $nameLink.length
      ? $nameLink
      : $frame
          .find('a[href*="/devdb/"]')
          .filter((__, a) => cleanWs($(a).text()).length > 0)
          .first();
    if (!$link.length) return;

    const href = ($link.attr("href") || "").trim();
    const title = cleanWs($link.text());
    const thumbSrc =
      $frame.find("img[src]").first().attr("src") ||
      $frame.parent().find('a[href*="/devdb/"] img[src], img[src]').first().attr("src");
    tryAdd(href, title, thumbSrc);
  });

  // Fallback: scan non-empty text anchors pointing to /devdb/<slug> (skipping image-only links)
  if (items.length === 0) {
    $('a[href*="/devdb/"]').each((_, a) => {
      const $a = $(a);
      const title = cleanWs($a.text());
      if (!title) return;
      const href = ($a.attr("href") || "").trim();
      const thumbSrc = $a.closest("li, .item, .product, .box").find("img[src]").first().attr("src");
      tryAdd(href, title, thumbSrc);
    });
  }

  return items;
}

export function parseActionError(html: string): ActionFeedback {
  const trimmed = html.trim();
  if (!trimmed) return { ok: false, error: "Empty response from 4PDA." };

  // Plain-text micro-endpoint responses (e.g. zka.php, act=zmod)
  if (!trimmed.includes("<")) {
    if (/^ok(?:\s*:.*)?$/i.test(trimmed)) {
      return { ok: true, message: trimmed };
    }
    if (/^(?:evote|error|fail|denied|0)$/i.test(trimmed)) {
      return { ok: false, error: trimmed };
    }
    return { ok: true, message: trimmed };
  }

  const $ = cheerio.load(html);

  // 1. Modern 4PDA error container (strip embedded <style>/<script>/<title>/.footer!)
  const $errDoc = $("#html-err-doc-content").first();
  if ($errDoc.length) {
    const $clone = $errDoc.clone();
    $clone.find("style, script, title, meta, link, noscript, .footer").remove();
    const $textEl = $clone.find(".content .text, .text, .content").first();
    const msg = cleanWs($textEl.length ? $textEl.text() : $clone.text());
    if (msg) return { ok: false, error: msg };
  }

  // 2. Classic IPB 2.x .errorwrap
  const $errWrap = $(".errorwrap").first();
  if ($errWrap.length) {
    const paragraphs = $errWrap
      .find("p")
      .map((_, p) => cleanWs($(p).text()))
      .get()
      .filter(Boolean);
    const msg =
      paragraphs.join(" ").trim() ||
      cleanWs($errWrap.text())
        .replace(/^Обнаружена ошибка\s*:\s*/i, "")
        .trim();
    if (msg) return { ok: false, error: msg };
  }

  // 3. Generic danger alert
  const $danger = $(".alert-danger, .err-msg").first();
  if ($danger.length) {
    const msg = cleanWs($danger.text());
    if (msg) return { ok: false, error: msg };
  }

  // 4. Success banner (#dff0d8 / .alert-success / .redirectwrap)
  const $success = $('[style*="dff0d8" i], [style*="223, 240, 216"], .alert-success, .redirectwrap').first();
  if ($success.length) {
    const msg = cleanWs($success.text());
    if (msg) return { ok: true, message: msg };
  }

  return { ok: true };
}

export function parsePostEditForm(html: string): PostEditFormResult {
  const $ = cheerio.load(html);
  const $textarea = $('textarea[name="Post"], textarea[name="post"], textarea#ed-0_textarea').first();

  if (!$textarea.length) {
    const feedback = parseActionError(html);
    let error = !feedback.ok ? feedback.error : undefined;
    if (!error && /nopermission|не имеете прав|нет доступа|нет прав/i.test(html)) {
      error = "Permission denied (nopermission) to edit or quote this post.";
    }
    return {
      allowed: false,
      error: error || "Post form textarea not found.",
    };
  }

  const bbcode = $textarea.text().replace(/\r\n?/g, "\n");
  const editReason = cleanWs($('input[name="post_edit_reason"]').first().attr("value") || "") || undefined;
  const authKey = extractAuthKeyFromPage($, html);

  const formF =
    Number($('input[name="f"]').first().attr("value") || 0) ||
    Number(html.match(/\bipb_input_f\s*=\s*["']?(\d+)["']?/)?.[1] || 0);
  const formT =
    Number($('input[name="t"]').first().attr("value") || 0) ||
    Number(html.match(/\bipb_input_t\s*=\s*["']?(\d+)["']?/)?.[1] || 0);
  const formP = Number($('input[name="p"]').first().attr("value") || 0);

  return {
    allowed: true,
    bbcode,
    ...(editReason ? { edit_reason: editReason } : {}),
    ...(authKey ? { auth_key: authKey } : {}),
    ...(formF > 0 ? { forum_id: formF } : {}),
    ...(formT > 0 ? { topic_id: formT } : {}),
    ...(formP > 0 ? { post_id: formP } : {}),
  };
}
