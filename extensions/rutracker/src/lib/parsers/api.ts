import type {
  ApiCatForumTreeRaw,
  ApiPvcForumRaw,
  ApiTorTopicDataRaw,
  ForumCategorySummary,
  ForumTreeItem,
  ForumTreeParsed,
  TorrentMeta,
  TorrentStatusInfo,
} from "../types";
import {
  DEFAULT_SITE_ORIGIN,
  buildDlUrl,
  buildMagnetUrl,
  buildTopicUrl,
  buildViewForumUrl,
  formatBytes,
  formatDateIso,
  isInfoHash,
} from "../urls";
import { cleanInlineText } from "./common";

/**
 * Canonical RuTracker torrent verification status mapping with US English labels
 * alongside canonical RuTracker symbols and Russian status names.
 */
export const TORRENT_STATUS_TABLE: Record<number, TorrentStatusInfo> = {
  0: {
    code: 0,
    symbol: "*",
    status: "not_approved",
    label_en: "Unchecked",
    label_ru: "не проверено",
    downloadable: true,
  },
  1: { code: 1, symbol: "×", status: "closed", label_en: "Closed", label_ru: "закрыто", downloadable: false },
  2: { code: 2, symbol: "√", status: "approved", label_en: "Verified", label_ru: "проверено", downloadable: true },
  3: {
    code: 3,
    symbol: "?",
    status: "need_edit",
    label_en: "Needs Edit",
    label_ru: "недооформлено",
    downloadable: true,
  },
  4: { code: 4, symbol: "!", status: "no_desc", label_en: "Incomplete", label_ru: "не оформлено", downloadable: false },
  5: { code: 5, symbol: "D", status: "dup", label_en: "Duplicate", label_ru: "повтор", downloadable: false },
  6: {
    code: 6,
    symbol: "©",
    status: "copyright",
    label_en: "Copyright Closed",
    label_ru: "закрыто правообладателем",
    downloadable: false,
  },
  7: { code: 7, symbol: "∑", status: "consumed", label_en: "Superseded", label_ru: "поглощено", downloadable: false },
  8: { code: 8, symbol: "#", status: "doubtful", label_en: "Doubtful", label_ru: "сомнительно", downloadable: true },
  9: { code: 9, symbol: "%", status: "checking", label_en: "Checking", label_ru: "проверяется", downloadable: true },
  10: { code: 10, symbol: "T", status: "temporary", label_en: "Temporary", label_ru: "временная", downloadable: true },
  11: {
    code: 11,
    symbol: "∏",
    status: "premod",
    label_en: "Pre-Moderation",
    label_ru: "премодерация",
    downloadable: false,
  },
};

const SYMBOL_TO_CODE: Record<string, number> = {
  "*": 0,
  "×": 1,
  x: 1,
  "√": 2,
  "✓": 2,
  "?": 3,
  "!": 4,
  D: 5,
  "©": 6,
  "∑": 7,
  "#": 8,
  "%": 9,
  T: 10,
  "∏": 11,
};

const LABEL_RU_TO_CODE: Record<string, number> = {
  "не проверено": 0,
  закрыто: 1,
  проверено: 2,
  недооформлено: 3,
  "не оформлено": 4,
  повтор: 5,
  "закрыто правообладателем": 6,
  поглощено: 7,
  сомнительно: 8,
  проверяется: 9,
  временная: 10,
  премодерация: 11,
};

const CLASS_TO_CODE: Record<string, number> = {
  "tor-not-approved": 0,
  "tor-closed": 1,
  "tor-approved": 2,
  "tor-need-edit": 3,
  "tor-no-desc": 4,
  "tor-dup": 5,
  "tor-consumed": 7,
  "tor-doubtful": 8,
  "tor-checking": 9,
};

export function resolveTorrentStatus(input: {
  code?: number;
  symbol?: string;
  className?: string;
  labelRu?: string;
  status?: string;
}): TorrentStatusInfo {
  if (input.code !== undefined && TORRENT_STATUS_TABLE[input.code]) {
    return TORRENT_STATUS_TABLE[input.code];
  }

  if (input.status) {
    const byStatus = Object.values(TORRENT_STATUS_TABLE).find((entry) => entry.status === input.status);
    if (byStatus) return byStatus;
  }

  const sym = input.symbol?.trim();
  if (sym && SYMBOL_TO_CODE[sym] !== undefined) {
    return TORRENT_STATUS_TABLE[SYMBOL_TO_CODE[sym]];
  }

  const label = cleanInlineText(input.labelRu).toLowerCase();
  if (label && LABEL_RU_TO_CODE[label] !== undefined) {
    return TORRENT_STATUS_TABLE[LABEL_RU_TO_CODE[label]];
  }

  if (input.className) {
    const classes = input.className.toLowerCase().split(/\s+/);
    for (const c of classes) {
      if (CLASS_TO_CODE[c] !== undefined) {
        return TORRENT_STATUS_TABLE[CLASS_TO_CODE[c]];
      }
    }
  }

  return {
    code: input.code,
    symbol: sym || undefined,
    status: input.status || label || "unknown",
    label_en: "Unknown",
    label_ru: cleanInlineText(input.labelRu) || sym || "неизвестно",
  };
}

