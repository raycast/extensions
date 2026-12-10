import { describe, expect, it } from "vitest";
import { buildListParams, STRIPE_PAGE_SIZE, toCursorPage } from "@src/lib/pagination";

describe("buildListParams", () => {
  it("requests the first page without a cursor", () => {
    expect(buildListParams(undefined)).toEqual({ limit: STRIPE_PAGE_SIZE });
    expect(buildListParams("")).toEqual({ limit: STRIPE_PAGE_SIZE });
    expect(buildListParams(42)).toEqual({ limit: STRIPE_PAGE_SIZE });
  });
  it("starts after the cursor", () => {
    expect(buildListParams("ch_9", 5)).toEqual({ limit: 5, starting_after: "ch_9" });
  });
  it("uses a page size of 25", () => expect(STRIPE_PAGE_SIZE).toBe(25));
});

describe("toCursorPage", () => {
  it("uses the last item id as the cursor", () => {
    expect(toCursorPage({ data: [{ id: "a" }, { id: "b" }], has_more: true })).toEqual({
      data: [{ id: "a" }, { id: "b" }],
      hasMore: true,
      cursor: "b",
    });
  });
  it("stops on the last page", () => {
    expect(toCursorPage({ data: [{ id: "a" }], has_more: false }).hasMore).toBe(false);
  });
  it("stops on an empty page even if Stripe says there is more", () => {
    expect(toCursorPage({ data: [], has_more: true })).toEqual({ data: [], hasMore: false, cursor: undefined });
  });
});
