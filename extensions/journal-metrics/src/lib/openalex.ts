export const OPENALEX_BASE_URL = "https://api.openalex.org";
export const SEARCH_PAGE_SIZE = 20;
export const REQUEST_TIMEOUT_MS = 20_000;

/** Every field OpenAlex returns for a source, requested explicitly to keep payloads predictable. */
export const DETAIL_FIELDS = [
  "id",
  "issn_l",
  "issn",
  "display_name",
  "host_organization",
  "host_organization_name",
  "host_organization_lineage",
  "works_count",
  "oa_works_count",
  "cited_by_count",
  "summary_stats",
  "is_oa",
  "is_in_doaj",
  "is_in_doaj_since_year",
  "is_high_oa_rate",
  "is_high_oa_rate_since_year",
  "is_in_scielo",
  "is_ojs",
  "is_preprint_repository",
  "is_core",
  "is_suspected_hijacked",
  "listed_in",
  "oa_flip_year",
  "first_publication_year",
  "last_publication_year",
  "ids",
  "homepage_url",
  "apc_prices",
  "apc_usd",
  "apc_usd_by_year",
  "country_code",
  "societies",
  "alternate_titles",
  "abbreviated_title",
  "type",
  "topics",
  "topic_share",
  "counts_by_year",
  "works_api_url",
  "updated_date",
  "created_date",
] as const;

/** The lightweight fields shown in search rows; full details load separately by ISSN. */
export const SEARCH_FIELDS = [
  "id",
  "issn_l",
  "issn",
  "display_name",
  "abbreviated_title",
  "host_organization_name",
  "country_code",
  "type",
  "homepage_url",
  "summary_stats",
  "works_count",
  "oa_works_count",
  "cited_by_count",
  "is_oa",
  "is_in_doaj",
  "is_in_doaj_since_year",
  "is_in_scielo",
  "is_ojs",
  "is_core",
  "is_high_oa_rate",
  "is_high_oa_rate_since_year",
  "is_suspected_hijacked",
  "listed_in",
  "first_publication_year",
  "last_publication_year",
  "oa_flip_year",
] as const;

export type OpenAlexErrorKind = "unauthorized" | "not_found" | "rate_limited" | "network" | "http";

export class OpenAlexError extends Error {
  readonly kind: OpenAlexErrorKind;
  readonly status: number | undefined;
  readonly resetSeconds: number | undefined;

  constructor(kind: OpenAlexErrorKind, message: string, options: { status?: number; resetSeconds?: number } = {}) {
    super(message);
    this.name = "OpenAlexError";
    this.kind = kind;
    this.status = options.status;
    this.resetSeconds = options.resetSeconds;
  }
}

export type DetailLevel = "summary" | "full";

export interface YearCount {
  year: number;
  worksCount: number | null;
  oaWorksCount: number | null;
  citedByCount: number | null;
}

export interface ApcPrice {
  price: number | null;
  currency: string | null;
}

export interface Society {
  organization: string | null;
  url: string | null;
}

export interface ExternalIds {
  mag: string | null;
  wikidata: string | null;
  nlm: string[];
}

export interface JournalTopic {
  id: string;
  displayName: string;
  share: number | null;
  count: number | null;
  domain: string | null;
  field: string | null;
  subfield: string | null;
}

export interface JournalSource {
  id: string;
  shortId: string;
  issnL: string | null;
  issns: string[];
  displayName: string;
  abbreviatedTitle: string | null;
  alternateTitles: string[];
  publisher: string | null;
  countryCode: string | null;
  type: string | null;
  homepageUrl: string | null;
  ids: ExternalIds;
  citedness2y: number | null;
  hIndex: number | null;
  i10Index: number | null;
  worksCount: number | null;
  oaWorksCount: number | null;
  citedByCount: number | null;
  countsByYear: YearCount[];
  isOa: boolean | null;
  isInDoaj: boolean | null;
  doajSinceYear: number | null;
  isInScielo: boolean | null;
  isOjs: boolean | null;
  isCore: boolean | null;
  isHighOaRate: boolean | null;
  highOaRateSinceYear: number | null;
  isSuspectedHijacked: boolean | null;
  listedIn: string[];
  firstPublicationYear: number | null;
  lastPublicationYear: number | null;
  oaFlipYear: number | null;
  apcUsd: number | null;
  apcPrices: ApcPrice[];
  societies: Society[];
  topics: JournalTopic[];
  detailLevel: DetailLevel;
  /** The source JSON exactly as returned by OpenAlex for the requested fields. */
  raw: Record<string, unknown>;
}

export interface JournalSearchResult {
  total: number;
  results: JournalSource[];
}

interface RequestOptions {
  apiKey: string;
  signal?: AbortSignal;
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
  }
  if (typeof value === "string" && value.trim() !== "") return [value];
  return [];
}

