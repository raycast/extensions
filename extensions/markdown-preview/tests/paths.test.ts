import { describe, expect, it } from "vitest";
import { resolveRelativeUrls } from "../src/lib/paths";
import { exportFileName } from "../src/lib/render";

describe("resolveRelativeUrls", () => {
  const folder = "/Users/me/notes";

  it("points relative images and links at the file's folder", () => {
    expect(resolveRelativeUrls("![Diagram](./images/diagram.png)", folder)).toBe(
      "![Diagram](file:///Users/me/notes/images/diagram.png)",
    );
    expect(resolveRelativeUrls('[Spec](../spec.md "Spec")', folder)).toBe('[Spec](file:///Users/me/spec.md "Spec")');
    expect(resolveRelativeUrls("[ref]: img/a.png", folder)).toBe("[ref]: file:///Users/me/notes/img/a.png");
  });

  it("keeps web URLs, anchors and code blocks", () => {
    const markdown = "[Site](https://example.com) [Top](#top)\n```\n![x](./code.png)\n```";
    expect(resolveRelativeUrls(markdown, folder)).toBe(markdown);
  });

  it("keeps the fragment of a relative link", () => {
    expect(resolveRelativeUrls("[Part](other.md#intro)", folder)).toBe("[Part](file:///Users/me/notes/other.md#intro)");
  });
});

describe("exportFileName", () => {
  it("gives documents with the same title different files", () => {
    const first = exportFileName("Notes", "# Notes\n\nOne");
    const second = exportFileName("Notes", "# Notes\n\nTwo");
    expect(first).toMatch(/^notes-[0-9a-f]{8}\.html$/);
    expect(second).not.toBe(first);
    expect(exportFileName("Notes", "# Notes\n\nOne")).toBe(first);
  });
});
