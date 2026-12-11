import { describe, expect, it, vi } from "vitest";
import {
  loadSearchablePage,
  MAX_FILTERED_PAGES,
  type PageEndpoints,
} from "@src/components/search/load-searchable-page";
import { planSearch, type SearchPlan } from "@src/lib/search";

type Item = { id: string; text: string };

const item = (id: string, text = id): Item => ({ id, text });

const stripeError = (statusCode: number, message: string) =>
  Object.assign(new Error(message), { statusCode, type: "StripeInvalidRequestError" });

const endpoints = (overrides: Partial<PageEndpoints<Item>> = {}): PageEndpoints<Item> => ({
  list: vi.fn(async () => ({ data: [item("ch_1"), item("ch_2")], has_more: false })),
  search: vi.fn(async () => ({ data: [item("ch_9")], has_more: false, next_page: null })),
  retrieve: vi.fn(async (id: string) => item(id)),
  searchCustomerIds: vi.fn(async () => []),
  matchesFilter: () => true,
  searchFields: (value) => [value.id, value.text],
  check: () => undefined,
  onSearchFallback: vi.fn(),
  ...overrides,
});

const charges = { objectTypes: ["charge" as const], statusClauses: [], supportsLast4: true };
const failed = { ...charges, statusClauses: [`status:"failed"`] };

describe("loadSearchablePage: search failures", () => {
  it("falls back to listing on the first page when the search itself fails", async () => {
    const api = endpoints({ search: vi.fn(async () => Promise.reject(stripeError(400, "Search unavailable"))) });
    const page = await loadSearchablePage(planSearch("", failed), undefined, api);
    expect(page.data.map((value) => value.id)).toEqual(["ch_1", "ch_2"]);
    expect(page.cursor).toEqual({ mode: "list", after: "ch_2" });
    expect(api.onSearchFallback).toHaveBeenCalledWith(expect.any(Error), false);
  });

  it("never restarts the list on a later page (that would repeat items)", async () => {
    const api = endpoints({ search: vi.fn(async () => Promise.reject(stripeError(400, "Search unavailable"))) });
    await expect(
      loadSearchablePage(planSearch("", failed), { mode: "search", query: `status:"failed"`, page: "p2" }, api),
    ).rejects.toThrow("Search unavailable");
    expect(api.list).not.toHaveBeenCalled();
    expect(api.onSearchFallback).not.toHaveBeenCalled();
  });

  it.each([
    [401, "Invalid API Key provided"],
    [403, "The provided key does not have the required permissions"],
    [429, "Too many requests"],
    [500, "An unknown error occurred"],
  ])("shows a %i as it is instead of falling back", async (statusCode, message) => {
    const api = endpoints({ search: vi.fn(async () => Promise.reject(stripeError(statusCode, message))) });
    await expect(loadSearchablePage(planSearch("", failed), undefined, api)).rejects.toThrow(message);
    expect(api.list).not.toHaveBeenCalled();
  });

  it("shows network errors as they are", async () => {
    const api = endpoints({ search: vi.fn(async () => Promise.reject(new Error("fetch failed"))) });
    await expect(loadSearchablePage(planSearch("", failed), undefined, api)).rejects.toThrow("fetch failed");
  });

  it("shows nothing (and says so) for a typed query when Search fails", async () => {
    const api = endpoints({ search: vi.fn(async () => Promise.reject(stripeError(400, "Search unavailable"))) });
    const page = await loadSearchablePage(planSearch(`metadata["order"]:"6735"`, charges), undefined, api);
    expect(page).toEqual({ data: [], hasMore: false });
    expect(api.list).not.toHaveBeenCalled();
    expect(api.onSearchFallback).toHaveBeenCalledWith(expect.any(Error), true);
  });
});

describe("loadSearchablePage: card last 4", () => {
  it("searches last 4 or postal code", async () => {
    const api = endpoints();
    const page = await loadSearchablePage(planSearch("4242", charges), undefined, api);
    expect(api.search).toHaveBeenCalledWith({
      query: `payment_method_details.card.last4:"4242" OR billing_details.address.postal_code:"4242"`,
      limit: 25,
    });
    expect(page.data.map((value) => value.id)).toEqual(["ch_9"]);
  });

  it("filters the listed charges when Search finds nothing", async () => {
    const api = endpoints({
      search: vi.fn(async () => ({ data: [], has_more: false, next_page: null })),
      list: vi.fn(async () => ({ data: [item("ch_1", "visa 4242"), item("ch_2", "mastercard 4444")], has_more: true })),
    });
    const page = await loadSearchablePage(planSearch("4242", charges), undefined, api);
    expect(page.data.map((value) => value.id)).toEqual(["ch_1"]);
    expect(page.cursor).toEqual({ mode: "list", after: "ch_2" });
    expect(page.hasMore).toBe(true);
  });

  it("does not list when a later search page is empty", async () => {
    const api = endpoints({ search: vi.fn(async () => ({ data: [], has_more: false, next_page: null })) });
    const plan = planSearch("4242", charges);
    const page = await loadSearchablePage(plan, { mode: "search", query: "q", page: "p2" }, api);
    expect(page.data).toEqual([]);
    expect(api.list).not.toHaveBeenCalled();
  });
});

describe("loadSearchablePage: other plans", () => {
  it("reads at most a few pages when filtering client-side", async () => {
    let n = 0;
    const api = endpoints({
      list: vi.fn(async () => ({ data: [item(`ch_${++n}`, "other")], has_more: true })),
    });
    const page = await loadSearchablePage({ kind: "list", localText: "lena" } as SearchPlan, undefined, api);
    expect(api.list).toHaveBeenCalledTimes(MAX_FILTERED_PAGES);
    expect(page).toMatchObject({ data: [], hasMore: true });
  });

  it("applies the status filter to an id lookup", async () => {
    const plan: SearchPlan = { kind: "retrieve", id: "ch_1", text: "ch_1" };
    const hidden = endpoints({ matchesFilter: () => false });
    expect(await loadSearchablePage(plan, undefined, hidden)).toEqual({ data: [], hasMore: false });
    expect(hidden.retrieve).toHaveBeenCalledWith("ch_1");
    const shown = endpoints({ matchesFilter: (value) => value.id === "ch_1" });
    expect(await loadSearchablePage(plan, undefined, shown)).toEqual({ data: [item("ch_1")], hasMore: false });
  });

  it("never calls Stripe for secrets", async () => {
    const api = endpoints();
    const secret = ["pi", "3RkFake0001", "secret", "FAKE0abc"].join("_");
    expect(await loadSearchablePage(planSearch(secret, charges), undefined, api)).toEqual({ data: [], hasMore: false });
    expect(api.list).not.toHaveBeenCalled();
    expect(api.search).not.toHaveBeenCalled();
    expect(api.retrieve).not.toHaveBeenCalled();
  });
});