export function checkApiError(raw: { error?: { code?: number; text?: string } } | null | undefined): {
  hasError: boolean;
  disabled: boolean;
  errorCode?: number;
  errorText?: string;
} {
  if (!raw || typeof raw !== "object" || !raw.error) {
    return { hasError: false, disabled: false };
  }
  const text = String(raw.error.text || "");
  const code = typeof raw.error.code === "number" ? raw.error.code : undefined;
  const disabled = /temporarily\s+disabled/i.test(text);
  return {
    hasError: true,
    disabled,
    errorCode: code,
    errorText: text || "API error",
  };
}

export function parseApiCatForumTree(raw: ApiCatForumTreeRaw, siteOrigin = DEFAULT_SITE_ORIGIN): ForumTreeParsed {
  const catsMap = raw.result?.c ?? {};
  const forumsMap = raw.result?.f ?? {};
  const tree = raw.result?.tree ?? {};

  const categories: ForumCategorySummary[] = [];
  const forums: ForumTreeItem[] = [];
  const seenForumIds = new Set<number>();

  const addCategoryOrder = Object.keys(tree).length > 0 ? Object.keys(tree) : Object.keys(catsMap);
  const seenCatIds = new Set<number>();

  for (const catKey of addCategoryOrder) {
    const catId = Number(catKey);
    if (!Number.isFinite(catId) || seenCatIds.has(catId)) continue;
    seenCatIds.add(catId);
    const catTitle = cleanInlineText(catsMap[catKey] || `Category ${catId}`);
    categories.push({ id: catId, title: catTitle });

    const forumTreeObj = tree[catKey];
    if (!forumTreeObj || typeof forumTreeObj !== "object") continue;

    for (const [parentKey, childIds] of Object.entries(forumTreeObj)) {
      const parentId = Number(parentKey);
      if (Number.isFinite(parentId) && !seenForumIds.has(parentId)) {
        seenForumIds.add(parentId);
        forums.push({
          id: parentId,
          name: cleanInlineText(forumsMap[parentKey] || `Forum ${parentId}`),
          category_id: catId,
          category_name: catTitle,
          depth: 0,
          url: buildViewForumUrl(parentId, { siteOrigin }),
        });
      }

      if (Array.isArray(childIds)) {
        for (const subRaw of childIds) {
          const subId = Number(subRaw);
          if (!Number.isFinite(subId) || seenForumIds.has(subId)) continue;
          seenForumIds.add(subId);
          forums.push({
            id: subId,
            name: cleanInlineText(forumsMap[String(subId)] || `Forum ${subId}`),
            category_id: catId,
            category_name: catTitle,
            depth: 1,
            parent_id: Number.isFinite(parentId) ? parentId : undefined,
            url: buildViewForumUrl(subId, { siteOrigin }),
          });
        }
      }
    }
  }

  for (const [catKey, title] of Object.entries(catsMap)) {
    const catId = Number(catKey);
    if (!Number.isFinite(catId) || seenCatIds.has(catId)) continue;
    seenCatIds.add(catId);
    categories.push({ id: catId, title: cleanInlineText(title) });
  }

  const updatedAt = raw.update_time
    ? formatDateIso(raw.update_time, { defaultTz: "utc" })
    : raw.update_time_humn
      ? cleanInlineText(raw.update_time_humn)
      : undefined;

  return {
    ...(updatedAt ? { updated_at: updatedAt } : {}),
    categories,
    forums,
  };
}

