import { describe, expect, it } from "vitest";
import { BASE_URL, GradesClient, GradesError, problemMessage } from "../src/lib/api";

const KEY = "gk_live_test";
const BIZ = "11111111-1111-4111-8111-111111111111";
const REV = "22222222-2222-4222-8222-222222222222";

interface Call {
  url: string;
  init: RequestInit;
}

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const raw = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(raw, { status, headers: { "Content-Type": "application/json", ...headers } });
  };
  return { calls, client: new GradesClient(KEY, fetchImpl) };
}

function header(call: Call, name: string): string | undefined {
  return (call.init.headers as Record<string, string>)[name];
}

describe("GradesClient", () => {
  it("lists businesses with the bearer key and drops rows without a valid id", async () => {
    const { calls, client } = mockFetch(200, {
      data: [{ uuid: BIZ, name: "Acme Dental" }, { uuid: "x", name: "Broken" }],
      meta: {},
    });
    const businesses = await client.listBusinesses();
    expect(businesses).toEqual([{ uuid: BIZ, name: "Acme Dental" }]);
    expect(calls[0].url).toBe(`${BASE_URL}/companies`);
    expect(calls[0].init.method).toBe("GET");
    expect(header(calls[0], "Authorization")).toBe(`Bearer ${KEY}`);
    expect(calls[0].init.redirect).toBe("manual");
    expect(calls[0].init.body).toBeUndefined();
  });

  it("searches reviews with filters and returns the next cursor", async () => {
    const { calls, client } = mockFetch(200, {
      data: [{ uuid: REV, rating: 2, text: "Slow" }],
      meta: { next_cursor: "abc" },
    });
    const page = await client.searchReviews(BIZ, {
      search: "  wait time ",
      needsReply: true,
      minRating: 1,
      maxRating: 2,
      cursor: "prev",
    });
    expect(page.nextCursor).toBe("abc");
    expect(page.reviews).toHaveLength(1);
    const url = new URL(calls[0].url);
    expect(url.pathname).toBe(`/api/v1/companies/${BIZ}/reviews`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      s: "wait time",
      needs_reply: "true",
      min_rating: "1",
      max_rating: "2",
      limit: "25",
      cursor: "prev",
    });
  });

  it("sends no empty filters and reads a missing cursor as the last page", async () => {
    const { calls, client } = mockFetch(200, { data: [], meta: { next_cursor: null } });
    const page = await client.searchReviews(BIZ);
    expect(page.nextCursor).toBeNull();
    expect(Object.fromEntries(new URL(calls[0].url).searchParams)).toEqual({ limit: "25" });
  });

  it("refuses ids that are not UUIDs before calling the API", async () => {
    const { calls, client } = mockFetch(200, { data: [] });
    await expect(client.searchReviews("../admin")).rejects.toThrow("Business ID must be an ID");
    await expect(client.draftReply(BIZ, "123")).rejects.toThrow("Review ID must be an ID");
    expect(calls).toHaveLength(0);
  });

  it("refuses ratings out of range", async () => {
    const { client } = mockFetch(200, { data: [] });
    await expect(client.searchReviews(BIZ, { minRating: 0 })).rejects.toThrow("Lowest rating");
    await expect(client.searchReviews(BIZ, { minRating: 4, maxRating: 2 })).rejects.toThrow("must not be above");
  });

  it("drafts a reply with a JSON body and returns the draft only", async () => {
    const { calls, client } = mockFetch(200, {
      data: { draft: "Thank you, Jane!", needs_review: false, remaining_this_month: 41, model: "x" },
      meta: {},
    });
    const draft = await client.draftReply(BIZ, REV, { instructions: " Mention parking ", tone: "friendly" });
    expect(draft.draft).toBe("Thank you, Jane!");
    expect(draft.remaining_this_month).toBe(41);
    expect(calls[0].url).toBe(`${BASE_URL}/companies/${BIZ}/reviews/${REV}/reply-draft`);
    expect(calls[0].init.method).toBe("POST");
    expect(header(calls[0], "Content-Type")).toBe("application/json");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ instructions: "Mention parking", tone: "friendly" });
  });

  it("sends an empty JSON object when a draft has no options", async () => {
    const { calls, client } = mockFetch(200, { data: { draft: "Thanks!" } });
    await client.draftReply(BIZ, REV);
    expect(calls[0].init.body).toBe("{}");
  });

  it("says when a draft is not ready", async () => {
    const { client } = mockFetch(200, { data: { draft: "" } });
    await expect(client.draftReply(BIZ, REV)).rejects.toThrow("not ready yet");
  });

  it("caps draft instructions at 1,000 characters", async () => {
    const { calls, client } = mockFetch(200, { data: { draft: "x" } });
    await expect(client.draftReply(BIZ, REV, { instructions: "a".repeat(1001) })).rejects.toThrow("1,000");
    expect(calls).toHaveLength(0);
  });

  it("reads the period summary", async () => {
    const { calls, client } = mockFetch(200, {
      data: {
        from: "2026-09-01",
        to: "2026-09-30",
        total: 14,
        average_rating: 4.5,
        unanswered: 3,
        by_rating: { "5": 9, "4": 2, "3": 0, "2": 1, "1": 0, unrated: 2 },
        by_platform: [{ platform: "google", name: "Google", count: 12 }],
      },
    });
    const summary = await client.reviewSummary(BIZ, "2026-09-01", "2026-09-30");
    expect(summary.total).toBe(14);
    expect(summary.by_platform[0].name).toBe("Google");
    const url = new URL(calls[0].url);
    expect(url.pathname).toBe(`/api/v1/companies/${BIZ}/stats/period`);
    expect(url.searchParams.get("from")).toBe("2026-09-01");
    expect(url.searchParams.get("to")).toBe("2026-09-30");
  });

  it("checks summary dates", async () => {
    const { client } = mockFetch(200, { data: {} });
    await expect(client.reviewSummary(BIZ, "2026-02-30", "2026-03-01")).rejects.toThrow("First day must be a date");
    await expect(client.reviewSummary(BIZ, "2026-03-02", "2026-03-01")).rejects.toThrow("before the last day");
  });

  it("sends one email review request", async () => {
    const { calls, client } = mockFetch(201, {
      data: { id: "req-1", status: "scheduled", held_message: null },
      meta: { existing: false },
    });
    const result = await client.sendReviewRequest(BIZ, {
      email: " jane@example.com ",
      name: " Jane ",
      reference: "JOB-7",
    });
    expect(result).toEqual({ id: "req-1", status: "scheduled", existing: false, note: null });
    expect(calls[0].url).toBe(`${BASE_URL}/companies/${BIZ}/review-requests`);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      contact: { email: "jane@example.com", name: "Jane" },
      channels: ["email"],
      external_ref: "JOB-7",
    });
  });

  it("reports an earlier request with the same reference", async () => {
    const { client } = mockFetch(200, { data: { id: "req-1", status: "sent" }, meta: { existing: true } });
    const result = await client.sendReviewRequest(BIZ, { email: "jane@example.com" });
    expect(result.existing).toBe(true);
  });

  it("refuses a bad email before calling the API", async () => {
    const { calls, client } = mockFetch(201, {});
    await expect(client.sendReviewRequest(BIZ, { email: "jane at example" })).rejects.toThrow("email address");
    expect(calls).toHaveLength(0);
  });

  it("refuses an empty or malformed API key without calling the API", async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string) => {
      calls.push(url);
      return new Response("{}");
    };
    await expect(new GradesClient("", fetchImpl).listBusinesses()).rejects.toThrow("Add a valid Grades.com API key");
    await expect(new GradesClient("gk_live_a b", fetchImpl).listBusinesses()).rejects.toThrow("API key");
    expect(calls).toHaveLength(0);
  });

  it("turns a 401 into a message without the key", async () => {
    const { client } = mockFetch(401, { title: "Unauthorized", status: 401 });
    const error = await client.listBusinesses().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(GradesError);
    expect((error as GradesError).status).toBe(401);
    expect((error as GradesError).message).toContain("did not accept your API key");
    expect((error as GradesError).message).not.toContain(KEY);
  });

  it("names the missing scope on a 403", async () => {
    const { client } = mockFetch(403, { detail: "Forbidden", required_scopes: ["reviews:write"] });
    await expect(client.draftReply(BIZ, REV)).rejects.toThrow("missing the reviews:write permission");
  });

  it("says when to retry after a 429", async () => {
    const { client } = mockFetch(429, { title: "Too Many Requests" }, { "Retry-After": "30" });
    await expect(client.listBusinesses()).rejects.toThrow("Try again in 30 seconds");
  });

  it("explains a 404 on a review", async () => {
    const { client } = mockFetch(404, { title: "Not Found" });
    await expect(client.draftReply(BIZ, REV)).rejects.toThrow("could not find this review");
  });

  it("passes on a useful 402 detail with the upgrade link", async () => {
    const { client } = mockFetch(402, {
      code: "plan_upgrade_required",
      detail: "50 of 50 review requests sent this month on the Starter plan.",
      plan_required: { required_plan_name: "Pro", upgrade_url: "https://my.grades.com/billing?x=1" },
    });
    await expect(client.sendReviewRequest(BIZ, { email: "a@b.co" })).rejects.toThrow(
      "50 of 50 review requests sent this month on the Starter plan. Upgrade to the Pro plan at https://my.grades.com/billing?x=1.",
    );
  });

  it("handles a server error without a JSON body", async () => {
    const { client } = mockFetch(503, "<html>down</html>");
    await expect(client.listBusinesses()).rejects.toThrow("temporarily unavailable (HTTP 503)");
  });

  it("handles a network failure and a timeout", async () => {
    const failing = new GradesClient(KEY, async () => {
      throw new TypeError("fetch failed");
    });
    await expect(failing.listBusinesses()).rejects.toThrow("Could not reach Grades.com");
    const slow = new GradesClient(KEY, async () => {
      throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
    });
    await expect(slow.listBusinesses()).rejects.toThrow("took too long");
  });

  it("refuses a success answer it cannot read", async () => {
    const { client } = mockFetch(200, "not json");
    await expect(client.listBusinesses()).rejects.toThrow("could not read");
  });

  it("does not follow redirects", async () => {
    const { client } = mockFetch(302, {}, { Location: "https://example.com" });
    await expect(client.listBusinesses()).rejects.toThrow("HTTP 302");
  });
});

describe("problemMessage", () => {
  it("recognizes a publishable key", () => {
    expect(problemMessage(401, {}, { path: "/companies", apiKey: "gk_pub_x" })).toContain("publishable key");
  });

  it("uses the first field error of a 400", () => {
    expect(
      problemMessage(
        400,
        { detail: "Validate Error", errors: { "body.contact.email": ["The value must be an email address."] } },
        { path: "/companies/x/review-requests", apiKey: KEY },
      ),
    ).toBe("The value must be an email address.");
  });
});
