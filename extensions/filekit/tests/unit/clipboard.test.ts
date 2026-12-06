import { describe, expect, it } from "vitest";
import { detectClipboard, suggestBaseName, timestampName, weblocContent } from "../../src/lib/clipboard/detect";

describe("detectClipboard", () => {
  it.each([
    ["123", "text"],
    ["true", "text"],
    ['"a string"', "text"],
    ["[1]", "json"],
    ['{"a": 1}', "json"],
    ["{not json", "text"],
    ["https://example.com/path?q=1", "url"],
    ["  http://example.com  ", "url"],
    ["see https://example.com", "text"],
    ["ftp://example.com", "text"],
    ["# Title", "text"],
    ["# Title\n\n- one\n- two", "markdown"],
    ["Some [link](https://x.y) and **bold**", "markdown"],
    ["<!doctype html><html></html>", "html"],
    ["<div>hi</div>", "html"],
    ["plain words", "text"],
    ["   ", "empty"],
  ])("%j → %s", (text, kind) => {
    expect(detectClipboard({ text }).kind).toBe(kind);
  });

  it("prefers a copied file over everything", () => {
    expect(detectClipboard({ file: "/tmp/a.PNG", text: "{}", hasImage: true })).toEqual({
      kind: "file",
      path: "/tmp/a.PNG",
      extension: "png",
    });
  });

  it("uses raw image data when there is no file", () => {
    expect(detectClipboard({ hasImage: true }).kind).toBe("image");
  });

  it("treats rich-text copies by their plain text, not as HTML", () => {
    expect(detectClipboard({ text: "Hello world", html: "<b>Hello</b> world" }).kind).toBe("text");
  });

  it("uses the HTML representation when there is no plain text", () => {
    expect(detectClipboard({ text: "", html: "<p>x</p>" })).toMatchObject({ kind: "html", content: "<p>x</p>" });
  });
});

describe("names and webloc", () => {
  const now = new Date(2026, 11, 2, 9, 5, 7);

  it("suggests names from content", () => {
    expect(suggestBaseName(detectClipboard({ text: "# My Notes: draft\n- a\n- b" }), now)).toBe("My Notes draft");
    expect(suggestBaseName(detectClipboard({ text: "https://www.example.com/x" }), now)).toBe("example.com");
    expect(suggestBaseName(detectClipboard({ text: "hello" }), now)).toBe("Clipboard 2026-12-02 at 09.05.07");
    expect(timestampName(now)).toBe("Clipboard 2026-12-02 at 09.05.07");
  });

  it("escapes URLs in webloc XML", () => {
    const xml = weblocContent("https://x.y/?a=1&b=<2>");
    expect(xml).toContain("<string>https://x.y/?a=1&amp;b=&lt;2&gt;</string>");
  });
});
