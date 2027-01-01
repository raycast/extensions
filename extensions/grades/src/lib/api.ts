/**
 * A small client for the Grades.com API v1 (https://app.grades.com/api/v1). One fixed host, a timeout on every call,
 * and errors that say what happened and what to do next. A message never contains the API key.
 *
 * This file does not import @raycast/api, so it can be tested with a mocked fetch.
 */

export const BASE_URL = "https://app.grades.com/api/v1";
export const CONNECT_URL = "https://my.grades.com/connect";
export const BILLING_URL = "https://my.grades.com/billing";
export const SUPPORT = "support@grades.com";
export const SCOPES_TEXT = "reviews:read, reviews:write and companies:read";
export const TIMEOUT_MS = 60_000;
const USER_AGENT = "grades-raycast/1.0.0";

/** A message that is safe to show to the user. */
export class GradesError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "GradesError";
  }
}

export interface Business {
  uuid: string;
  name: string;
  location_nickname?: string | null;
  website?: string | null;
  address?: { city?: string | null; state?: string | null } | null;
  role?: string | null;
}

export interface Review {
  uuid: string;
  rating?: number | null;
  recommendation?: string | null;
  author?: string | null;
  text?: string | null;
  text_notice?: string | null;
  title?: string | null;
  published_at?: string | null;
  external_url?: string | null;
  /** Only used when the API returns it: a link to the review in the Grades.com dashboard. */
  dashboard_url?: string | null;
  response_text?: string | null;
  response_date?: string | null;
  reply?: { status?: string | null; text?: string | null; replied_at?: string | null } | null;
  needs_reply?: boolean | null;
  can_reply?: boolean | null;
  site_name?: string | null;
  source_name?: string | null;
}

export interface ReviewPage {
  reviews: Review[];
  nextCursor: string | null;
}

export interface ReviewFilters {
  search?: string;
  needsReply?: boolean;
  minRating?: number;
  maxRating?: number;
  cursor?: string | null;
  limit?: number;
}

export interface ReplyDraft {
  draft: string;
  needs_review: boolean;
  remaining_this_month: number | null;
  language?: string | null;
  draft_en?: string | null;
}

export interface PeriodSummary {
  from: string;
  to: string;
  total: number;
  average_rating: number | null;
  responded?: number | null;
  unanswered?: number | null;
  by_rating: Record<string, number>;
  by_platform: { platform?: string; name?: string; count?: number; average_rating?: number | null }[];
}

export interface ReviewRequestInput {
  email: string;
  name?: string;
  reference?: string;
}

export interface ReviewRequestResult {
  id: string | null;
  status: string | null;
  existing: boolean;
  note: string | null;
}

export type Tone = "professional" | "friendly" | "apologetic";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type Query = Record<string, string | number | undefined | null>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** IDs go into the URL path, so only a real UUID is accepted. */
export function uuidParam(value: unknown, label: string): string {
  const text = String(value ?? "").trim();
  if (!UUID.test(text)) {
    throw new GradesError(`${label} must be an ID such as 4b2551e3-0000-4000-8000-000000000000.`);
  }
  return text.toLowerCase();
}

export function dateParam(value: unknown, label: string): string {
  const text = String(value ?? "").trim();
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!DATE.test(text) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    throw new GradesError(`${label} must be a date such as 2026-12-01.`);
  }
  return text;
}

function ratingParam(value: number | undefined, label: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new GradesError(`${label} must be a whole number from 1 to 5.`);
  }
  return value;
}

/** A plain check that catches typos; the API checks the address again. */
export function isEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function checkApiKey(apiKey: string): string {
  const key = (apiKey ?? "").trim();
  if (key === "" || !/^[\x21-\x7e]+$/.test(key)) {
    throw new GradesError(
      `Add a valid Grades.com API key in the extension preferences. Create one at ${CONNECT_URL} with ${SCOPES_TEXT}.`,
    );
  }
  return key;
}

