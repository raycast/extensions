import * as cheerio from "cheerio";
import type {
  ForumIndexCategory,
  ForumIndexForum,
  ForumIndexSubforum,
  ForumSubforumSummary,
  ForumTopicItem,
  TopicSectionKind,
  TrackerSearchItem,
  TrackerSearchPageResult,
  ViewForumPageResult,
} from "../types";
import {
  DEFAULT_SITE_ORIGIN,
  absolutizeUrl,
  buildDlUrl,
  buildTopicUrl,
  buildViewForumUrl,
  formatBytes,
  formatDateIso,
  parseSizeToBytes,
} from "../urls";
import { resolveTorrentStatus } from "./api";
import {
  cleanInlineText,
  extractBreadcrumbs,
  extractForumMessage,
  extractPagination,
  parseFormattedInt,
} from "./common";

export function parseForumIndex(html: string, siteOrigin = DEFAULT_SITE_ORIGIN): ForumIndexCategory[] {
  const $ = cheerio.load(html);
  const categories: ForumIndexCategory[] = [];

  $("div.category[id^='c-']").each((_, catEl) => {
    const $cat = $(catEl);
    const idAttr = $cat.attr("id") || "";
    const catIdMatch = idAttr.match(/^c-(\d+)$/);
    if (!catIdMatch) return;
    const catId = Number(catIdMatch[1]);

    const $catLink = $cat.find("h3.cat_title a").first();
    const title = cleanInlineText($catLink.text() || $cat.find("h3.cat_title").first().text());
    const catHref = $catLink.attr("href");

    const forums: ForumIndexForum[] = [];
    $cat.find("table.forums tr[id^='f-']").each((__, fEl) => {
      const $f = $(fEl);
      const fIdMatch = ($f.attr("id") || "").match(/^f-(\d+)$/);
      if (!fIdMatch) return;
      const forumId = Number(fIdMatch[1]);

      const $fLink = $f.find("h4.forumlink a[href*='viewforum.php?f=']").first();
      const fName = cleanInlineText($fLink.text());
      if (!fName) return;

      const desc = cleanInlineText($f.find("p.forum_desc").first().text()) || undefined;
      const subforums: ForumIndexSubforum[] = [];

      // Skip promoted/external links (`p.subforums.ext-links`)
      $f.find("p.subforums:not(.ext-links) span.sf_title a[href*='viewforum.php?f=']").each((___, sfEl) => {
        const sfHref = $(sfEl).attr("href") || "";
        const sfm = sfHref.match(/[?&]f=(\d+)/i);
        if (!sfm) return;
        const sfId = Number(sfm[1]);
        const sfName = cleanInlineText($(sfEl).text());
        if (!sfName) return;
        subforums.push({
          id: sfId,
          name: sfName,
          url: buildViewForumUrl(sfId, { siteOrigin }),
        });
      });

      const forum: ForumIndexForum = {
        id: forumId,
        name: fName,
        url: buildViewForumUrl(forumId, { siteOrigin }),
      };
      if (desc) forum.description = desc;
      if (subforums.length > 0) forum.subforums = subforums;
      forums.push(forum);
    });

    if (title || forums.length > 0) {
      categories.push({
        id: catId,
        title: title || `Category ${catId}`,
        url: catHref ? absolutizeUrl(catHref, siteOrigin) : absolutizeUrl(`index.php?c=${catId}`, siteOrigin),
        forums,
      });
    }
  });

  return categories;
}

function classifyTopicSection(label: string): TopicSectionKind {
  const s = cleanInlineText(label).toLowerCase();
  if (s.includes("правил")) return "rules";
  if (s.includes("важн")) return "important";
  if (s.includes("объявлен")) return "announcement";
  if (s.includes("модератор")) return "moderation";
  if (s.includes("прилеп")) return "pinned";
  return "regular";
}

