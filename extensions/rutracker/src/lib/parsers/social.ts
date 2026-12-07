import * as cheerio from "cheerio";
import type {
  ActionFeedback,
  BookmarkItem,
  BookmarksPageResult,
  PmFolder,
  PmFolderResult,
  PmListItem,
  PmMessageResult,
} from "../types";
import { DEFAULT_SITE_ORIGIN, absolutizeUrl, buildTopicUrl, formatDateIso, getForumBase } from "../urls";
import {
  cleanInlineText,
  convertPostHtmlToMarkdown,
  extractForumMessage,
  extractPagination,
  parseFormattedInt,
} from "./common";

export function parseBookmarksPage(
  html: string,
  fallbackPage = 1,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): BookmarksPageResult {
  const $ = cheerio.load(html);
  const forumMessage = extractForumMessage($);
  const items: BookmarkItem[] = [];
  const seen = new Set<number>();

  $("table.forumline:not(.message) tr, table.forum tr, #bookmarks-list tr").each((_, tr) => {
    const $tr = $(tr);
    const $tLink = $tr.find("a[href*='viewtopic.php?t=']").first();
    if (!$tLink.length) return;

    const tHref = $tLink.attr("href") || "";
    const tm = tHref.match(/[?&]t=(\d+)/i);
    if (!tm) return;
    const topicId = Number(tm[1]);
    if (!topicId || seen.has(topicId)) return;
    seen.add(topicId);

    const title = cleanInlineText($tLink.text());
    if (!title) return;

    const $fLink = $tr.find("a[href*='viewforum.php?f=']").first();
    const forumName = cleanInlineText($fLink.text()) || undefined;
    const fm = ($fLink.attr("href") || "").match(/[?&]f=(\d+)/i);
    const forumId = fm ? Number(fm[1]) : undefined;

    const $authorLink = $tr.find("a.topicAuthor, .u-name a, a[href*='profile.php?mode=viewprofile']").first();
    const author = cleanInlineText($authorLink.text()) || undefined;
    const am = ($authorLink.attr("href") || "").match(/[?&]u=(\d+)/i);
    const authorId = am ? Number(am[1]) : undefined;

    const hasUnread = $tr.find("a.t-is-unread, img[src*='_new']").length > 0;

    const $tds = $tr.children("td");
    let replies: number | undefined;
    let lastPostAt: string | undefined;
    let lastPostAuthor: string | undefined;
    if ($tds.length >= 4) {
      const $lastTd = $tds.last();
      const dateRaw = cleanInlineText($lastTd.find("p").first().text());
      lastPostAt = formatDateIso(dateRaw);
      lastPostAuthor = cleanInlineText($lastTd.find("a[href*='profile.php']").first().text()) || undefined;
      replies = parseFormattedInt($tds.eq($tds.length - 2).text());
    }

    const item: BookmarkItem = {
      topic_id: topicId,
      title,
      url: buildTopicUrl(topicId, { siteOrigin }),
    };
    if (forumId) item.forum_id = forumId;
    if (forumName) item.forum_name = forumName;
    if (author) item.author = author;
    if (authorId) item.author_id = authorId;
    if (replies !== undefined) item.replies = replies;
    if (lastPostAt) item.last_post_at = lastPostAt;
    if (lastPostAuthor) item.last_post_author = lastPostAuthor;
    if (hasUnread) item.has_unread = true;
    items.push(item);
  });

  const pg = extractPagination($, 50, fallbackPage);
  return {
    items,
    page: pg.page,
    total_pages: pg.total_pages,
    has_next: pg.has_next,
    ...(forumMessage ? { forum_message: forumMessage } : {}),
  };
}

export function parsePmFolder(
  html: string,
  folder: PmFolder,
  fallbackPage = 1,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): PmFolderResult {
  const $ = cheerio.load(html);
  const forumMessage = extractForumMessage($);
  const items: PmListItem[] = [];
  const seen = new Set<number>();

  $("table.forumline tr, #pm-list tr").each((_, tr) => {
    const $tr = $(tr);
    const $readLink = $tr.find("a[href*='mode=read']").first();
    if (!$readLink.length) return;

    const href = $readLink.attr("href") || "";
    const pmMatch = href.match(/[?&]p=(\d+)/i);
    if (!pmMatch) return;
    const pmId = Number(pmMatch[1]);
    if (!pmId || seen.has(pmId)) return;
    seen.add(pmId);

    const subject = cleanInlineText($readLink.text()) || `(PM #${pmId})`;
    const $userLink = $tr.find("a[href*='profile.php?mode=viewprofile']").first();
    const user = cleanInlineText($userLink.text()) || undefined;
    const um = ($userLink.attr("href") || "").match(/[?&]u=(\d+)/i);
    const userId = um ? Number(um[1]) : undefined;

    const $tds = $tr.children("td");
    let date: string | undefined;
    for (let i = $tds.length - 1; i >= 0; i--) {
      const txt = cleanInlineText($tds.eq(i).text());
      const iso = formatDateIso(txt);
      if (iso) {
        date = iso;
        break;
      }
    }

    const iconSrc = ($tr.find("img").first().attr("src") || "").toLowerCase();
    const isUnread = iconSrc.includes("_new") || $readLink.hasClass("bold");

    const item: PmListItem = {
      pm_id: pmId,
      subject,
      url: absolutizeUrl(href, siteOrigin),
    };
    if (user) item.user = user;
    if (userId) item.user_id = userId;
    if (date) item.date = date;
    if (isUnread) item.is_unread = true;
    items.push(item);
  });

  const pg = extractPagination($, 50, fallbackPage);
  return {
    folder,
    items,
    page: pg.page,
    total_pages: pg.total_pages,
    has_next: pg.has_next,
    ...(forumMessage ? { forum_message: forumMessage } : {}),
  };
}

