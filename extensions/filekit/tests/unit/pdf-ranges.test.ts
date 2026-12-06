import { describe, expect, it } from "vitest";
import {
  formatPages,
  pagesLabel,
  parsePageList,
  remainingPages,
  reorderPages,
  splitByRanges,
  splitEvery,
  uniqueSorted,
} from "../../src/lib/pdf/ranges";

describe("page lists", () => {
  it("parses numbers, ranges, open ranges and words", () => {
    expect(parsePageList("1-3, 5, 8-", 10)).toEqual({ ok: true, pages: [1, 2, 3, 5, 8, 9, 10] });
    expect(parsePageList("-2 last", 6)).toEqual({ ok: true, pages: [1, 2, 6] });
    expect(parsePageList("4-2", 5)).toEqual({ ok: true, pages: [4, 3, 2] });
    expect(parsePageList("end", 3)).toEqual({ ok: true, pages: [3] });
  });

  it("explains bad input", () => {
    expect(parsePageList("", 3)).toMatchObject({ ok: false });
    expect(parsePageList("7", 3)).toMatchObject({ ok: false, reason: "Page 7 doesn't exist (the document has 3)" });
    expect(parsePageList("a", 3)).toMatchObject({ ok: false, reason: "“a” isn't a page number" });
    expect(parsePageList("1-x", 3)).toMatchObject({ ok: false, reason: "“1-x” isn't a page range" });
    expect(parsePageList("0-2", 3)).toMatchObject({ ok: false });
  });

  it("orders, removes and reorders", () => {
    expect(uniqueSorted([3, 1, 3, 2])).toEqual([1, 2, 3]);
    expect(remainingPages([2, 4], 5)).toEqual([1, 3, 5]);
    expect(reorderPages([3, 1], 4)).toEqual({ ok: true, pages: [3, 1, 2, 4] });
    expect(reorderPages([1, 1], 4)).toMatchObject({ ok: false, reason: "Page 1 is listed twice" });
  });

  it("splits", () => {
    expect(splitEvery(2, 5)).toEqual([[1, 2], [3, 4], [5]]);
    expect(splitEvery(0, 2)).toEqual([[1], [2]]);
    expect(splitByRanges("1-2; 3-", 4)).toEqual({
      ok: true,
      groups: [
        [1, 2],
        [3, 4],
      ],
    });
    expect(splitByRanges("", 4)).toMatchObject({ ok: false });
    expect(splitByRanges("1-9", 4)).toMatchObject({ ok: false });
  });

  it("formats for names and summaries", () => {
    expect(formatPages([1, 2, 3, 5, 8, 9])).toBe("1–3, 5, 8–9");
    expect(pagesLabel([4])).toBe("page 4");
    expect(pagesLabel([1, 2])).toBe("pages 1–2");
  });
});
