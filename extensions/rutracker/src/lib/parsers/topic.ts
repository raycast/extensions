import crypto from "node:crypto";
import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";
import type {
  FileTreeNode,
  FilelistResult,
  FlatFileEntry,
  ForumPost,
  PollOption,
  PostRenderOptions,
  TopicPageResult,
  TopicPoll,
  TorrentMeta,
} from "../types";
import {
  DEFAULT_SITE_ORIGIN,
  absolutizeUrl,
  buildDlUrl,
  buildMagnetUrl,
  buildTopicUrl,
  formatBytes,
  formatDateIso,
  isInfoHash,
  parseRuTrackerDateMs,
  parseSizeToBytes,
} from "../urls";
import { resolveTorrentStatus } from "./api";
import {
  cleanInlineText,
  convertPostHtmlToMarkdown,
  decodeHtmlEntities,
  extractAuthMeta,
  extractBreadcrumbs,
  extractForumMessage,
  extractPagination,
  parseFormattedInt,
} from "./common";

export function parseTopicPoll(html: string): TopicPoll | undefined {
  const m = html.match(/bb_poll\.data\s*=\s*(\[[\s\S]*?\])\s*;/);
  if (!m) return undefined;

  let rawData: unknown;
  try {
    rawData = JSON.parse(m[1]);
  } catch {
    return undefined;
  }

  if (!Array.isArray(rawData) || rawData.length < 2) return undefined;
  const headerTuple = rawData[0];
  if (!Array.isArray(headerTuple) || typeof headerTuple[0] !== "string") return undefined;

  const title = cleanInlineText(headerTuple[0]);
  const rawOptions: Array<{ index: number; text: string; votes: number }> = [];
  let totalVotes = 0;

  for (let i = 1; i < rawData.length; i++) {
    const entry = rawData[i];
    if (!Array.isArray(entry) || typeof entry[0] !== "string") continue;
    const text = cleanInlineText(entry[0]);
    const votes = Math.max(0, Number.parseInt(String(entry[1] ?? "0"), 10) || 0);
    totalVotes += votes;
    rawOptions.push({ index: i, text, votes });
  }

  if (rawOptions.length === 0) return undefined;

  const options: PollOption[] = rawOptions.map((o) => ({
    index: o.index,
    text: o.text,
    votes: o.votes,
    percent: totalVotes > 0 ? Math.round((o.votes / totalVotes) * 10000) / 100 : 0,
  }));

  const hasPollForm = /id=["']poll-form["']/i.test(html);
  const voteBtnHidden = /\$\(\s*['"]#vote-btn-a['"]\s*\)\.hide\s*\(/i.test(html);
  const canVote = hasPollForm && !voteBtnHidden;

  return {
    title,
    total_votes: totalVotes,
    ...(canVote ? { can_vote: true } : {}),
    options,
  };
}

function parseTorrentAttachBlock(
  $: CheerioAPI,
  topicId: number,
  title: string,
  siteOrigin: string,
  forumId?: number,
  forumName?: string,
  opAuthor?: string,
  opAuthorId?: number,
): TorrentMeta | undefined {
  const $att = $("table.attach.bordered.med").first();
  if (!$att.length) return undefined;

  const $magnet = $att.find("a.magnet-link").first();
  const magnetHref = ($magnet.attr("href") || "").trim() || undefined;
  const hashFromTitle = ($magnet.attr("title") || "").trim().toUpperCase();
  const hashFromMagnet = magnetHref?.match(/xt=urn:btih:([a-f0-9]{40})/i)?.[1]?.toUpperCase();
  const hashFromId = cleanInlineText($("#tor-hash").text()).toUpperCase();
  const infoHash = [hashFromTitle, hashFromMagnet, hashFromId].find((h) => h && isInfoHash(h));

  const $sizeEl = $att.find("#tor-size-humn").first();
  const sizeTitleAttr = ($sizeEl.attr("title") || "").trim();
  const sizeHumanRaw = cleanInlineText($sizeEl.text()) || undefined;
  const sizeBytes = /^\d+$/.test(sizeTitleAttr) ? Number(sizeTitleAttr) : parseSizeToBytes(sizeHumanRaw);

  const $statusWrap = $att.find("#tor-status-resp").first();
  const $statusIcon = $statusWrap.find(".tor-icon").first();
  const statusSymbol = cleanInlineText($statusIcon.text()) || undefined;
  const statusCls = $statusIcon.attr("class") || undefined;
  const statusLabel = cleanInlineText(
    $statusWrap.find("b").first().text() || $statusWrap.clone().find(".tor-icon").remove().end().text(),
  );
  const statusInfo =
    statusSymbol || statusLabel
      ? resolveTorrentStatus({ symbol: statusSymbol, className: statusCls, labelRu: statusLabel })
      : undefined;

  let registeredAt: string | undefined;
  let registeredTs: number | undefined;
  let downloads: number | undefined;
  let torrentType: string | undefined;

  $att.find("tr.row1").each((_, tr) => {
    const $tds = $(tr).children("td");
    const label = cleanInlineText($tds.eq(0).text()).toLowerCase();
    const $valTd = $tds.eq(1);
    if (label.startsWith("зарегистрирован")) {
      const lis = $valTd
        .find("li")
        .map((__, li) => cleanInlineText($(li).text()))
        .get();
      const firstText = lis[0] || cleanInlineText($valTd.text());
      const ms = parseRuTrackerDateMs(firstText);
      if (ms !== null) {
        registeredTs = Math.floor(ms / 1000);
        registeredAt = formatDateIso(firstText);
      }
      const dlText = lis.find((s) => /скачан/i.test(s)) || cleanInlineText($valTd.text());
      const dlMatch = dlText.match(/скачан[^0-9]*([\d,\s]+)/i);
      if (dlMatch) downloads = parseFormattedInt(dlMatch[1]);
    } else if (label.startsWith("тип")) {
      torrentType = cleanInlineText($valTd.text()) || undefined;
    }
  });

  const $dlLink = $att.find("a.dl-link, a.dl-stub[href*='dl.php']").first();
  const dlHref = $dlLink.attr("href");
  const torrentFileSize = cleanInlineText($dlLink.siblings("p.small").first().text()) || undefined;

  const seeders = parseFormattedInt($("span.seed b, .seed b").first().text());
  const leechers = parseFormattedInt($("span.leech b, .leech b").first().text());

  const meta: TorrentMeta = {
    topic_id: topicId,
    title,
    url: buildTopicUrl(topicId, { siteOrigin }),
    dl_url: dlHref ? absolutizeUrl(dlHref, siteOrigin) : buildDlUrl(topicId, siteOrigin),
    source: "html",
  };
  if (forumId) meta.forum_id = forumId;
  if (forumName) meta.forum_name = forumName;
  if (infoHash) {
    meta.info_hash = infoHash;
    meta.magnet = magnetHref || buildMagnetUrl(infoHash, title);
  } else if (magnetHref) {
    meta.magnet = magnetHref;
  }
  if (sizeBytes !== undefined) {
    meta.size_bytes = sizeBytes;
    meta.size_human = formatBytes(sizeBytes);
  } else if (sizeHumanRaw) {
    meta.size_human = sizeHumanRaw;
  }
  if (seeders !== undefined) meta.seeders = seeders;
  if (leechers !== undefined) meta.leechers = leechers;
  if (downloads !== undefined) meta.downloads = downloads;
  if (registeredAt) meta.registered_at = registeredAt;
  if (registeredTs !== undefined) meta.registered_ts = registeredTs;
  if (statusInfo) {
    if (statusInfo.code !== undefined) meta.tor_status_code = statusInfo.code;
    if (statusInfo.symbol) meta.tor_status_symbol = statusInfo.symbol;
    meta.tor_status = statusInfo.status;
  }
  if (torrentType) meta.torrent_type = torrentType;
  if (torrentFileSize) meta.torrent_file_size = torrentFileSize;
  if (opAuthor) meta.author = opAuthor;
  if (opAuthorId) meta.author_id = opAuthorId;

  return meta;
}

export function parseTopicPage(
  html: string,
  fallbackTopicId?: number,
  opts?: PostRenderOptions,
  fallbackPage = 1,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): TopicPageResult {
  const $ = cheerio.load(html);
  const auth = extractAuthMeta(html);
  const breadcrumbs = extractBreadcrumbs($, siteOrigin);
  const forumMessage = extractForumMessage($);

  const $titleLink = $("a#topic-title").first();
  const titleHref = $titleLink.attr("href") || "";
  const tidMatch = titleHref.match(/[?&]t=(\d+)/i) || html.match(/topic_id\s*[:=]\s*['"]?(\d+)['"]?/i);
  const topicId = tidMatch ? Number(tidMatch[1]) : (fallbackTopicId ?? 0);

  const rawTitle =
    cleanInlineText($titleLink.text()) ||
    cleanInlineText($("title").text())
      .replace(/\s*::\s*RuTracker\.org\s*$/i, "")
      .trim();

  const lastForumCrumb = [...breadcrumbs].reverse().find((b) => b.forum_id !== undefined);
  const forumIdFromScript = html.match(/FORUM_ID\s*:\s*(\d+)/)?.[1];
  const forumId =
    lastForumCrumb?.forum_id ??
    (forumIdFromScript && Number(forumIdFromScript) > 0 ? Number(forumIdFromScript) : undefined);
  const forumName = lastForumCrumb?.title;

  const tHashMatch = html.match(/t_hash\s*:\s*['"]([a-f0-9]{16,64})['"]/i);
  const tHash = tHashMatch?.[1];

  const hasReplyLink = $('a[href*="posting.php?mode=reply"]').length > 0;
  const isLocked =
    $('img[src*="reply_locked"], img[alt*="Тема закрыта"]').length > 0 ||
    (forumMessage ? /тема закрыта/i.test(forumMessage) : false) ||
    (auth.logged_in && $("tbody[id^='post_']").length > 0 && !hasReplyLink);

  const pg = extractPagination($, 30, fallbackPage);
  const posts: ForumPost[] = [];

  $("tbody[id^='post_']").each((idx, tb) => {
    const $tb = $(tb);
    const idMatch = ($tb.attr("id") || "").match(/^post_(\d+)$/);
    if (!idMatch) return;
    const postId = Number(idMatch[1]);

    const author = cleanInlineText($tb.find("p.nick a, p.nick, .nick").first().text()) || "Unknown";
    const profileHref =
      $tb.find(".poster_btn a[href*='profile.php?mode=viewprofile']").first().attr("href") ||
      $tb.find("a[href*='profile.php?mode=viewprofile']").first().attr("href") ||
      "";
    const uidMatch = profileHref.match(/[?&]u=(\d+)/i);
    const authorId = uidMatch ? Number(uidMatch[1]) : undefined;
    const authorRole = cleanInlineText($tb.find("td.poster_info p.rank_txt").first().text()) || undefined;

    const $pLink = $tb.find("a.p-link.small, a.p-link").first();
    const dateRaw = cleanInlineText($pLink.text());
    const date = formatDateIso(dateRaw) ?? (dateRaw || undefined);

    const postNumber = (pg.page - 1) * 30 + idx + 1;
    const isOp = pg.page === 1 && idx === 0;

    const $rawBody = $tb.find(".post_body").first();
    const $bodyForMd = $rawBody.clone();
    $bodyForMd.find("table.attach, #tor-reged, #thx-block, .tor-filelist-wrap").remove();

    const md = convertPostHtmlToMarkdown($, $bodyForMd, opts, siteOrigin);

    posts.push({
      post_id: postId,
      post_number: postNumber,
      ...(topicId > 0 ? { topic_id: topicId } : {}),
      ...(date ? { date } : {}),
      author,
      ...(authorId ? { author_id: authorId } : {}),
      ...(authorRole ? { author_role: authorRole } : {}),
      ...(isOp ? { is_op: true } : {}),
      text: md.text,
      ...(md.text_truncated ? { text_truncated: true, text_length: md.text_length } : {}),
      ...(md.spoilers.length > 0 ? { spoilers: md.spoilers } : {}),
      ...(md.total_spoilers > 0 ? { total_spoilers: md.total_spoilers } : {}),
      ...(md.images.length > 0 ? { images: md.images } : {}),
      ...(md.total_images > 0 ? { total_images: md.total_images } : {}),
      url: buildTopicUrl(topicId, { postId, siteOrigin }),
    });
  });

  const opPost = posts.find((p) => p.is_op);
  const torrent =
    topicId > 0
      ? parseTorrentAttachBlock($, topicId, rawTitle, siteOrigin, forumId, forumName, opPost?.author, opPost?.author_id)
      : undefined;

  const poll = parseTopicPoll(html);

  return {
    topic_id: topicId,
    ...(forumId ? { forum_id: forumId } : {}),
    title: rawTitle || `Topic ${topicId}`,
    url: buildTopicUrl(topicId, { start: pg.page > 1 ? (pg.page - 1) * 30 : undefined, siteOrigin }),
    breadcrumbs,
    ...(torrent ? { torrent } : {}),
    ...(poll ? { poll } : {}),
    ...(tHash ? { t_hash: tHash } : {}),
    ...(isLocked ? { is_locked: true } : {}),
    page: pg.page,
    total_pages: pg.total_pages,
    has_next: pg.has_next,
    posts,
    ...(auth.form_token ? { form_token: auth.form_token } : {}),
    ...(forumMessage ? { forum_message: forumMessage } : {}),
    data_source: "live",
  };
}

export function parseFilelistHtml(
  html: string,
  topicId: number,
  opts?: { filter?: string; limit?: number },
): FilelistResult {
  const $ = cheerio.load(html);
  const filterStr = opts?.filter?.trim().toLowerCase() || "";
  const limit = opts?.limit && opts.limit > 0 ? opts.limit : 0;

  let totalFiles = 0;
  let totalDirs = 0;
  let totalSizeBytes = 0;
  const flatAll: FlatFileEntry[] = [];

  const walkUl = ($ul: Cheerio<AnyNode>, parentPath: string): FileTreeNode[] => {
    const nodes: FileTreeNode[] = [];
    $ul.children("li").each((_, li) => {
      const $li = $(li);
      const isDir = $li.hasClass("dir") || $li.children("ul").length > 0;
      const $div = $li.children("div").first();
      const rawName = decodeHtmlEntities($div.children("b").first().text()).trim();
      if (!rawName) return;

      const cleanName = rawName.replace(/^\.\//, "");
      const nodePath = parentPath ? `${parentPath}/${cleanName}` : cleanName;

      if (isDir) {
        totalDirs++;
        const $subUl = $li.children("ul").first();
        const children = $subUl.length ? walkUl($subUl, nodePath) : [];
        let dirBytes = 0;
        let dirFiles = 0;
        for (const ch of children) {
          dirBytes += ch.size_bytes ?? 0;
          dirFiles += ch.type === "file" ? 1 : (ch.files_count ?? 0);
        }
        nodes.push({
          name: cleanName,
          path: nodePath,
          type: "dir",
          size_bytes: dirBytes,
          size_human: formatBytes(dirBytes),
          files_count: dirFiles,
          children,
        });
      } else {
        const rawBytes = cleanInlineText($div.children("i").first().text());
        const sizeBytes = /^\d+$/.test(rawBytes) ? Number(rawBytes) : 0;
        const sizeHuman = formatBytes(sizeBytes);
        totalFiles++;
        totalSizeBytes += sizeBytes;
        flatAll.push({
          path: nodePath,
          name: cleanName,
          dir: parentPath || "/",
          size_bytes: sizeBytes,
          size_human: sizeHuman,
        });
        nodes.push({
          name: cleanName,
          path: nodePath,
          type: "file",
          size_bytes: sizeBytes,
          size_human: sizeHuman,
        });
      }
    });
    return nodes;
  };

  const $rootUl = $("ul.ftree").first();
  const fullTree = $rootUl.length ? walkUl($rootUl, "") : [];

  const filtered = filterStr ? flatAll.filter((f) => f.path.toLowerCase().includes(filterStr)) : flatAll;
  const sliced = limit > 0 ? filtered.slice(0, limit) : filtered;

  return {
    topic_id: topicId,
    total_files: totalFiles,
    total_dirs: totalDirs,
    total_size_bytes: totalSizeBytes,
    total_size_human: formatBytes(totalSizeBytes),
    ...(filterStr ? { filtered_files: filtered.length } : {}),
    tree: fullTree,
    files: sliced,
  };
}

// ---------------------------------------------------------------------------
// Bencode `.torrent` validator & SHA-1 infohash extractor (zero external deps)
// ---------------------------------------------------------------------------

function skipBencodeValue(buf: Buffer, pos: number): number {
  if (pos >= buf.length) return -1;
  const ch = buf[pos];

  if (ch === 0x69) {
    const end = buf.indexOf(0x65, pos + 1);
    if (end <= pos + 1) return -1;
    return end + 1;
  }

  if (ch === 0x6c) {
    let cur = pos + 1;
    while (cur < buf.length && buf[cur] !== 0x65) {
      cur = skipBencodeValue(buf, cur);
      if (cur < 0) return -1;
    }
    return cur < buf.length && buf[cur] === 0x65 ? cur + 1 : -1;
  }

  if (ch === 0x64) {
    let cur = pos + 1;
    while (cur < buf.length && buf[cur] !== 0x65) {
      cur = skipBencodeValue(buf, cur);
      if (cur < 0) return -1;
      cur = skipBencodeValue(buf, cur);
      if (cur < 0) return -1;
    }
    return cur < buf.length && buf[cur] === 0x65 ? cur + 1 : -1;
  }

  if (ch >= 0x30 && ch <= 0x39) {
    const colon = buf.indexOf(0x3a, pos);
    if (colon <= pos) return -1;
    const lenStr = buf.subarray(pos, colon).toString("ascii");
    if (!/^\d+$/.test(lenStr)) return -1;
    const byteLen = Number(lenStr);
    if (!Number.isSafeInteger(byteLen) || byteLen < 0) return -1;
    const end = colon + 1 + byteLen;
    return end <= buf.length ? end : -1;
  }

  return -1;
}

export function validateBencodeTorrent(buf: Buffer): {
  valid: boolean;
  infoHash?: string;
  reason?: string;
} {
  if (!buf || buf.byteLength < 16) {
    return { valid: false, reason: "Payload is too small to be a valid .torrent file." };
  }
  if (buf[0] !== 0x64) {
    return { valid: false, reason: "Payload does not start with bencode dictionary marker 'd'." };
  }

  let cur = 1;
  let infoStart = -1;
  let infoEnd = -1;

  while (cur < buf.length && buf[cur] !== 0x65) {
    const colon = buf.indexOf(0x3a, cur);
    if (colon <= cur) {
      return { valid: false, reason: "Malformed bencode dictionary key." };
    }
    const lenStr = buf.subarray(cur, colon).toString("ascii");
    if (!/^\d+$/.test(lenStr)) {
      return { valid: false, reason: "Non-numeric bencode key length." };
    }
    const keyLen = Number(lenStr);
    const keyStart = colon + 1;
    const keyEnd = keyStart + keyLen;
    if (keyEnd > buf.length) {
      return { valid: false, reason: "Truncated bencode key." };
    }
    const key = buf.subarray(keyStart, keyEnd).toString("utf8");
    const valStart = keyEnd;
    const valEnd = skipBencodeValue(buf, valStart);
    if (valEnd < 0) {
      return { valid: false, reason: `Malformed or truncated bencode value for key "${key}".` };
    }
    if (key === "info" && buf[valStart] === 0x64) {
      infoStart = valStart;
      infoEnd = valEnd;
    }
    cur = valEnd;
  }

  if (cur >= buf.length || buf[cur] !== 0x65) {
    return { valid: false, reason: "Missing closing 'e' for top-level bencode dictionary." };
  }
  if (infoStart < 0 || infoEnd <= infoStart) {
    return { valid: false, reason: "Bencode dictionary does not contain a valid 'info' dictionary." };
  }

  const infoHash = crypto.createHash("sha1").update(buf.subarray(infoStart, infoEnd)).digest("hex").toUpperCase();

  return { valid: true, infoHash };
}
