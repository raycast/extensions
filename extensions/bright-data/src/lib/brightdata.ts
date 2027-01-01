import { LocalStorage, getPreferenceValues } from "@raycast/api";

const API_URL = "https://api.brightdata.com";
// SERP API and Web Unlocker requests have their own host.
const REQUEST_API_URL = "https://ub.api.brightdata.com";
const SCRAPER_CATALOG_URL = "https://docs.brightdata.com/scrapers.json";
const USER_AGENT = "raycast-bright-data/1.0.0";

export const DEFAULT_SERP_ZONE = "raycast_serp";
export const DEFAULT_UNLOCKER_ZONE = "raycast_unlocker";

/** Longest page content returned to the AI, in characters. */
export const MAX_PAGE_CHARS = 40000;
/** Longest scraper result returned to the AI, in characters. */
const MAX_RECORDS_CHARS = 40000;

export type SearchEngine = "google" | "bing";

export type SearchResult = {
  title: string;
  link: string;
  description: string;
  /** Set only when Google hid the address: link is then a Google redirect, and this is the address or site name Google displays. */
  displayLink?: string;
};

export type SearchResponse = {
  /** The engine that returned the results. Differs from the requested one when it was unavailable. */
  engine: SearchEngine;
  results: SearchResult[];
  /** Set when the results come from the fallback engine. */
  note?: string;
};

export type Scraper = {
  datasetId: string;
  name: string;
  domain: string;
};

export type ScraperRun =
  | { status: "ready"; snapshotId?: string; records: unknown[]; truncated: boolean }
  | { status: "running"; snapshotId: string; message: string };

export class BrightDataError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "BrightDataError";
  }
}

/** A zone is missing and could not be created. Setting an existing zone in the preferences fixes it. */
export class ZoneSetupError extends BrightDataError {}

/** The scraper run itself failed, so checking it again cannot help. */
class ScraperRunFailedError extends BrightDataError {}

function preferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

export function defaultSearchEngine(): SearchEngine {
  return preferences().searchEngine;
}

function serpZone(): string {
  return preferences().serpZone?.trim() || DEFAULT_SERP_ZONE;
}

function unlockerZone(): string {
  return preferences().unlockerZone?.trim() || DEFAULT_UNLOCKER_ZONE;
}

function headers(): Record<string, string> {
  return {
    Authorization: `Bearer ${preferences().apiKey.trim()}`,
    "Content-Type": "application/json",
    "User-Agent": USER_AGENT,
  };
}

