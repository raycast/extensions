import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const ITEM = join(ROOT, "src", "components", "ArticleListItem.tsx");
const source = () => readFileSync(ITEM, "utf8");

// Actions removed 2026-08-06 because they could not do what they promised.
// See context.md backlog item 4 before reinstating any of them. Read Article
// came back on 2026-12-12, when article pages could be read again.
const REMOVED = ["View Summary", "Summarize", "Copy Summary"];

describe("action panel", () => {
  it("ships no action that cannot do what it promises", () => {
    const present = REMOVED.filter((title) =>
      source().includes(`title="${title}"`),
    );
    expect(present).toEqual([]);
  });

  it("keeps the actions that work", () => {
    const text = source();
    for (const title of [
      "Open in Browser",
      "Read Article",
      "Copy URL",
      "Copy Title",
      "Refresh",
    ]) {
      expect(text).toContain(`title="${title}"`);
    }
  });

  it("drops the unreachable savedSummary prop", () => {
    expect(source()).not.toContain("savedSummary");
  });
});

describe("shortcuts", () => {
  it("names the keys for macOS and Windows in every component", () => {
    // Raycast can't tell what a bare "cmd" means on Windows.
    const folder = join(ROOT, "src", "components");
    const bare = readdirSync(folder).filter((file) =>
      /shortcut=\{\{\s*modifiers/.test(
        readFileSync(join(folder, file), "utf8"),
      ),
    );
    expect(bare).toEqual([]);
  });
});
