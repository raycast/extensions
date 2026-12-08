import {
  decodeHtmlEntities,
  normalizeIsoDate,
  omitEmpty,
  round2,
  truncateText,
  withWarningsFirst,
} from "../lib/format";
import { buildFeedbackPhotoUrl, buildFeedbackVideoUrl, isAllowedImageUrl } from "../lib/urls";
import type { WbReviewSortMode } from "../types/wildberries";

export type WbRatingDistribution = Record<"1" | "2" | "3" | "4" | "5", number>;

export interface WbReviewSellerAnswer {
  text: string;
  created_at?: string;
}

export interface WbReviewItem {
  id: string;
  nm_id?: number;
  author?: string;
  rating?: number;
  created_at?: string;
  text?: string;
  pros?: string;
  cons?: string;
  color?: string;
  size?: string;
  matching_size?: string;
  pluses?: number;
  minuses?: number;
  photos_count?: number;
  photo_urls?: string[];
  has_video?: boolean;
  video_duration_sec?: number;
  video_preview_url?: string;
  bables?: string[];
  is_pinned?: boolean;
  seller_answer?: WbReviewSellerAnswer;
}

export interface WbReviewTag {
  name: string;
  count?: number;
  sentiment?: "positive" | "negative" | "neutral";
}

export interface WbReviewsAiSummary {
  summary?: string;
  pros?: string[];
  cons?: string[];
  based_on_count?: number;
}

export interface ParsedReviewsResult {
  warnings?: string[];
  imt_id?: number;
  requested_nm_id?: number;
  rating?: number;
  total_count: number;
  loaded_count: number;
  filtered_count: number;
  own_nm_loaded_count?: number;
  valuation_distribution?: WbRatingDistribution;
  histogram_is_pooled?: boolean;
  tags?: WbReviewTag[];
  ai_summary?: WbReviewsAiSummary;
  sort: WbReviewSortMode;
  count: number;
  has_next: boolean;
  reviews: WbReviewItem[];
}

export interface WbQuestionAnswer {
  text: string;
  created_at?: string;
  pluses?: number;
}

export interface WbQuestionItem {
  id: string;
  nm_id?: number;
  author?: string;
  text: string;
  created_at?: string;
  answer?: WbQuestionAnswer;
  tags?: string[];
}