async function readError(response: Response): Promise<string> {
  const text = (await response.text()).trim();
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

async function explain(response: Response): Promise<BrightDataError> {
  const details = await readError(response);
  switch (response.status) {
    case 401:
      return new BrightDataError(
        "Bright Data rejected the API key. Check the API key in the extension preferences.",
        401,
      );
    case 402:
      return new BrightDataError("Your Bright Data account has no remaining balance or free requests.", 402);
    case 403:
      return new BrightDataError(`Bright Data denied the request: ${details || "access denied"}`, 403);
    case 429:
      return new BrightDataError("Bright Data rate limit reached. Wait a moment and try again.", 429);
    default:
      return new BrightDataError(
        `Bright Data request failed (HTTP ${response.status})${details ? `: ${details}` : ""}`,
        response.status,
      );
  }
}

async function request(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 60000, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(`${path === "/request" ? REQUEST_API_URL : API_URL}${path}`, {
      ...rest,
      headers: { ...headers(), ...(rest.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new BrightDataError(`Bright Data did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
    }
    throw error;
  }
  if (!response.ok) {
    throw await explain(response);
  }
  return response;
}

type Attempt = { response: Response; body: string };

/** Error codes Bright Data returns when the target page could not be fetched on this attempt. */
const PERMANENT_PAGE_ERRORS = new Set(["dns_failed"]);

/**
 * Sends a /request call and retries when Bright Data answers with an empty body
 * (a block or CAPTCHA on that attempt). Stops retrying once the time budget is spent.
 */
async function requestWithRetry(body: Record<string, unknown>, budgetMs: number, attempts = 3): Promise<Attempt> {
  const deadline = Date.now() + budgetMs;
  let last: Attempt | undefined;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const remaining = deadline - Date.now();
    if (last && remaining < 5000) {
      break;
    }
    const response = await request("/request", {
      method: "POST",
      timeoutMs: Math.max(remaining, 5000),
      body: JSON.stringify(body),
    });
    last = { response, body: (await response.text()).trim() };
    const code = response.headers.get("x-brd-error-code") ?? "";
    const targetStatus = Number(response.headers.get("x-brd-status-code") ?? 0);
    if (last.body || PERMANENT_PAGE_ERRORS.has(code) || targetStatus === 404 || targetStatus === 410) {
      break;
    }
  }
  return last as Attempt;
}

type ZoneSpec = { name: string; plan: Record<string, unknown> };

/**
 * Makes sure the zone exists, creating it on first use. Remembers zones it has
 * already checked so later calls skip the extra request.
 */
async function ensureZone({ name, plan }: ZoneSpec): Promise<void> {
  const cacheKey = `zone-ready:${name}`;
  if (await LocalStorage.getItem<boolean>(cacheKey)) {
    return;
  }
  let zones: { name: string }[];
  try {
    zones = (await (await request("/zone/get_active_zones")).json()) as { name: string }[];
  } catch (error) {
    // Keys that may not list zones can still use an existing one: try the request as is.
    if (error instanceof BrightDataError && error.status === 403) {
      return;
    }
    throw error;
  }
  if (!zones.some((zone) => zone.name === name)) {
    try {
      await request("/zone", {
        method: "POST",
        body: JSON.stringify({ zone: { name, type: "unblocker" }, plan }),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ZoneSetupError(
        `Could not create the Bright Data zone "${name}" (${reason}). Create it in the Bright Data control panel, or set an existing zone in the extension preferences.`,
      );
    }
  }
  await LocalStorage.setItem(cacheKey, true);
}

async function withZone<T>(zone: ZoneSpec, run: () => Promise<T>): Promise<T> {
  await ensureZone(zone);
  try {
    return await run();
  } catch (error) {
    // The zone may have been deleted since it was cached: check again once.
    if (error instanceof BrightDataError && /zone/i.test(error.message)) {
      await LocalStorage.removeItem(`zone-ready:${zone.name}`);
      await ensureZone(zone);
      return run();
    }
    throw error;
  }
}

function searchUrl(query: string, engine: SearchEngine, country?: string, page = 0): string {
  if (engine === "google") {
    const url = new URL("https://www.google.com/search");
    url.searchParams.set("q", query);
    url.searchParams.set("brd_json", "1");
    if (page > 0) url.searchParams.set("start", String(page * 10));
    if (country) url.searchParams.set("gl", country.toLowerCase());
    return url.href;
  }
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("q", query);
  if (page > 0) url.searchParams.set("first", String(page * 10 + 1));
  return url.href;
}

/**
 * How many top Google results to ask for with their real address. Bright Data's response time
 * climbs steeply with this number: a few seconds for 4, often 40 seconds for all of them.
 */
const GOOGLE_RESOLVED_LINKS = "4";

/** Google hides some result addresses behind google.com/goto redirects, which open in a browser but cannot be read. */
export function isGoogleRedirect(url: string): boolean {
  return /^https?:\/\/(www\.)?google\.[a-z.]+\/goto\?/i.test(url);
}

const ENGINE_NAMES: Record<SearchEngine, string> = { google: "Google", bing: "Bing" };

/** Runs one search on one engine. Throws a BrightDataError when the engine returns no usable answer. */
async function searchOnce(
  zone: string,
  query: string,
  engine: SearchEngine,
  country: string | undefined,
  page: number,
): Promise<SearchResult[]> {
  const { response, body } = await requestWithRetry(
    {
      zone,
      url: searchUrl(query, engine, country, page),
      format: "raw",
      // Google: brd_json=1 in the URL returns the full parsed results, whose links are always absolute.
      ...(engine === "bing" ? { data_format: "parsed_bing" } : {}),
      ...(engine === "bing" && country ? { country: country.toLowerCase() } : {}),
      ...(engine === "google" ? { headers: { "x-unblock-resolve-links": GOOGLE_RESOLVED_LINKS } } : {}),
    },
    // Country-targeted Bing searches route through local IPs and can take much longer. Google usually
    // answers within about 15 seconds when it works, so a slower attempt fails over to Bing sooner.
    engine === "bing" ? (country ? 90000 : 60000) : 30000,
    // A failed query is locked for about 15 seconds, so an immediate retry cannot succeed.
    1,
  );
  let data: { organic?: Record<string, unknown>[] } | undefined;
  try {
    data = body ? (JSON.parse(body) as { organic?: Record<string, unknown>[] }) : undefined;
  } catch {
    data = undefined;
  }
  if (!data) {
    const reason = response.headers.get("x-brd-error") ?? (body ? body.slice(0, 200) : "");
    throw new BrightDataError(`${ENGINE_NAMES[engine]} did not return results${reason ? `: ${reason}` : ""}`);
  }
  const seen = new Set<string>();
  return (data.organic ?? [])
    .map((entry) => {
      const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
      const link = text(entry.link);
      const shown = text(entry.display_link);
      // Forum results show a comment count instead of an address: name the site instead.
      const displayLink = /^https?:/i.test(shown) ? shown : text(entry.source) || "Address hidden by Google";
      return {
        title: text(entry.title),
        link,
        description: text(entry.description),
        ...(isGoogleRedirect(link) ? { displayLink } : {}),
      };
    })
    .filter((entry) => {
      if (!entry.title || !/^https?:\/\//i.test(entry.link) || seen.has(entry.link)) {
        return false;
      }
      seen.add(entry.link);
      return true;
    });
}

/**
 * Searches Google or Bing and returns the organic results. If the chosen engine is
 * unavailable (for example blocked by a CAPTCHA), it tries the other engine once.
 */
export async function searchWeb(
  query: string,
  options: { engine?: SearchEngine; country?: string; page?: number } = {},
): Promise<SearchResponse> {
  const engine = options.engine ?? defaultSearchEngine();
  const fallback: SearchEngine = engine === "google" ? "bing" : "google";
  const zone = { name: serpZone(), plan: { type: "unblocker", serp: true } };
  return withZone(zone, async () => {
    try {
      return { engine, results: await searchOnce(zone.name, query, engine, options.country, options.page ?? 0) };
    } catch (error) {
      if (!(error instanceof BrightDataError) || error.status !== undefined) {
        throw error;
      }
      try {
        const results = await searchOnce(zone.name, query, fallback, options.country, options.page ?? 0);
        return {
          engine: fallback,
          results,
          note: `${ENGINE_NAMES[engine]} was unavailable, so these results are from ${ENGINE_NAMES[fallback]}.`,
        };
      } catch {
        throw new BrightDataError(
          `${error.message}. ${ENGINE_NAMES[fallback]} was also unavailable. Try again shortly.`,
        );
      }
    }
  });
}

/** Turns Bright Data's page-level error headers into a readable error, or returns undefined. */
function pageError(response: Response, url: string, body: string): BrightDataError | undefined {
  const code = response.headers.get("x-brd-error-code");
  const message = response.headers.get("x-brd-error");
  const targetStatus = Number(response.headers.get("x-brd-status-code") ?? 0);
  if (body && targetStatus < 400) {
    return undefined;
  }
  if (code === "dns_failed" || /resolve host/i.test(message ?? "")) {
    return new BrightDataError(`Site not found: ${new URL(url).hostname} does not resolve. Check the URL.`);
  }
  if (code === "invalid_path") {
    return new BrightDataError("Bright Data cannot read this address. Open it in the browser instead.");
  }
  if (targetStatus === 404) {
    return new BrightDataError(`The page was not found (HTTP 404): ${url}`);
  }
  // Some failures repeat Bright Data's error message as the body: never show that as the page.
  if (!body || body === message) {
    return new BrightDataError(
      `The page could not be loaded${message ? `: ${message}` : targetStatus ? ` (HTTP ${targetStatus})` : " and returned no content"}.`,
    );
  }
  return undefined;
}

/** Loads a public page through Bright Data and returns it as Markdown. */
export async function readPage(url: string): Promise<string> {
  if (isGoogleRedirect(url)) {
    throw new BrightDataError(
      "Google hid the address of this result behind a redirect link, so it cannot be read here. Open it in the browser, or read another result.",
    );
  }
  const zone = { name: unlockerZone(), plan: { type: "unblocker" } };
  return withZone(zone, async () => {
    const { response, body: markdown } = await requestWithRetry(
      { zone: zone.name, url, format: "raw", data_format: "markdown" },
      90000,
      2,
    );
    const error = pageError(response, url, markdown);
    if (error) {
      throw error;
    }
    return markdown;
  });
}

let catalog: { loadedAt: number; scrapers: Scraper[] } | undefined;

async function loadScrapers(): Promise<Scraper[]> {
  if (catalog && Date.now() - catalog.loadedAt < 24 * 60 * 60 * 1000) {
    return catalog.scrapers;
  }
  const response = await fetch(SCRAPER_CATALOG_URL, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    throw new BrightDataError(`Could not load the Bright Data scraper list (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as { scrapers?: { dataset_id: string; name: string; domain?: string }[] };
  const scrapers = (data.scrapers ?? []).map((scraper) => ({
    datasetId: scraper.dataset_id,
    name: String(scraper.name ?? "").trim(),
    domain: scraper.domain ?? "",
  }));
  catalog = { loadedAt: Date.now(), scrapers };
  return scrapers;
}

/** Finds pre-built scrapers whose name or domain matches the words in the query. */
export async function findScrapers(query: string, limit = 10): Promise<Scraper[]> {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^https?:\/\//, "").replace(/^www\./, ""))
    .filter(Boolean);
  const scrapers = await loadScrapers();
  return scrapers
    .map((scraper) => {
      const haystack = `${scraper.name} ${scraper.domain}`.toLowerCase();
      return { scraper, score: words.filter((word) => haystack.includes(word)).length };
    })
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || a.scraper.name.localeCompare(b.scraper.name))
    .slice(0, limit)
    .map((match) => match.scraper);
}

function stripEmpty(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripEmpty);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== null && item !== "" && !(Array.isArray(item) && item.length === 0))
        .map(([key, item]) => [key, stripEmpty(item)]),
    );
  }
  return value;
}

function capRecords(records: unknown[]): { records: unknown[]; truncated: boolean } {
  const cleaned = records.map(stripEmpty);
  const kept: unknown[] = [];
  let size = 0;
  for (const record of cleaned) {
    const length = JSON.stringify(record).length;
    if (kept.length > 0 && size + length > MAX_RECORDS_CHARS) {
      return { records: kept, truncated: true };
    }
    if (length > MAX_RECORDS_CHARS) {
      kept.push({
        note: "Record too large to show in full",
        preview: JSON.stringify(record).slice(0, MAX_RECORDS_CHARS),
      });
      return { records: kept, truncated: true };
    }
    kept.push(record);
    size += length;
  }
  return { records: kept, truncated: false };
}

const RUNNING_MESSAGE =
  "The scraper run has started but its records are not ready yet. Call get-scraper-results with this snapshotId to collect them. Do not run the scraper again.";

/** Checks a scraper run and returns its records once they are ready. */
export async function getScraperResults(snapshotId: string): Promise<ScraperRun> {
  const response = await request(`/datasets/v3/snapshot/${encodeURIComponent(snapshotId)}?format=json`);
  const data = (await response.json()) as unknown;
  if (response.status === 202 || (!Array.isArray(data) && (data as { status?: string })?.status !== undefined)) {
    const status = (data as { status?: string })?.status;
    if (status === "failed") {
      throw new ScraperRunFailedError("The scraper run failed. Check the URLs and try again.");
    }
    return { status: "running", snapshotId, message: RUNNING_MESSAGE };
  }
  return { status: "ready", snapshotId, ...capRecords(Array.isArray(data) ? data : [data]) };
}

/**
 * Runs a pre-built scraper on up to 5 URLs. Waits for the results for up to about
 * 2 minutes; if the run is still going, or checking on it fails, returns its snapshotId
 * so the records can be collected later without paying for another run.
 */
export async function runScraper(datasetId: string, urls: string[]): Promise<ScraperRun> {
  const params = new URLSearchParams({ dataset_id: datasetId, format: "json", include_errors: "true" });
  const response = await request(`/datasets/v3/scrape?${params}`, {
    method: "POST",
    timeoutMs: 75000,
    body: JSON.stringify(urls.map((url) => ({ url }))),
  });
  const data = (await response.json()) as unknown;
  if (response.status !== 202) {
    return { status: "ready", ...capRecords(Array.isArray(data) ? data : [data]) };
  }
  const snapshotId = (data as { snapshot_id?: string })?.snapshot_id;
  if (!snapshotId) {
    throw new BrightDataError("Bright Data accepted the scraper run but returned no snapshot ID.");
  }
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10000));
    try {
      const result = await getScraperResults(snapshotId);
      if (result.status === "ready") {
        return result;
      }
    } catch (error) {
      if (error instanceof ScraperRunFailedError) {
        throw error;
      }
      break;
    }
  }
  return { status: "running", snapshotId, message: RUNNING_MESSAGE };
}
