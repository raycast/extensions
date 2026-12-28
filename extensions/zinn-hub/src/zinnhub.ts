// The public reads of zinnhub.com. No sign-in, no key, nothing stored.
// The same file is used by extensions/vscode (extensions/raycast/test/zinnhub.test.mjs checks that both copies are equal).

export const SITE = "https://zinnhub.com";
const TIMEOUT = 15_000;

export type Listing = {
  id: string;
  title: string;
  url: string;
  seller: string;
  price: string;
  rating: string;
  delivery: string;
  image?: string;
};
export type Launch = {
  id: string;
  name: string;
  tagline: string;
  url: string;
  votes: number;
  category: string;
  image?: string;
};
export type Job = {
  id: string;
  title: string;
  url: string;
  company: string;
  place: string;
  salary: string;
  published?: Date;
  image?: string;
};
export type Found<T> = { total: number; rows: T[] };

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
// Names and titles are written by members: one line, no control or direction-changing characters.
const text = (v: unknown): string =>
  typeof v === "string"
    ? v
        .replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";

/** A path from our server -> a full address on our own site, or null. Nothing else is ever opened. */
export function siteUrl(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  try {
    const u = new URL(path, SITE);
    return u.origin === SITE && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** Pictures come from our own hosts only. */
export function imageUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  try {
    const u = new URL(raw, SITE);
    const ours = u.hostname === "zinnhub.com" || u.hostname.endsWith(".zinnhub.com");
    return u.protocol === "https:" && ours ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** Minor units (cents) -> "$40.80"; whole amounts without decimals. */
export function money(minor: unknown, currency: unknown): string {
  const n = num(minor);
  if (n === null || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return "";
  const digits = n % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n / 100);
}

function salary(j: Json): string {
  const low = money(j.salary_min, j.salary_currency);
  const high = money(j.salary_max, j.salary_currency);
  const range = low && high && low !== high ? `${low} - ${high}` : low || high;
  const period = text(j.salary_period).toLowerCase();
  return range && period ? `${range} per ${period}` : range;
}

function place(j: Json): string {
  if (j.work_mode === "remote") {
    const where = [...list(j.allowed_regions), ...list(j.allowed_countries)].map(text).filter(Boolean);
    return where.length ? `Remote (${where.slice(0, 3).join(", ")}${where.length > 3 ? ", ..." : ""})` : "Remote";
  }
  const offices = list(j.office_locations)
    .map((o) => [text(obj(o).city), text(obj(o).country)].filter(Boolean).join(", "))
    .filter(Boolean);
  const where = offices.slice(0, 2).join("; ") + (offices.length > 2 ? "; ..." : "");
  return j.work_mode === "hybrid" ? `Hybrid${where ? ` (${where})` : ""}` : where;
}

/** Rows without a page on our own site or without a name are left out. */
function rows<T>(raw: unknown, make: (row: Json) => T | null): T[] {
  return list(raw).flatMap((r) => {
    const row = make(obj(r));
    return row === null ? [] : [row];
  });
}

export function toListings(raw: unknown): Found<Listing> {
  const data = obj(raw);
  const found = rows<Listing>(data.results, (r) => {
    const url = siteUrl(r.url);
    const title = text(r.title);
    if (!url || !title) return null;
    const seller = obj(r.seller);
    const rating = Number(r.rating_avg);
    const reviews = num(r.rating_count) ?? 0;
    const days = num(r.delivery_days_min);
    return {
      id: `${text(r.kind)}-${String(r.id)}`,
      title,
      url,
      seller: text(seller.store_name) || text(seller.name),
      price: money(r.sale_from_minor ?? r.price_from_minor, r.currency),
      rating: reviews > 0 && rating > 0 ? `${rating.toFixed(1)} (${reviews})` : "",
      delivery: days && days > 0 ? `${days} ${days === 1 ? "day" : "days"}` : "",
      image: imageUrl(obj(r.cover).url),
    };
  });
  return { total: num(data.total) ?? found.length, rows: found };
}

export function toLaunches(raw: unknown): Found<Launch> {
  const data = obj(raw);
  const found = rows<Launch>(data.results, (r) => {
    const url = siteUrl(r.url);
    const name = text(r.name);
    if (!url || !name) return null;
    return {
      id: String(r.id),
      name,
      tagline: text(r.tagline),
      url,
      votes: num(r.votes) ?? 0,
      category: text(obj(r.category).name),
      image: imageUrl(r.logo),
    };
  });
  return { total: num(data.count) ?? found.length, rows: found };
}

export function toJobs(raw: unknown): Found<Job> {
  const data = obj(raw);
  const found = rows<Job>(data.results, (r) => {
    const url = siteUrl(r.path);
    const title = text(r.title);
    if (!url || !title) return null;
    const company = obj(r.company);
    const day = new Date(text(r.published_at));
    return {
      id: String(r.id),
      title,
      url,
      company: text(company.name),
      place: place(r),
      salary: salary(r),
      published: Number.isNaN(day.getTime()) ? undefined : day,
      image: imageUrl(company.logo_url),
    };
  });
  return { total: num(data.count) ?? found.length, rows: found };
}

async function read(path: string, query: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const url = `${SITE}${path}?${new URLSearchParams(query)}`;
  const limit = AbortSignal.timeout(TIMEOUT);
  let answer: Response;
  try {
    answer = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Zinn Hub could not be reached. Check your connection and try again.");
  }
  if (answer.status === 429) throw new Error("Too many searches at once. Wait a minute and try again.");
  if (!answer.ok) throw new Error(`Zinn Hub did not answer as expected (${answer.status}). Try again later.`);
  return answer.json();
}

const words = (q: string) => q.trim().slice(0, 80);

/** Without words nothing is asked: a list of every service helps nobody. */
export async function searchListings(q: string, signal?: AbortSignal): Promise<Found<Listing>> {
  if (!words(q)) return { total: 0, rows: [] };
  return toListings(await read("/api/search/", { q: words(q) }, signal));
}

/** Without words: today's launches, most votes first. Gambling launches are never asked for. */
export async function searchLaunches(q: string, signal?: AbortSignal): Promise<Found<Launch>> {
  const query: Record<string, string> = words(q)
    ? { q: words(q), size: "50", gambling: "0" }
    : { period: "today", sort: "votes", size: "50", gambling: "0" };
  return toLaunches(await read("/api/launches/", query, signal));
}

/** Without words: the newest jobs. */
export async function searchJobs(q: string, signal?: AbortSignal): Promise<Found<Job>> {
  return toJobs(await read("/api/jobs/", words(q) ? { q: words(q) } : { sort: "newest" }, signal));
}