export interface ParsedQuestionsResult {
  warnings?: string[];
  imt_id?: number;
  total_count: number;
  loaded_count: number;
  answered_count: number;
  count: number;
  has_next: boolean;
  questions: WbQuestionItem[];
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function asPositiveInt(val: unknown): number | null {
  if (typeof val === "number") return Number.isSafeInteger(val) && val > 0 ? val : null;
  if (typeof val === "string" && /^\d{1,15}$/.test(val.trim())) {
    const n = Number.parseInt(val.trim(), 10);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

function asNonNegInt(val: unknown): number | null {
  if (typeof val === "number") return Number.isSafeInteger(val) && val >= 0 ? val : null;
  if (typeof val === "string" && /^\d{1,15}$/.test(val.trim())) {
    const n = Number.parseInt(val.trim(), 10);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  return null;
}

function asNumber(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toSafeIdString(val: unknown): string | undefined {
  if (typeof val === "string") {
    const t = val.trim();
    return t ? t : undefined;
  }
  if (typeof val === "number" && Number.isFinite(val)) return String(Math.trunc(val));
  return undefined;
}

function cleanSingleLine(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const cleaned = decodeHtmlEntities(val).replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function cleanText(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const decoded = decodeHtmlEntities(val);
  const cleaned = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join("\n")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function parseDistribution(raw: unknown): WbRatingDistribution | undefined {
  const rec = asRecord(raw);
  if (!rec) return undefined;
  const out: WbRatingDistribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let total = 0;
  for (const k of ["1", "2", "3", "4", "5"] as const) {
    const n = asNonNegInt(rec[k]);
    if (n !== null) {
      out[k] = n;
      total += n;
    }
  }
  return total > 0 ? out : undefined;
}

function extractPhotoUrls(rawPhotos: unknown): { count: number; urls: string[] } {
  const list = asArray(rawPhotos);
  if (list.length === 0) return { count: 0, urls: [] };
  const urls: string[] = [];
  const seen = new Set<string>();
  let count = 0;

  for (const entry of list) {
    if (typeof entry === "string") {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      count++;
      const url = buildFeedbackPhotoUrl(trimmed, "fs") ?? (isAllowedImageUrl(trimmed) ? trimmed : null);
      if (url && !seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
      continue;
    }
    const rec = asRecord(entry);
    if (!rec) continue;
    const key = typeof rec.key === "string" ? rec.key.trim() : "";
    const direct =
      (typeof rec.fullSize === "string" ? rec.fullSize.trim() : "") ||
      (typeof rec.miniSize === "string" ? rec.miniSize.trim() : "");
    const resolved = (key ? buildFeedbackPhotoUrl(key, "fs") : null) ?? (isAllowedImageUrl(direct) ? direct : null);
    if (resolved) {
      count++;
      if (!seen.has(resolved)) {
        seen.add(resolved);
        urls.push(resolved);
      }
    } else if (key || rec.id !== undefined) {
      count++;
    }
  }
  return { count, urls };
}

function parseSingleReview(raw: unknown, fallbackId: string): WbReviewItem | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const id = toSafeIdString(rec.id ?? rec.feedbackId ?? rec.feedback_id ?? rec.uuid) ?? fallbackId;

  const productDetails = asRecord(rec.productDetails);
  const nmId = asPositiveInt(rec.nmId ?? rec.nm_id ?? productDetails?.nmId) ?? undefined;
  const userDetails = asRecord(rec.userDetails) ?? asRecord(rec.wbUserDetails);
  const author = cleanSingleLine(userDetails?.name ?? rec.authorName ?? rec.author);

  const ratingRaw = asNonNegInt(rec.productValuation ?? rec.valuation ?? rec.rating);
  const rating = ratingRaw !== null && ratingRaw >= 1 && ratingRaw <= 5 ? ratingRaw : undefined;
  const createdAt = normalizeIsoDate(rec.createdDate ?? rec.created_at ?? rec.date) ?? undefined;

  const text = cleanText(rec.text ?? rec.comment);
  const pros = cleanText(rec.pros);
  const cons = cleanText(rec.cons);
  const color = cleanSingleLine(rec.color ?? productDetails?.color);
  const rawSize = cleanSingleLine(rec.size ?? productDetails?.size);
  const size = rawSize && rawSize !== "0" ? rawSize : undefined;
  const rawMatch = cleanSingleLine(rec.matchingSize ?? rec.matching_size);
  const matchingSize = rawMatch && rawMatch.toLowerCase() !== "none" ? rawMatch : undefined;

  const votes = asRecord(rec.votes);
  const plusesRaw = asNonNegInt(votes?.pluses ?? rec.pluses);
  const minusesRaw = asNonNegInt(votes?.minuses ?? rec.minuses);

  const photos = extractPhotoUrls(rec.photos ?? rec.photo);
  const vidRec = asRecord(rec.video);
  const vidId = typeof vidRec?.id === "string" ? vidRec.id.trim() : "";
  const vidDur = asNonNegInt(vidRec?.durationSec ?? vidRec?.duration_sec ?? vidRec?.duration);
  const videoPreview = vidId ? (buildFeedbackVideoUrl(vidId, "preview.webp") ?? undefined) : undefined;
  const hasVideo = Boolean(vidId || (vidDur !== null && vidDur > 0) || videoPreview);

  const bables = asArray(rec.bables)
    .map((b) => cleanSingleLine(b))
    .filter((b): b is string => Boolean(b));

  let sellerAnswer: WbReviewSellerAnswer | undefined;
  const rawAnswer = asRecord(rec.answer);
  if (rawAnswer) {
    const ansText = cleanText(rawAnswer.text);
    if (ansText) {
      sellerAnswer = {
        text: truncateText(ansText, 1200),
        ...(normalizeIsoDate(rawAnswer.createDate ?? rawAnswer.createdDate ?? rawAnswer.created_at)
          ? { created_at: normalizeIsoDate(rawAnswer.createDate ?? rawAnswer.createdDate ?? rawAnswer.created_at)! }
          : {}),
      };
    }
  }

  return omitEmpty<Record<string, unknown>>(
    {
      id,
      nm_id: nmId,
      author,
      rating,
      created_at: createdAt,
      text: text ? truncateText(text, 1600) : undefined,
      pros: pros ? truncateText(pros, 600) : undefined,
      cons: cons ? truncateText(cons, 600) : undefined,
      color,
      size,
      matching_size: matchingSize,
      pluses: plusesRaw !== null && plusesRaw > 0 ? plusesRaw : undefined,
      minuses: minusesRaw !== null && minusesRaw > 0 ? minusesRaw : undefined,
      photos_count: photos.count > 0 ? photos.count : undefined,
      photo_urls: photos.urls.length > 0 ? photos.urls.slice(0, 6) : undefined,
      has_video: hasVideo ? true : undefined,
      video_duration_sec: vidDur !== null && vidDur > 0 ? vidDur : undefined,
      video_preview_url: videoPreview,
      bables: bables.length > 0 ? Array.from(new Set(bables)) : undefined,
      seller_answer: sellerAnswer,
    },
    ["id"],
  ) as unknown as WbReviewItem;
}

export function parseReviewTags(raw: unknown): WbReviewTag[] {
  const root = asRecord(raw);
  const list = Array.isArray(raw) ? raw : asArray(root?.tags ?? asRecord(root?.data)?.tags ?? root?.items);
  const out: WbReviewTag[] = [];
  const seen = new Set<string>();

  for (const item of list) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name = cleanSingleLine(rec.name ?? rec.tagName ?? rec.text ?? rec.title);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const count = asNonNegInt(rec.count ?? rec.total ?? rec.feedbacksCount) ?? undefined;
    const rawSent = typeof rec.sentiment === "string" ? rec.sentiment.toLowerCase() : "";
    const sentiment: WbReviewTag["sentiment"] =
      rawSent.includes("pos") || rec.isPositive === true
        ? "positive"
        : rawSent.includes("neg") || rec.isPositive === false
          ? "negative"
          : undefined;
    out.push({ name, ...(count !== undefined ? { count } : {}), ...(sentiment ? { sentiment } : {}) });
  }
  return out.slice(0, 12);
}

export function parseReviewsAiSummary(raw: unknown): WbReviewsAiSummary | undefined {
  const root = asRecord(raw);
  if (!root) return undefined;
  const obj = asRecord(root.data) ?? asRecord(root.summary) ?? root;
  const summary = cleanText(obj.summary ?? obj.text ?? obj.description);
  const pros = asArray(obj.pros ?? obj.advantages ?? obj.pluses)
    .map((p) => cleanSingleLine(typeof p === "string" ? p : (asRecord(p)?.text ?? asRecord(p)?.name)))
    .filter((p): p is string => Boolean(p));
  const cons = asArray(obj.cons ?? obj.disadvantages ?? obj.minuses)
    .map((c) => cleanSingleLine(typeof c === "string" ? c : (asRecord(c)?.text ?? asRecord(c)?.name)))
    .filter((c): c is string => Boolean(c));
  const basedOn = asNonNegInt(obj.feedbacksCount ?? obj.count ?? obj.reviewsCount) ?? undefined;

  if (!summary && pros.length === 0 && cons.length === 0) return undefined;
  return {
    ...(summary ? { summary: truncateText(summary, 900) } : {}),
    ...(pros.length > 0 ? { pros: pros.slice(0, 6) } : {}),
    ...(cons.length > 0 ? { cons: cons.slice(0, 6) } : {}),
    ...(basedOn !== undefined ? { based_on_count: basedOn } : {}),
  };
}

function getReviewTs(r: WbReviewItem): number {
  if (!r.created_at) return 0;
  const ms = Date.parse(r.created_at);
  return Number.isNaN(ms) ? 0 : ms;
}

function hasText(r: WbReviewItem): boolean {
  return Boolean(r.text || r.pros || r.cons);
}

export function sortReviewsList(items: readonly WbReviewItem[], sort: WbReviewSortMode): WbReviewItem[] {
  const copy = [...items];
  if (sort === "newest") {
    return copy.sort((a, b) => getReviewTs(b) - getReviewTs(a));
  }
  if (sort === "helpful") {
    return copy.sort(
      (a, b) =>
        (b.pluses ?? 0) - (b.minuses ?? 0) - ((a.pluses ?? 0) - (a.minuses ?? 0)) ||
        (b.photos_count ?? 0) - (a.photos_count ?? 0) ||
        getReviewTs(b) - getReviewTs(a),
    );
  }
  if (sort === "rating_high") {
    return copy.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || getReviewTs(b) - getReviewTs(a));
  }
  if (sort === "rating_low") {
    return copy.sort((a, b) => (a.rating ?? 6) - (b.rating ?? 6) || getReviewTs(b) - getReviewTs(a));
  }

  // `audit` balanced slice: critical reviews with text first, then media reviews, then helpful/recent
  const critical = copy
    .filter((r) => (r.rating ?? 5) <= 3 && hasText(r))
    .sort(
      (a, b) =>
        (a.rating ?? 5) - (b.rating ?? 5) || (b.pluses ?? 0) - (a.pluses ?? 0) || getReviewTs(b) - getReviewTs(a),
    );
  const used = new Set(critical.slice(0, 12).map((r) => r.id));
  const media = copy
    .filter((r) => !used.has(r.id) && ((r.photos_count ?? 0) > 0 || r.has_video))
    .sort((a, b) => (b.pluses ?? 0) - (a.pluses ?? 0) || getReviewTs(b) - getReviewTs(a));
  const pickedMedia = media.slice(0, 8);
  for (const m of pickedMedia) used.add(m.id);
  const rest = copy
    .filter((r) => !used.has(r.id))
    .sort((a, b) => (b.pluses ?? 0) - (a.pluses ?? 0) || getReviewTs(b) - getReviewTs(a));
  return [...critical.slice(0, 12), ...pickedMedia, ...rest];
}

export function parseReviewsResponse(
  raw: unknown,
  opts: {
    imtId?: number;
    nmId?: number;
    nmIdOnly?: boolean;
    sort?: WbReviewSortMode;
    offset?: number;
    limit?: number;
    tagsRaw?: unknown;
    summaryRaw?: unknown;
    pinnedRaw?: unknown;
  } = {},
): ParsedReviewsResult {
  const root = asRecord(raw) ?? {};
  const warnings: string[] = [];
  const sort: WbReviewSortMode = opts.sort ?? "newest";
  const offset = Math.max(0, Math.trunc(opts.offset ?? 0));
  const limit = Math.max(1, Math.min(100, Math.trunc(opts.limit ?? 25)));

  const imtId = asPositiveInt(opts.imtId ?? root.imtId ?? root.imt_id) ?? undefined;
  const rawList = asArray(root.feedbacks ?? root.reviews ?? asRecord(root.data)?.feedbacks);
  const totalCount = asNonNegInt(root.feedbackCount ?? root.feedbackCountWithText ?? root.count) ?? rawList.length;

  const rawVal = asNumber(root.valuation);
  const rating = rawVal !== null && rawVal > 0 && rawVal <= 5 ? (round2(rawVal) ?? undefined) : undefined;
  const dist = parseDistribution(root.valuationDistribution ?? root.valuation_distribution);

  const pinnedIds = new Set<string>();
  const pinnedRec = asRecord(opts.pinnedRaw);
  const pinnedArr = Array.isArray(opts.pinnedRaw)
    ? opts.pinnedRaw
    : asArray(pinnedRec?.feedbacks ?? pinnedRec?.pins ?? pinnedRec?.data);
  for (const p of pinnedArr) {
    const pid = typeof p === "string" ? p.trim() : toSafeIdString(asRecord(p)?.id ?? asRecord(p)?.feedbackId);
    if (pid) pinnedIds.add(pid);
  }

  const parsedAll: WbReviewItem[] = [];
  const seenIds = new Set<string>();
  const nmsSeen = new Set<number>();

  for (let i = 0; i < rawList.length; i++) {
    const item = parseSingleReview(rawList[i], `fb_${i}`);
    if (!item || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    if (pinnedIds.has(item.id)) item.is_pinned = true;
    if (item.nm_id !== undefined) nmsSeen.add(item.nm_id);
    parsedAll.push(item);
  }

  const ownNmLoadedCount = opts.nmId !== undefined ? parsedAll.filter((r) => r.nm_id === opts.nmId).length : undefined;
  const isPooled = nmsSeen.size > 1;

  const filtered =
    opts.nmIdOnly && opts.nmId !== undefined ? parsedAll.filter((r) => r.nm_id === opts.nmId) : parsedAll;
  if (opts.nmIdOnly && opts.nmId !== undefined && isPooled) {
    warnings.push(
      `Wildberries stores reviews at the grouped card level (imtId ${imtId ?? ""}); filtered to ${filtered.length} review(s) matching article #${opts.nmId}.`,
    );
  }

  const sorted = sortReviewsList(filtered, sort);
  const pageItems = sorted.slice(offset, offset + limit);
  const tags = opts.tagsRaw ? parseReviewTags(opts.tagsRaw) : undefined;
  const aiSummary = opts.summaryRaw ? parseReviewsAiSummary(opts.summaryRaw) : undefined;

  return withWarningsFirst(
    {
      ...(imtId !== undefined ? { imt_id: imtId } : {}),
      ...(opts.nmId !== undefined ? { requested_nm_id: opts.nmId } : {}),
      ...(rating !== undefined ? { rating } : {}),
      total_count: totalCount,
      loaded_count: parsedAll.length,
      filtered_count: filtered.length,
      ...(ownNmLoadedCount !== undefined ? { own_nm_loaded_count: ownNmLoadedCount } : {}),
      ...(dist ? { valuation_distribution: dist } : {}),
      ...(isPooled ? { histogram_is_pooled: true } : {}),
      ...(tags && tags.length > 0 ? { tags } : {}),
      ...(aiSummary ? { ai_summary: aiSummary } : {}),
      sort,
      count: pageItems.length,
      has_next: offset + pageItems.length < sorted.length,
      reviews: pageItems,
    },
    warnings,
  );
}

export function parseQuestionsResponse(
  raw: unknown,
  opts: { imtId?: number; skip?: number } = {},
): ParsedQuestionsResult {
  const root = asRecord(raw) ?? {};
  const warnings: string[] = [];

  if (root.err !== null && root.err !== undefined && root.err !== "") {
    const errText = typeof root.err === "string" ? cleanSingleLine(root.err) : JSON.stringify(root.err);
    if (errText) warnings.push(`Questions API error: ${errText}`);
  }

  const skip = Math.max(0, Math.trunc(opts.skip ?? 0));
  const rawQuestions = asArray(root.questions ?? root.items ?? asRecord(root.data)?.questions);
  const totalCount = asNonNegInt(root.count ?? root.totalCount ?? root.total) ?? rawQuestions.length;

  let detectedImtId = asPositiveInt(opts.imtId) ?? undefined;
  const parsed: WbQuestionItem[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawQuestions.length; i++) {
    const rec = asRecord(rawQuestions[i]);
    if (!rec) continue;
    const id = toSafeIdString(rec.id ?? rec.questionId ?? rec.question_id) ?? `q_${skip + i}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    if (detectedImtId === undefined) {
      detectedImtId = asPositiveInt(rec.imtId ?? rec.imt_id) ?? undefined;
    }

    const productDetails = asRecord(rec.productDetails);
    const nmId = asPositiveInt(rec.nmId ?? rec.nm_id ?? productDetails?.nmId) ?? undefined;
    const userDetails = asRecord(rec.wbUserDetails) ?? asRecord(rec.userDetails);
    const author = cleanSingleLine(userDetails?.name ?? rec.authorName ?? rec.author);
    const text = cleanText(rec.text ?? rec.question);
    if (!text) continue;
    const createdAt = normalizeIsoDate(rec.createdDate ?? rec.created_at ?? rec.date) ?? undefined;

    let answer: WbQuestionAnswer | undefined;
    const rawAns = asRecord(rec.answer);
    if (rawAns) {
      const ansText = cleanText(rawAns.text);
      if (ansText) {
        const ansDate = normalizeIsoDate(rawAns.createDate ?? rawAns.createdDate ?? rawAns.created_at) ?? undefined;
        const pluses = asNonNegInt(rawAns.plusesCount ?? rawAns.pluses);
        answer = {
          text: truncateText(ansText, 1200),
          ...(ansDate ? { created_at: ansDate } : {}),
          ...(pluses !== null && pluses > 0 ? { pluses } : {}),
        };
      }
    }

    const tags = asArray(rec.tags)
      .map((t) => cleanSingleLine(typeof t === "string" ? t : (asRecord(t)?.name ?? asRecord(t)?.text)))
      .filter((t): t is string => Boolean(t));

    parsed.push({
      id,
      ...(nmId !== undefined ? { nm_id: nmId } : {}),
      ...(author ? { author } : {}),
      text: truncateText(text, 1000),
      ...(createdAt ? { created_at: createdAt } : {}),
      ...(answer ? { answer } : {}),
      ...(tags.length > 0 ? { tags: Array.from(new Set(tags)) } : {}),
    });
  }

  return withWarningsFirst(
    {
      ...(detectedImtId !== undefined ? { imt_id: detectedImtId } : {}),
      total_count: totalCount,
      loaded_count: parsed.length,
      answered_count: parsed.filter((q) => Boolean(q.answer)).length,
      count: parsed.length,
      has_next: rawQuestions.length > 0 && skip + rawQuestions.length < totalCount,
      questions: parsed,
    },
    warnings,
  );
}
