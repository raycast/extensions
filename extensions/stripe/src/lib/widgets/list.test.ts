import { describe, expect, it, vi } from "vitest";
import { formatCount, listCapped } from "@src/lib/widgets/list";

const pages = (total: number, pageSize: number) => {
  const items = Array.from({ length: total }, (_, i) => ({ id: `obj_${i}` }));
  return vi.fn(async (params: { limit: number; starting_after?: string }) => {
    const start = params.starting_after ? items.findIndex((i) => i.id === params.starting_after) + 1 : 0;
    expect(params.limit).toBe(pageSize);
    return { data: items.slice(start, start + params.limit), has_more: start + params.limit < items.length };
  });
};

describe("listCapped", () => {
  it("follows the cursor until Stripe has no more", async () => {
    const fetchPage = pages(25, 10);
    const result = await listCapped(fetchPage, { pageSize: 10, maxPages: 5 });
    expect(result.items).toHaveLength(25);
    expect(result.truncated).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage.mock.calls[1][0]).toEqual({ limit: 10, starting_after: "obj_9" });
  });

  it("stops at the page cap and reports truncation", async () => {
    const fetchPage = pages(1000, 100);
    const result = await listCapped(fetchPage, { pageSize: 100, maxPages: 3 });
    expect(result.items).toHaveLength(300);
    expect(result.truncated).toBe(true);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("uses the widget defaults: 100 per page, 3 pages", async () => {
    const fetchPage = pages(301, 100);
    const result = await listCapped(fetchPage);
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(result.truncated).toBe(true);
  });

  it("is not truncated when the last page is exactly full", async () => {
    const result = await listCapped(pages(20, 10), { pageSize: 10, maxPages: 2 });
    expect(result).toMatchObject({ truncated: false });
  });
});

describe("formatCount", () => {
  it("adds + to lower bounds", () => {
    expect(formatCount(42, false)).toBe("42");
    expect(formatCount(300, true)).toBe("300+");
  });
});