function plainDetail(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  const text = value.replace(/\s+/g, " ").trim();
  if (text === "" || /^[{[<]/.test(text)) {
    return "";
  }
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}

function sentence(text: string): string {
  return text === "" || /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Laravel / validator defaults that say nothing to a person. */
const GENERIC_DETAIL =
  /^(validate error|bad request|validation failed\.?|the given data was invalid\.?|unauthenticated\.?|unauthorized\.?|forbidden\.?|this action is unauthorized\.?|server error|internal server error|service unavailable|too many attempts\.?|too many requests\.?|payment required|not found\.?|.{0,40}\bnot found\.?|no query results for model.*)$/i;

/** The message for an HTTP error answer of the API (RFC 7807 problem body). */
export function problemMessage(
  status: number,
  body: unknown,
  ctx: { path: string; apiKey: string; retryAfter?: string | null },
): string {
  const problem = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const rawDetail = plainDetail(problem.detail) || plainDetail(problem.message);
  const detail = GENERIC_DETAIL.test(rawDetail) ? "" : sentence(rawDetail);
  const code = typeof problem.code === "string" ? problem.code : "";
  const newKey = `Create a new key at ${CONNECT_URL} and paste it in the extension preferences.`;
  const path = ctx.path.split("?")[0];

  if (status === 401) {
    const key = ctx.apiKey.trim();
    let what = "Grades.com did not accept your API key: it was revoked, has expired or was mistyped.";
    if (key.startsWith("gk_pub_")) {
      what =
        "This is a publishable key (gk_pub_...), which only works for website widgets. Grades.com secret API keys start with gk_live_.";
    } else if (key !== "" && !key.startsWith("gk_live_")) {
      what =
        "This does not look like a Grades.com API key: they start with gk_live_ (check that you copied the whole key).";
    }
    return `${what} ${newKey}`;
  }

  if (status === 403) {
    const scopes = Array.isArray(problem.required_scopes)
      ? problem.required_scopes.map(String).join(", ")
      : typeof problem.required_scope === "string"
        ? problem.required_scope
        : /\bscope/i.test(rawDetail)
          ? "needed"
          : "";
    if (scopes !== "") {
      const which = scopes === "needed" ? "a permission it needs" : `the ${scopes} permission`;
      return `Your Grades.com API key is not allowed to do this: it is missing ${which}. Create a key with ${SCOPES_TEXT} at ${CONNECT_URL}.`;
    }
    if (/\bAI\b.*\b(repl|draft)/i.test(rawDetail)) {
      return `${sentence(rawDetail)} Turn AI replies on for this business in my.grades.com (Grades.com AI settings).`;
    }
    return `${detail || "Grades.com refused this request."} Your Grades.com user may need the admin role in this business: ask an admin of the business.`;
  }

  if (status === 402) {
    const gate = (
      problem.plan_required && typeof problem.plan_required === "object" ? problem.plan_required : {}
    ) as Record<string, unknown>;
    const plan = plainDetail(gate.required_plan_name ?? problem.required_plan_name);
    const upgrade =
      typeof gate.upgrade_url === "string" && gate.upgrade_url.startsWith("https://") ? gate.upgrade_url : BILLING_URL;
    if (code === "billing_locked") {
      return `${detail || "This business's Grades.com subscription has lapsed, so it is read-only."} Update the payment details at ${BILLING_URL}.`;
    }
    if (code === "plan_upgrade_required" || plan !== "") {
      return `${detail || "This is not included in the business's Grades.com plan."} Upgrade to ${plan !== "" ? `the ${plan} plan` : "a plan that includes it"} at ${upgrade}.`;
    }
    return `${detail || "This needs a paid Grades.com plan."} Open ${BILLING_URL} to check the plan.`;
  }

  if (status === 404) {
    if (/\/reviews\/[^/]+/.test(path)) {
      return "Grades.com could not find this review. It may have been deleted, or it belongs to another business.";
    }
    if (/\/companies\/[^/]+/.test(path)) {
      return "Grades.com could not find this business, or your API key cannot reach it. Choose the business again.";
    }
    return "Grades.com could not find what this command asked for.";
  }

  if (status === 409 || status === 422) {
    return detail || "Grades.com could not do this right now.";
  }

  if (status === 400) {
    let field = "";
    if (problem.errors && typeof problem.errors === "object") {
      for (const messages of Object.values(problem.errors as Record<string, unknown>)) {
        field = plainDetail(Array.isArray(messages) ? messages[0] : messages);
        if (field !== "") {
          break;
        }
      }
    }
    return detail || sentence(field) || "Grades.com did not accept this input.";
  }

  if (status === 429) {
    const seconds = Number.parseInt(String(ctx.retryAfter ?? ""), 10);
    if (!Number.isNaN(seconds)) {
      return `Grades.com is receiving too many requests from this API key right now. Try again in ${seconds} seconds.`;
    }
    return `${detail || "A Grades.com usage limit was reached."} Try again later.`;
  }

  if (status >= 500) {
    if (detail !== "") {
      return `${detail} Try again in a few minutes; if it keeps happening, email ${SUPPORT}.`;
    }
    return `Grades.com is temporarily unavailable (HTTP ${status}). Try again in a few minutes. If it keeps happening, email ${SUPPORT}.`;
  }

  return detail !== ""
    ? `Grades.com answered HTTP ${status}: ${detail}`
    : `Grades.com answered HTTP ${status}. Try again, or email ${SUPPORT}.`;
}

export class GradesClient {
  private readonly apiKey: string;

  constructor(
    apiKey: string,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    private readonly baseUrl: string = BASE_URL,
  ) {
    this.apiKey = apiKey;
  }

  async request(method: "GET" | "POST", path: string, options: { query?: Query; body?: unknown } = {}) {
    const key = checkApiKey(this.apiKey);
    const url = new URL(this.baseUrl + path);
    for (const [name, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(name, String(value));
      }
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    };
    let body: string | undefined;
    if (method === "POST") {
      // The API needs a JSON body on every POST, even an empty one.
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body ?? {});
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url.toString(), {
        method,
        headers,
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const name = (error as { name?: string })?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        throw new GradesError("Grades.com took too long to answer. Please try again.");
      }
      throw new GradesError(
        `Could not reach Grades.com. Check your internet connection and try again. If it keeps happening, email ${SUPPORT}.`,
      );
    }

    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (response.status >= 200 && response.status < 300) {
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new GradesError("Grades.com sent an answer this extension could not read. Please try again.");
      }
      return data as { data?: unknown; meta?: Record<string, unknown> };
    }
    throw new GradesError(
      problemMessage(response.status, data, {
        path,
        apiKey: key,
        retryAfter: response.headers.get("Retry-After"),
      }),
      response.status,
    );
  }

  async listBusinesses(): Promise<Business[]> {
    const result = await this.request("GET", "/companies");
    const rows = Array.isArray(result.data) ? (result.data as Business[]) : [];
    return rows.filter((row) => row && typeof row.uuid === "string" && UUID.test(row.uuid));
  }

  async searchReviews(company: string, filters: ReviewFilters = {}): Promise<ReviewPage> {
    const id = uuidParam(company, "Business ID");
    const limit = filters.limit ?? 25;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new GradesError("How many must be a whole number from 1 to 100.");
    }
    const min = ratingParam(filters.minRating, "Lowest rating");
    const max = ratingParam(filters.maxRating, "Highest rating");
    if (min !== undefined && max !== undefined && min > max) {
      throw new GradesError("The lowest rating must not be above the highest rating.");
    }
    const result = await this.request("GET", `/companies/${id}/reviews`, {
      query: {
        s: (filters.search ?? "").trim().slice(0, 100) || undefined,
        needs_reply: filters.needsReply ? "true" : undefined,
        min_rating: min,
        max_rating: max,
        limit,
        cursor: filters.cursor || undefined,
      },
    });
    const reviews = Array.isArray(result.data) ? (result.data as Review[]) : [];
    const next = result.meta?.next_cursor;
    return { reviews, nextCursor: typeof next === "string" && next !== "" ? next : null };
  }

  async draftReply(company: string, review: string, options: { instructions?: string; tone?: Tone } = {}) {
    const id = uuidParam(company, "Business ID");
    const reviewId = uuidParam(review, "Review ID");
    const instructions = (options.instructions ?? "").trim();
    if (instructions.length > 1000) {
      throw new GradesError("Instructions can have at most 1,000 characters.");
    }
    const body: Record<string, string> = {};
    if (instructions !== "") {
      body.instructions = instructions;
    }
    if (options.tone) {
      body.tone = options.tone;
    }
    const result = await this.request("POST", `/companies/${id}/reviews/${reviewId}/reply-draft`, { body });
    const data = (result.data ?? {}) as Partial<ReplyDraft>;
    if (typeof data.draft !== "string" || data.draft.trim() === "") {
      throw new GradesError("The draft is not ready yet. Please try again in a minute.");
    }
    return {
      draft: data.draft,
      needs_review: Boolean(data.needs_review),
      remaining_this_month: typeof data.remaining_this_month === "number" ? data.remaining_this_month : null,
      language: data.language ?? null,
      draft_en: data.draft_en ?? null,
    } satisfies ReplyDraft;
  }

  async reviewSummary(company: string, from: string, to: string): Promise<PeriodSummary> {
    const id = uuidParam(company, "Business ID");
    const first = dateParam(from, "First day");
    const last = dateParam(to, "Last day");
    if (first > last) {
      throw new GradesError("The first day must be before the last day.");
    }
    const result = await this.request("GET", `/companies/${id}/stats/period`, { query: { from: first, to: last } });
    const data = (result.data ?? {}) as Partial<PeriodSummary>;
    return {
      from: data.from ?? first,
      to: data.to ?? last,
      total: typeof data.total === "number" ? data.total : 0,
      average_rating: typeof data.average_rating === "number" ? data.average_rating : null,
      responded: data.responded ?? null,
      unanswered: data.unanswered ?? null,
      by_rating: data.by_rating && typeof data.by_rating === "object" ? data.by_rating : {},
      by_platform: Array.isArray(data.by_platform) ? data.by_platform : [],
    };
  }

  async sendReviewRequest(company: string, input: ReviewRequestInput): Promise<ReviewRequestResult> {
    const id = uuidParam(company, "Business ID");
    const email = input.email.trim();
    if (!isEmail(email)) {
      throw new GradesError("Enter the customer's email address.");
    }
    const contact: Record<string, string> = { email };
    const name = (input.name ?? "").trim();
    if (name !== "") {
      contact.name = name.slice(0, 255);
    }
    // Email only: a text message needs the customer's recorded consent, which this extension cannot collect.
    const body: Record<string, unknown> = { contact, channels: ["email"] };
    const reference = (input.reference ?? "").trim();
    if (reference !== "") {
      if (reference.length > 100) {
        throw new GradesError("Reference can have at most 100 characters.");
      }
      body.external_ref = reference;
    }
    const result = await this.request("POST", `/companies/${id}/review-requests`, { body });
    const data = (result.data ?? {}) as Record<string, unknown>;
    return {
      id: typeof data.id === "string" ? data.id : data.id != null ? String(data.id) : null,
      status: typeof data.status === "string" ? data.status : null,
      existing: Boolean(result.meta?.existing),
      note: typeof data.held_message === "string" ? data.held_message : null,
    };
  }
}