export function parseViewForum(
  html: string,
  forumId: number,
  fallbackPage = 1,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): ViewForumPageResult {
  const $ = cheerio.load(html);
  const breadcrumbs = extractBreadcrumbs($, siteOrigin);
  const forumMessage = extractForumMessage($);

  const rawH1 = cleanInlineText($("h1.maintitle a, h1.maintitle").first().text());
  const rawTitle = cleanInlineText($("title").text())
    .replace(/\s*\[стр\.\s*\d+\]\s*/i, " ")
    .replace(/\s*::\s*RuTracker\.org\s*$/i, "")
    .trim();
  const title = rawH1 || rawTitle.split("::")[0]?.trim() || `Forum ${forumId}`;

  const subforums: ForumSubforumSummary[] = [];
  const seenSub = new Set<number>();
  $("table.forumline.forum tr").each((_, tr) => {
    const $tr = $(tr);
    const $link = $tr.find("h4.forumlink a[href*='viewforum.php?f=']").first();
    if (!$link.length) return;
    const href = $link.attr("href") || "";
    const fm = href.match(/[?&]f=(\d+)/i);
    if (!fm) return;
    const sfId = Number(fm[1]);
    if (seenSub.has(sfId) || sfId === forumId) return;
    seenSub.add(sfId);

    const sfName = cleanInlineText($link.text());
    const $tds = $tr.children("td");
    const topicsCount = $tds.length >= 3 ? parseFormattedInt($tds.eq(2).text()) : undefined;
    const postsCount = $tds.length >= 4 ? parseFormattedInt($tds.eq(3).text()) : undefined;

    const $lastA = $tr.find("h6.last_topic a[href*='viewtopic.php']").first();
    const lastHref = $lastA.attr("href") || "";
    const ltm = lastHref.match(/[?&]t=(\d+)/i);
    const lastTopicId = ltm ? Number(ltm[1]) : undefined;
    const lastTopicTitle = cleanInlineText($lastA.attr("title") || $lastA.text()) || undefined;
    const lastDateRaw = cleanInlineText($tr.find("td").last().find("p").first().text());
    const lastPostAt = formatDateIso(lastDateRaw);

    const sf: ForumSubforumSummary = {
      forum_id: sfId,
      name: sfName,
      url: buildViewForumUrl(sfId, { siteOrigin }),
    };
    if (topicsCount !== undefined) sf.topics_count = topicsCount;
    if (postsCount !== undefined) sf.posts_count = postsCount;
    if (lastTopicId) sf.last_topic_id = lastTopicId;
    if (lastTopicTitle) sf.last_topic_title = lastTopicTitle;
    if (lastPostAt) sf.last_post_at = lastPostAt;
    subforums.push(sf);
  });

  const topics: ForumTopicItem[] = [];
  const seenTopics = new Set<number>();
  let currentSection: TopicSectionKind = "regular";

  $("table.vf-table tr, table.forumline tr").each((_, tr) => {
    const $tr = $(tr);
    const $sep = $tr.children("td.topicSep").first();
    if ($sep.length) {
      currentSection = classifyTopicSection($sep.text());
      return;
    }

    if (!$tr.hasClass("hl-tr") && !($tr.attr("id") || "").startsWith("tr-")) {
      return;
    }

    const rawTid = $tr.attr("data-topic_id") || ($tr.attr("id") || "").replace(/^tr-/, "") || "";
    const topicId = Number(rawTid);
    if (!Number.isInteger(topicId) || topicId <= 0 || seenTopics.has(topicId)) return;

    const $titleLink = $tr.find(`a#tt-${topicId}, a.tt-text, a.torTopic, a.topictitle`).first();
    const topicTitle = cleanInlineText($titleLink.text());
    if (!topicTitle) return;
    seenTopics.add(topicId);

    const iconSrc = ($tr.find("td.vf-col-icon img.topic_icon").attr("src") || "").toLowerCase();
    const isLocked = iconSrc.includes("lock");
    const isUnread = $tr.find("a.t-is-unread").length > 0 || iconSrc.includes("_new");

    const $statusEl = $tr.find(".tor-icon").first();
    const statusSymbol = cleanInlineText($statusEl.text()) || undefined;
    const statusLabel = cleanInlineText($statusEl.attr("title")) || undefined;
    const statusCls = $statusEl.attr("class") || undefined;
    const statusInfo =
      statusSymbol || statusLabel
        ? resolveTorrentStatus({ symbol: statusSymbol, className: statusCls, labelRu: statusLabel })
        : undefined;

    const $authorLink = $tr.find("a.topicAuthor, .topicAuthor a").first();
    const author = cleanInlineText($authorLink.text()) || undefined;
    const authorHref = $authorLink.attr("href") || "";
    const authorIdMatch = authorHref.match(/[?&]u=(\d+)/i);
    const authorId = authorIdMatch ? Number(authorIdMatch[1]) : undefined;

    const $torCell = $tr.find("td.vf-col-tor").first();
    const seeders = parseFormattedInt($torCell.find(".seedmed, .seed").first().text());
    const leechers = parseFormattedInt($torCell.find(".leechmed, .leech").first().text());
    const $dlLink = $torCell.find("a.f-dl, a.dl-stub, a[href*='dl.php']").first();
    const sizeText = cleanInlineText($dlLink.text()) || undefined;
    const sizeBytes = parseSizeToBytes(sizeText);
    const dlHref = $dlLink.attr("href") || undefined;

    const $repCell = $tr.find("td.vf-col-replies").first();
    const replies = parseFormattedInt($repCell.find("span[title*='Ответов'], p:first-child span").first().text());
    const downloads = parseFormattedInt($repCell.find("p[title*='скачан'] b, p:nth-child(2) b").first().text());

    const $lastCell = $tr.find("td.vf-col-last-post").first();
    const lastDateRaw = cleanInlineText($lastCell.find("p").first().text());
    const lastPostAt = formatDateIso(lastDateRaw);
    const $lastAuthorLink = $lastCell.find("a[href*='profile.php']").first();
    const lastPostAuthor = cleanInlineText($lastAuthorLink.text()) || undefined;
    const lastAuthorIdMatch = ($lastAuthorLink.attr("href") || "").match(/[?&]u=(\d+)/i);
    const lastPostAuthorId = lastAuthorIdMatch ? Number(lastAuthorIdMatch[1]) : undefined;
    const lastPostHref = $lastCell.find("a[href*='viewtopic.php?p=']").first().attr("href") || "";
    const lastPostIdMatch = lastPostHref.match(/[?&]p=(\d+)/i);
    const lastPostId = lastPostIdMatch ? Number(lastPostIdMatch[1]) : undefined;

    const item: ForumTopicItem = {
      topic_id: topicId,
      title: topicTitle,
      url: buildTopicUrl(topicId, { siteOrigin }),
      section: currentSection,
    };
    if (statusInfo) {
      item.status = statusInfo.status;
      if (statusInfo.symbol) item.status_symbol = statusInfo.symbol;
      if (statusInfo.code !== undefined) item.status_code = statusInfo.code;
    }
    if (isLocked) item.is_locked = true;
    if (isUnread) item.is_unread = true;
    if (author) item.author = author;
    if (authorId) item.author_id = authorId;
    if (sizeBytes !== undefined) {
      item.size_bytes = sizeBytes;
      item.size_human = formatBytes(sizeBytes);
    } else if (sizeText) {
      item.size_human = sizeText;
    }
    if (seeders !== undefined) item.seeders = seeders;
    if (leechers !== undefined) item.leechers = leechers;
    if (replies !== undefined) item.replies = replies;
    if (downloads !== undefined) item.downloads = downloads;
    if (lastPostAt) item.last_post_at = lastPostAt;
    if (lastPostAuthor) item.last_post_author = lastPostAuthor;
    if (lastPostAuthorId) item.last_post_author_id = lastPostAuthorId;
    if (lastPostId) item.last_post_id = lastPostId;
    if (dlHref) item.dl_url = absolutizeUrl(dlHref, siteOrigin);

    topics.push(item);
  });

  const pg = extractPagination($, 50, fallbackPage);

  return {
    forum_id: forumId,
    title,
    url: buildViewForumUrl(forumId, {
      start: pg.page > 1 ? (pg.page - 1) * 50 : undefined,
      siteOrigin,
    }),
    breadcrumbs,
    ...(subforums.length > 0 ? { subforums } : {}),
    topics,
    page: pg.page,
    total_pages: pg.total_pages,
    has_next: pg.has_next,
    ...(forumMessage ? { forum_message: forumMessage } : {}),
  };
}

