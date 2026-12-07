import { describe, expect, it } from "vitest";
import { htmlDocument, markdownToHtml, slugify, titleFromMarkdown } from "../src/lib/render";

describe("markdownToHtml", () => {
  it("keeps single line breaks soft by default, like the CommonMark preview", () => {
    expect(markdownToHtml("a\nb")).not.toContain("<br>");
  });

  it("turns single line breaks into <br> with GitHub line breaks", () => {
    expect(markdownToHtml("a\nb", { githubLineBreaks: true })).toContain("<br>");
  });

  it("renders GitHub Flavored Markdown tables and strikethrough", () => {
    const html = markdownToHtml("| a | b |\n| - | - |\n| 1 | 2 |\n\n~~gone~~");
    expect(html).toContain("<table>");
    expect(html).toContain("<del>gone</del>");
  });

  it("keeps raw HTML unless sanitizing", () => {
    const markdown = '<script>alert(1)</script>\n\n<a href="javascript:alert(1)" onclick="x()">link</a>';
    expect(markdownToHtml(markdown)).toContain("<script>");

    const safe = markdownToHtml(markdown, { sanitize: true });
    expect(safe).not.toContain("<script>");
    expect(safe).not.toContain("onclick");
    expect(safe).not.toContain("javascript:");
    expect(safe).toContain("link");
  });

  it("keeps images, task lists and code classes when sanitizing", () => {
    const safe = markdownToHtml("![logo](https://example.com/a.png)\n\n- [x] done\n\n```ts\nconst a = 1;\n```", {
      sanitize: true,
    });
    expect(safe).toContain('<img src="https://example.com/a.png" alt="logo"');
    expect(safe).toContain('type="checkbox"');
    expect(safe).toContain('class="language-ts"');
  });
});

describe("titleFromMarkdown", () => {
  it("uses the first heading", () => {
    expect(titleFromMarkdown("intro\n\n## **Release** notes\n# Later")).toBe("Release notes");
  });

  it("falls back to the first line without list markers or links", () => {
    expect(titleFromMarkdown("\n- [Docs](https://x.y) and `code`")).toBe("Docs and code");
  });

  it("truncates long titles and handles empty documents", () => {
    expect(titleFromMarkdown("# " + "a".repeat(100))).toHaveLength(60);
    expect(titleFromMarkdown("   \n")).toBe("Untitled");
  });
});

describe("htmlDocument", () => {
  it("escapes the title and wraps the body", () => {
    const doc = htmlDocument('<b>"Notes"</b>', "<p>hi</p>");
    expect(doc).toContain("<title>&lt;b&gt;&quot;Notes&quot;&lt;/b&gt;</title>");
    expect(doc).toContain("<p>hi</p>");
    expect(doc.startsWith("<!DOCTYPE html>")).toBe(true);
  });
});

describe("slugify", () => {
  it("produces a safe file name", () => {
    expect(slugify("Été : Notes / 2026!")).toBe("ete-notes-2026");
    expect(slugify("***")).toBe("document");
  });
});