function parseTopics(value: unknown, scoreKey: "count" | "value"): JournalTopic[] {
  if (!Array.isArray(value)) return [];
  const topics: JournalTopic[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) continue;
    const displayName = asString(record.display_name);
    if (!displayName) continue;
    const score = asNumber(record[scoreKey]);
    topics.push({
      id: asString(record.id) ?? displayName,
      displayName,
      share: scoreKey === "value" ? score : null,
      count: scoreKey === "count" ? score : null,
      domain: asString(asRecord(record.domain)?.display_name),
      field: asString(asRecord(record.field)?.display_name),
      subfield: asString(asRecord(record.subfield)?.display_name),
    });
  }
  return topics;
}

/** Combines topic shares (relative to all sources) with per-topic work counts. */
function mergeTopics(topicsValue: unknown, shareValue: unknown): JournalTopic[] {
  const byFrequency = parseTopics(topicsValue, "count");
  const byShare = parseTopics(shareValue, "value");
  const countById = new Map<string, number | null>();
  for (const topic of byFrequency) countById.set(topic.id, topic.count);

  const merged: JournalTopic[] = [];
  const seen = new Set<string>();
  for (const topic of byShare) {
    if (seen.has(topic.id)) continue;
    seen.add(topic.id);
    merged.push({ ...topic, count: countById.get(topic.id) ?? null });
  }

  const remaining = byFrequency
    .filter((topic) => !seen.has(topic.id))
    .sort((left, right) => (right.count ?? -1) - (left.count ?? -1));
  for (const topic of remaining) merged.push({ ...topic, share: null });

  return merged.slice(0, 25);
}

function parseCountsByYear(value: unknown): YearCount[] {
  if (!Array.isArray(value)) return [];
  const counts: YearCount[] = [];
  for (const item of value) {
    const record = asRecord(item);
    const year = asNumber(record?.year);
    if (!record || year === null) continue;
    counts.push({
      year,
      worksCount: asNumber(record.works_count),
      oaWorksCount: asNumber(record.oa_works_count),
      citedByCount: asNumber(record.cited_by_count),
    });
  }
  return counts;
}

function parseApcPrices(value: unknown): ApcPrice[] {
  if (!Array.isArray(value)) return [];
  const prices: ApcPrice[] = [];
  for (const item of value) {
    const record = asRecord(item);
    const price = asNumber(record?.price);
    if (!record || price === null) continue;
    prices.push({ price, currency: asString(record.currency) });
  }
  return prices;
}

function parseSocieties(value: unknown): Society[] {
  if (!Array.isArray(value)) return [];
  const societies: Society[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) continue;
    const organization = asString(record.organization);
    const url = asString(record.url);
    if (organization || url) societies.push({ organization, url });
  }
  return societies;
}

export function normalizeJournal(value: unknown, detailLevel: DetailLevel): JournalSource | null {
  const record = asRecord(value);
  if (!record) return null;

  const id = asString(record.id);
  const displayName = asString(record.display_name);
  if (!id || !displayName) return null;

  const summaryStats = asRecord(record.summary_stats);
  const ids = asRecord(record.ids);
  const shortId = id.split("/").filter(Boolean).at(-1) ?? id;

  return {
    id,
    shortId,
    issnL: asString(record.issn_l)?.toUpperCase() ?? null,
    issns: asStringList(record.issn).map((issn) => issn.toUpperCase()),
    displayName,
    abbreviatedTitle: asString(record.abbreviated_title),
    alternateTitles: asStringList(record.alternate_titles),
    publisher: asString(record.host_organization_name),
    countryCode: asString(record.country_code),
    type: asString(record.type),
    homepageUrl: asString(record.homepage_url),
    ids: {
      mag: asString(ids?.mag),
      wikidata: asString(ids?.wikidata),
      nlm: asStringList(ids?.nlm),
    },
    citedness2y: asNumber(summaryStats?.["2yr_mean_citedness"]),
    hIndex: asNumber(summaryStats?.h_index),
    i10Index: asNumber(summaryStats?.i10_index),
    worksCount: asNumber(record.works_count),
    oaWorksCount: asNumber(record.oa_works_count),
    citedByCount: asNumber(record.cited_by_count),
    countsByYear: parseCountsByYear(record.counts_by_year),
    isOa: asBoolean(record.is_oa),
    isInDoaj: asBoolean(record.is_in_doaj),
    doajSinceYear: asNumber(record.is_in_doaj_since_year),
    isInScielo: asBoolean(record.is_in_scielo),
    isOjs: asBoolean(record.is_ojs),
    isCore: asBoolean(record.is_core),
    isHighOaRate: asBoolean(record.is_high_oa_rate),
    highOaRateSinceYear: asNumber(record.is_high_oa_rate_since_year),
    isSuspectedHijacked: asBoolean(record.is_suspected_hijacked),
    listedIn: asStringList(record.listed_in),
    firstPublicationYear: asNumber(record.first_publication_year),
    lastPublicationYear: asNumber(record.last_publication_year),
    oaFlipYear: asNumber(record.oa_flip_year),
    apcUsd: asNumber(record.apc_usd),
    apcPrices: parseApcPrices(record.apc_prices),
    societies: parseSocieties(record.societies),
    topics: mergeTopics(record.topics, record.topic_share),
    detailLevel,
    raw: record,
  };
}