export function parseTrackerSearch(
  html: string,
  fallbackPage = 1,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): TrackerSearchPageResult {
  const $ = cheerio.load(html);
  const forumMessage = extractForumMessage($);

  const totalBanner = cleanInlineText($("p.med.bold").first().text());
  const cappedAt500 = /max:\s*500/i.test(totalBanner) && /(?:поиска:\s*500\b|500\s*\(max:\s*500\))/i.test(totalBanner);

  let searchId: string | undefined;
  $("a.pg[href*='search_id=']").each((_, el) => {
    if (searchId) return;
    const href = $(el).attr("href") || "";
    const m = href.match(/[?&]search_id=([a-zA-Z0-9_-]+)/);
    if (m) searchId = m[1];
  });

  const items: TrackerSearchItem[] = [];
  const seenIds = new Set<number>();

  $("#tor-tbl tbody tr.tCenter").each((_, tr) => {
    const $tr = $(tr);
    const rawTid =
      $tr.attr("data-topic_id") ||
      $tr.find("a.tLink").attr("data-topic_id") ||
      ($tr.attr("id") || "").replace(/^tr-/, "") ||
      "";
    const topicId = Number(rawTid);
    if (!Number.isInteger(topicId) || topicId <= 0 || seenIds.has(topicId)) return;

    const $tds = $tr.children("td");
    const $titleLink = $tr.find("a.tLink, a.tt-text").first();
    const title = cleanInlineText($titleLink.text());
    if (!title) return;
    seenIds.add(topicId);

    const $statusTd = $tds.eq(1);
    const $statusSpan = $statusTd.find("span.tor-icon").first();
    const statusSymbol = cleanInlineText($statusSpan.text()) || undefined;
    const statusTitle = cleanInlineText($statusTd.attr("title") || $statusSpan.attr("title")) || undefined;
    const statusCls = $statusSpan.attr("class") || undefined;
    const statusInfo =
      statusSymbol || statusTitle
        ? resolveTorrentStatus({ symbol: statusSymbol, className: statusCls, labelRu: statusTitle })
        : undefined;

    const $forumLink = $tr.find("a.gen.f").first();
    const forumName = cleanInlineText($forumLink.text()) || undefined;
    const fm = ($forumLink.attr("href") || "").match(/[?&]f=(\d+)/i);
    const forumId = fm ? Number(fm[1]) : undefined;

    const $authorLink = $tr.find(".u-name a").first();
    const author = cleanInlineText($authorLink.text()) || undefined;
    const am = ($authorLink.attr("href") || "").match(/[?&](?:pid|rid|u)=(\d+)/i);
    const authorId = am ? Number(am[1]) : undefined;

    const $sizeTd = $tr.find("td.tor-size").first();
    const rawBytesAttr = $sizeTd.attr("data-ts_text");
    const parsedAttrBytes = rawBytesAttr && /^\d+$/.test(rawBytesAttr.trim()) ? Number(rawBytesAttr.trim()) : undefined;
    const $dlLink = $sizeTd.find("a.tr-dl, a.dl-stub, a[href*='dl.php']").first();
    const sizeText = cleanInlineText($dlLink.text().replace(/[↓⬇]/g, "")) || undefined;
    const sizeBytes = parsedAttrBytes ?? parseSizeToBytes(sizeText);
    const dlHref = $dlLink.attr("href");

    const $seedTd = $tds.eq(6);
    const seedAttr = $seedTd.attr("data-ts_text");
    const seeders =
      seedAttr && /^-?\d+$/.test(seedAttr.trim())
        ? Math.max(0, Number(seedAttr.trim()))
        : (parseFormattedInt($tr.find("b.seedmed, .seedmed").first().text()) ?? 0);

    const leechers = parseFormattedInt($tr.find("td.leechmed, .leechmed").first().text()) ?? 0;
    const downloads = parseFormattedInt($tr.find("td.number-format").first().text());

    const $regTd = $tds.last();
    const regTsAttr = $regTd.attr("data-ts_text");
    const registeredTs = regTsAttr && /^\d{9,11}$/.test(regTsAttr.trim()) ? Number(regTsAttr.trim()) : undefined;
    const regText = cleanInlineText($regTd.find("p").first().text() || $regTd.text());
    const registeredAt =
      registeredTs !== undefined ? formatDateIso(registeredTs, { defaultTz: "utc" }) : formatDateIso(regText);

    const item: TrackerSearchItem = {
      topic_id: topicId,
      title,
      url: buildTopicUrl(topicId, { siteOrigin }),
      seeders,
      leechers,
    };
    if (forumId) item.forum_id = forumId;
    if (forumName) item.forum_name = forumName;
    if (statusInfo) {
      item.status = statusInfo.status;
      if (statusInfo.symbol) item.status_symbol = statusInfo.symbol;
      if (statusInfo.code !== undefined) item.status_code = statusInfo.code;
    }
    if (author) item.author = author;
    if (authorId) item.author_id = authorId;
    if (sizeBytes !== undefined) {
      item.size_bytes = sizeBytes;
      item.size_human = formatBytes(sizeBytes);
    } else if (sizeText) {
      item.size_human = sizeText;
    }
    if (downloads !== undefined) item.downloads = downloads;
    if (registeredAt) item.registered_at = registeredAt;
    if (registeredTs !== undefined) item.registered_ts = registeredTs;
    item.dl_url = dlHref ? absolutizeUrl(dlHref, siteOrigin) : buildDlUrl(topicId, siteOrigin);

    items.push(item);
  });

  const pg = extractPagination($, 50, fallbackPage);
  const emptyTblMsg =
    items.length === 0 ? cleanInlineText($("#tor-tbl tbody tr td[colspan]").first().text()) || undefined : undefined;
  const effectiveMsg = forumMessage || emptyTblMsg;

  return {
    items,
    page: pg.page,
    total_pages: pg.total_pages,
    ...(pg.total_items !== undefined ? { total_results: pg.total_items } : {}),
    ...(cappedAt500 ? { capped_at_500: true } : {}),
    ...(searchId ? { search_id: searchId } : {}),
    has_next: pg.has_next,
    ...(effectiveMsg ? { forum_message: effectiveMsg } : {}),
  };
}