export function parseApiPvcForum(
  raw: ApiPvcForumRaw,
  forumId: number,
  topicIdFilter?: Set<number>,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): {
  updated_at?: string;
  total_size_bytes?: number;
  torrents: Map<number, TorrentMeta>;
} {
  const torrents = new Map<number, TorrentMeta>();
  const entries = raw.result ?? {};

  for (const [tidStr, tuple] of Object.entries(entries)) {
    const topicId = Number(tidStr);
    if (!Number.isInteger(topicId) || topicId <= 0) continue;
    if (topicIdFilter && !topicIdFilter.has(topicId)) continue;
    if (!Array.isArray(tuple) || tuple.length < 4) continue;

    const statusCode = typeof tuple[0] === "number" ? tuple[0] : Number(tuple[0]);
    const seeders = typeof tuple[1] === "number" ? tuple[1] : Number(tuple[1] ?? 0);
    const regTime = typeof tuple[2] === "number" ? tuple[2] : Number(tuple[2] ?? 0);
    const sizeBytes = typeof tuple[3] === "number" ? tuple[3] : Number(tuple[3] ?? 0);
    const keepingPriority = typeof tuple[4] === "number" ? tuple[4] : undefined;
    const keepers = Array.isArray(tuple[5]) ? tuple[5] : undefined;
    const seederLastSeen = typeof tuple[6] === "number" ? tuple[6] : Number(tuple[6] ?? 0);
    const rawHash = typeof tuple[7] === "string" ? tuple[7].trim().toUpperCase() : undefined;
    const posterId = typeof tuple[8] === "number" ? tuple[8] : Number(tuple[8] ?? 0);
    const leechers = tuple.length > 9 ? Number(tuple[9] ?? 0) : undefined;

    const statusInfo = resolveTorrentStatus({
      code: Number.isFinite(statusCode) ? statusCode : undefined,
    });

    const meta: TorrentMeta = {
      topic_id: topicId,
      url: buildTopicUrl(topicId, { siteOrigin }),
      forum_id: forumId,
      dl_url: buildDlUrl(topicId, siteOrigin),
      source: "pvc",
    };

    if (rawHash && isInfoHash(rawHash)) {
      meta.info_hash = rawHash;
      meta.magnet = buildMagnetUrl(rawHash);
    }
    if (Number.isFinite(sizeBytes) && sizeBytes >= 0) {
      meta.size_bytes = sizeBytes;
      meta.size_human = formatBytes(sizeBytes);
    }
    if (Number.isFinite(seeders) && seeders >= 0) meta.seeders = seeders;
    if (leechers !== undefined && Number.isFinite(leechers) && leechers >= 0) meta.leechers = leechers;
    if (Number.isFinite(regTime) && regTime > 0) {
      meta.registered_ts = regTime;
      meta.registered_at = formatDateIso(regTime, { defaultTz: "utc" });
    }
    if (Number.isFinite(seederLastSeen) && seederLastSeen > 0) {
      meta.seeder_last_seen = formatDateIso(seederLastSeen, { defaultTz: "utc" });
    }
    if (statusInfo.code !== undefined) meta.tor_status_code = statusInfo.code;
    if (statusInfo.symbol) meta.tor_status_symbol = statusInfo.symbol;
    meta.tor_status = statusInfo.status;
    if (Number.isFinite(posterId) && posterId > 0) meta.author_id = posterId;
    if (keepingPriority !== undefined) meta.keeping_priority = keepingPriority;
    if (keepers && keepers.length > 0) meta.keepers_count = keepers.length;

    torrents.set(topicId, meta);
  }

  const updatedAt = raw.update_time
    ? formatDateIso(raw.update_time, { defaultTz: "utc" })
    : raw.update_time_humn
      ? cleanInlineText(raw.update_time_humn)
      : undefined;

  return {
    ...(updatedAt ? { updated_at: updatedAt } : {}),
    ...(typeof raw.total_size_bytes === "number" ? { total_size_bytes: raw.total_size_bytes } : {}),
    torrents,
  };
}

export function parseApiTorTopicData(
  raw: ApiTorTopicDataRaw,
  siteOrigin = DEFAULT_SITE_ORIGIN,
): {
  disabled: boolean;
  error?: string;
  torrents: Map<number, TorrentMeta>;
} {
  const err = checkApiError(raw);
  if (err.hasError) {
    return {
      disabled: err.disabled,
      error: err.errorText,
      torrents: new Map(),
    };
  }

  const torrents = new Map<number, TorrentMeta>();
  const result = raw.result ?? {};

  for (const [tidStr, item] of Object.entries(result)) {
    const topicId = Number(tidStr);
    if (!Number.isInteger(topicId) || topicId <= 0 || !item) continue;

    const statusInfo = resolveTorrentStatus({
      code: typeof item.tor_status === "number" ? item.tor_status : undefined,
    });
    const title = cleanInlineText(item.topic_title) || undefined;
    const rawHash = typeof item.info_hash === "string" ? item.info_hash.trim().toUpperCase() : undefined;

    const meta: TorrentMeta = {
      topic_id: topicId,
      ...(title ? { title } : {}),
      url: buildTopicUrl(topicId, { siteOrigin }),
      dl_url: buildDlUrl(topicId, siteOrigin),
      source: "api",
    };

    if (typeof item.forum_id === "number" && item.forum_id > 0) meta.forum_id = item.forum_id;
    if (typeof item.poster_id === "number" && item.poster_id > 0) meta.author_id = item.poster_id;
    if (rawHash && isInfoHash(rawHash)) {
      meta.info_hash = rawHash;
      meta.magnet = buildMagnetUrl(rawHash, title);
    }
    if (typeof item.size === "number" && item.size >= 0) {
      meta.size_bytes = item.size;
      meta.size_human = formatBytes(item.size);
    }
    if (typeof item.seeders === "number" && item.seeders >= 0) meta.seeders = item.seeders;
    if (typeof item.reg_time === "number" && item.reg_time > 0) {
      meta.registered_ts = item.reg_time;
      meta.registered_at = formatDateIso(item.reg_time, { defaultTz: "utc" });
    }
    if (typeof item.seeder_last_seen === "number" && item.seeder_last_seen > 0) {
      meta.seeder_last_seen = formatDateIso(item.seeder_last_seen, { defaultTz: "utc" });
    }
    if (statusInfo.code !== undefined) meta.tor_status_code = statusInfo.code;
    if (statusInfo.symbol) meta.tor_status_symbol = statusInfo.symbol;
    meta.tor_status = statusInfo.status;

    torrents.set(topicId, meta);
  }

  return { disabled: false, torrents };
}
