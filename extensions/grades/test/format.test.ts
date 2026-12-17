import { describe, expect, it } from "vitest";
import {
  dashboardUrl,
  escapeMarkdown,
  excerpt,
  periodRange,
  ratingLabel,
  safeUrl,
  stars,
  summaryText,
} from "../src/lib/format";

describe("format", () => {
  it("draws stars", () => {
    expect(stars(4)).toBe("★★★★☆");
    expect(stars(null)).toBe("");
    expect(ratingLabel({ uuid: "x", rating: null, recommendation: "positive" })).toBe("Recommends");
  });

  it("escapes review text so it cannot render links or images", () => {
    const escaped = escapeMarkdown("![x](https://evil.example/p.png) *hi* <b>");
    expect(escaped).not.toMatch(/(^|[^\\])!\[/);
    expect(escaped).toContain("\\!\\[x\\]\\(https://evil\\.example/p\\.png\\)");
    expect(escaped).toContain("\\<b\\>");
  });

  it("shortens long text", () => {
    expect(excerpt("a  b\nc")).toBe("a b c");
    expect(excerpt("x".repeat(100), 10)).toHaveLength(10);
  });

  it("opens only https links, and dashboard links only on grades.com", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("http://example.com")).toBeUndefined();
    expect(dashboardUrl({ uuid: "x", dashboard_url: "https://my.grades.com/reviews/1" })).toBe(
      "https://my.grades.com/reviews/1",
    );
    expect(dashboardUrl({ uuid: "x", dashboard_url: "https://grades.com.evil.example/" })).toBeUndefined();
  });

  it("computes periods in local days, never over 366 days", () => {
    const today = new Date(2026, 11, 16);
    expect(periodRange("7d", today)).toEqual({ from: "2026-12-10", to: "2026-12-16" });
    expect(periodRange("30d", today)).toEqual({ from: "2026-11-17", to: "2026-12-16" });
    expect(periodRange("this-month", today)).toEqual({ from: "2026-12-01", to: "2026-12-16" });
    expect(periodRange("last-month", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodRange("last-month", new Date(2027, 0, 5))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("this-year", today)).toEqual({ from: "2026-01-01", to: "2026-12-16" });
    expect(periodRange("12m", today)).toEqual({ from: "2025-12-17", to: "2026-12-16" });
  });

  it("writes a plain-text summary", () => {
    const text = summaryText("Acme", {
      from: "2026-09-01",
      to: "2026-09-30",
      total: 3,
      average_rating: 4.5,
      unanswered: 1,
      by_rating: { "5": 2, "4": 1 },
      by_platform: [{ name: "Google", count: 3 }],
    });
    expect(text).toContain("Average rating: 4.50");
    expect(text).toContain("1 star: 0");
    expect(text).toContain("Google: 3");
  });
});