export function parsePmMessage(
  html: string,
  pmId: number,
  folder?: PmFolder,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): PmMessageResult {
  const $ = cheerio.load(html);

  let subject = "";
  let from: string | undefined;
  let fromId: number | undefined;
  let to: string | undefined;
  let toId: number | undefined;
  let date: string | undefined;

  $("table.forumline tr, table.pm_box tr").each((_, tr) => {
    const $tds = $(tr).children("td, th");
    if ($tds.length < 2) return;
    const label = cleanInlineText($tds.eq(0).text()).replace(/:$/, "").toLowerCase();
    const $val = $tds.eq(1);
    const valText = cleanInlineText($val.text());
    if (!valText) return;

    if (label === "от" || label === "от кого") {
      from = valText;
      const m = ($val.find("a[href*='u=']").first().attr("href") || "").match(/[?&]u=(\d+)/i);
      if (m) fromId = Number(m[1]);
    } else if (label === "кому") {
      to = valText;
      const m = ($val.find("a[href*='u=']").first().attr("href") || "").match(/[?&]u=(\d+)/i);
      if (m) toId = Number(m[1]);
    } else if (label === "тема" || label === "заголовок") {
      subject = valText;
    } else if (label === "отправлено" || label === "дата") {
      date = formatDateIso(valText) ?? valText;
    }
  });

  const $body = $(".post_body, #pm-post-body").first();
  const md = $body.length
    ? convertPostHtmlToMarkdown($, $body, { max_post_length: 0, include_quotes: true, spoilers: "expand" }, siteOrigin)
    : { text: "", images: [] };

  const folderParam = folder ? `folder=${folder}&` : "";
  return {
    pm_id: pmId,
    ...(folder ? { folder } : {}),
    subject: subject || `(PM #${pmId})`,
    ...(from ? { from } : {}),
    ...(fromId ? { from_id: fromId } : {}),
    ...(to ? { to } : {}),
    ...(toId ? { to_id: toId } : {}),
    ...(date ? { date } : {}),
    text: md.text,
    url: `${getForumBase(siteOrigin)}/privmsg.php?${folderParam}mode=read&p=${pmId}`,
    ...(md.images.length > 0 ? { images: md.images } : {}),
  };
}

export function parseActionResult(html: string, finalUrl?: string, siteOrigin = DEFAULT_SITE_ORIGIN): ActionFeedback {
  const $ = cheerio.load(html);
  const msg = extractForumMessage($);
  const errBox = cleanInlineText($(".error_msg, .warnColor1, #error-msg").first().text()) || undefined;

  const urlStr = finalUrl || "";
  const pmUrl = urlStr.match(/[?&]p=(\d+)/i) || urlStr.match(/#(\d+)$/);
  const tmUrl = urlStr.match(/[?&]t=(\d+)/i);

  const $msgLinks = $("table.forumline.message a[href*='viewtopic.php']");
  let postId = pmUrl ? Number(pmUrl[1]) : undefined;
  let topicId = tmUrl ? Number(tmUrl[1]) : undefined;
  let linkUrl: string | undefined = finalUrl;

  $msgLinks.each((_, a) => {
    const href = $(a).attr("href") || "";
    const p = href.match(/[?&]p=(\d+)/i);
    const t = href.match(/[?&]t=(\d+)/i);
    if (p && !postId) {
      postId = Number(p[1]);
      linkUrl = absolutizeUrl(href, siteOrigin);
    }
    if (t && !topicId) {
      topicId = Number(t[1]);
      if (!linkUrl) linkUrl = absolutizeUrl(href, siteOrigin);
    }
  });

  const combinedText = [errBox, msg].filter(Boolean).join(" ").trim();
  const looksLikeError =
    Boolean(errBox) ||
    /(?:ошибка|закрыта|недостаточно|запрещ|нельзя|не\s+найден|подождите|слишком\s+быстро|пустое\s+сообщение|не\s+указан|требуется\s+авториз)/i.test(
      combinedText,
    );

  const looksLikeSuccess =
    !looksLikeError &&
    (Boolean(postId) ||
      /(?:успешно|отправлено|добавлен|удален|обновлен|сохранен|принят|голос\s+учтен)/i.test(combinedText) ||
      /viewtopic\.php/i.test(urlStr) ||
      /bookmarks\.php/i.test(urlStr));

  if (looksLikeError) {
    return {
      ok: false,
      error: combinedText || "Action failed.",
      ...(topicId ? { topic_id: topicId } : {}),
      ...(postId ? { post_id: postId } : {}),
      ...(linkUrl ? { url: linkUrl } : {}),
    };
  }

  return {
    ok: looksLikeSuccess || !combinedText,
    ...(combinedText ? { message: combinedText } : {}),
    ...(topicId ? { topic_id: topicId } : {}),
    ...(postId ? { post_id: postId } : {}),
    ...(linkUrl ? { url: linkUrl } : {}),
  };
}