const MISSING_KEY_MESSAGE =
  "The OpenAlex API key is missing or contains invalid characters. Open the extension preferences and paste your key again.";
const REJECTED_KEY_MESSAGE = "OpenAlex rejected the API key. Check the key in the extension preferences and try again.";

/** Trims a key and rejects whitespace or control characters so it can never leak into headers or logs. */
export function sanitizeApiKey(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  for (const character of trimmed) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f || /\s/.test(character)) return null;
  }
  return trimmed;
}

export function isOpenAlexError(error: unknown): error is OpenAlexError {
  return error instanceof OpenAlexError;
}

export function toOpenAlexError(error: unknown): OpenAlexError {
  if (error instanceof OpenAlexError) return error;
  return new OpenAlexError("network", "Could not reach OpenAlex. Check your internet connection and try again.");
}

/** True for aborted requests, matching the error name `@raycast/utils` hooks ignore. */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function createAbortError(): Error {
  const error = new Error("The request was cancelled.");
  error.name = "AbortError";
  return error;
}

function parseNonNegativeNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export function readResetSeconds(headers: Pick<Headers, "get">): number | undefined {
  return parseNonNegativeNumber(headers.get("x-ratelimit-reset"));
}

export function readRetryAfterSeconds(headers: Pick<Headers, "get">, now = Date.now()): number | undefined {
  const raw = headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = parseNonNegativeNumber(raw);
  if (seconds !== undefined) return seconds;
  const date = Date.parse(raw);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

async function requestJson(pathname: string, options: RequestOptions): Promise<unknown> {
  const apiKey = sanitizeApiKey(options.apiKey);
  if (!apiKey) throw new OpenAlexError("unauthorized", MISSING_KEY_MESSAGE);

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const abortFromCaller = () => controller.abort();
  if (options.signal?.aborted) {
    clearTimeout(timeout);
    throw createAbortError();
  }
  options.signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch(`${OPENALEX_BASE_URL}${pathname}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
    } catch {
      if (options.signal?.aborted) throw createAbortError();
      if (timedOut) {
        throw new OpenAlexError("network", "OpenAlex took too long to respond. Check your connection and try again.");
      }
      // Never surface the raw fetch error: transport errors can echo request headers.
      throw new OpenAlexError("network", "Could not reach OpenAlex. Check your internet connection and try again.");
    }

    if (response.status === 401 || response.status === 403) {
      throw new OpenAlexError("unauthorized", REJECTED_KEY_MESSAGE, { status: response.status });
    }
    if (response.status === 404) {
      throw new OpenAlexError("not_found", "OpenAlex has no record for this ISSN.", { status: 404 });
    }
    if (response.status === 429) {
      throw new OpenAlexError("rate_limited", "OpenAlex rate limit reached.", {
        status: 429,
        resetSeconds: readRetryAfterSeconds(response.headers) ?? readResetSeconds(response.headers),
      });
    }
    if (!response.ok) {
      throw new OpenAlexError(
        "http",
        `OpenAlex returned an unexpected response (HTTP ${response.status}). Try again in a moment.`,
        { status: response.status },
      );
    }

    try {
      return (await response.json()) as unknown;
    } catch {
      if (options.signal?.aborted) throw createAbortError();
      if (timedOut) {
        throw new OpenAlexError("network", "OpenAlex took too long to respond. Check your connection and try again.");
      }
      throw new OpenAlexError("http", "OpenAlex returned a response that could not be read. Try again in a moment.");
    }
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}

/** Fetches one journal by any of its ISSNs from the free /sources/issn:{issn} endpoint. */
export async function fetchJournalByIssn(issn: string, options: RequestOptions): Promise<JournalSource> {
  const params = new URLSearchParams({ select: DETAIL_FIELDS.join(",") });
  const payload = await requestJson(`/sources/issn:${encodeURIComponent(issn)}?${params.toString()}`, options);
  const journal = normalizeJournal(payload, "full");
  if (!journal) {
    throw new OpenAlexError("http", "OpenAlex returned an unexpected journal record. Try again in a moment.");
  }
  return journal;
}

/** Searches sources by title (billed per request by OpenAlex) and returns lightweight rows. */
export async function fetchJournalSearch(query: string, options: RequestOptions): Promise<JournalSearchResult> {
  const params = new URLSearchParams({
    search: query,
    per_page: String(SEARCH_PAGE_SIZE),
    select: SEARCH_FIELDS.join(","),
  });
  const payload = await requestJson(`/sources?${params.toString()}`, options);
  const record = asRecord(payload);
  const rawResults = record && Array.isArray(record.results) ? record.results : null;
  if (!record || !rawResults) {
    throw new OpenAlexError("http", "OpenAlex returned an unexpected search response. Try again in a moment.");
  }

  const meta = asRecord(record.meta);
  const results: JournalSource[] = [];
  for (const item of rawResults) {
    const journal = normalizeJournal(item, "summary");
    if (journal) results.push(journal);
  }
  return {
    total: asNumber(meta?.count) ?? results.length,
    results,
  };
}
