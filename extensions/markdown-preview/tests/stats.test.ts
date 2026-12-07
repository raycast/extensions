import { describe, expect, it } from "vitest";
import { formatReadingTime, markdownStats } from "../src/lib/stats";

describe("markdownStats", () => {
  it("does not count Markdown syntax as words", () => {
    expect(markdownStats("# Title\n- item").words).toBe(2);
  });

  it("counts link text but not URLs, and skips raw HTML", () => {
    const stats = markdownStats("See [the docs](https://example.com/very/long/url) now.\n\n<div>hidden</div>");
    expect(stats.words).toBe(4);
  });

  it("counts words in emphasis, tables, task lists and code", () => {
    const markdown =
      "**bold** and _italic_\n\n| a | b |\n| - | - |\n| one | two |\n\n- [x] done\n\n```\ncode here\n```";
    expect(markdownStats(markdown).words).toBe(10);
  });

  it("does not count a final line break as a line", () => {
    expect(markdownStats("a\nb\n").lines).toBe(2);
    expect(markdownStats("a\nb").lines).toBe(2);
    expect(markdownStats("").lines).toBe(0);
  });

  it("counts headings, including nested ones", () => {
    expect(markdownStats("# A\n\ntext\n\n## B\n\n> ### C").headings).toBe(3);
  });

  it("estimates the reading time", () => {
    expect(markdownStats("").readingTimeMinutes).toBe(0);
    expect(markdownStats("one two").readingTimeMinutes).toBe(1);
    expect(markdownStats(Array(461).fill("word").join(" ")).readingTimeMinutes).toBe(3);
  });

  it("counts source characters", () => {
    expect(markdownStats("**hi**").characters).toBe(6);
  });

  it("ignores code inside inline script and style tags", () => {
    expect(markdownStats("hello <script>alert(1)</script> world").words).toBe(2);
    expect(markdownStats("a <style>p { color: red }</style> b").words).toBe(2);
  });

  it("keeps counting after a script or style block", () => {
    const stats = markdownStats("<script>x()</script>\n\n# Visible title");
    expect(stats.words).toBe(2);
    expect(stats.headings).toBe(1);
  });
});

describe("formatReadingTime", () => {
  it("formats minutes", () => {
    expect(formatReadingTime(0)).toBe("—");
    expect(formatReadingTime(1)).toBe("1 min");
    expect(formatReadingTime(4)).toBe("4 min");
  });
});
