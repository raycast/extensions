import { describe, expect, it } from "vitest";
import { addHistoryEntry, parseHistory, removeHistoryEntry } from "../src/lib/history";
import { buildPrompt, stripCodeFence } from "../src/lib/ai";

describe("history", () => {
  it("puts the newest document first and drops an older copy of the same text", () => {
    let entries = addHistoryEntry([], "# One", "1", 100);
    entries = addHistoryEntry(entries, "# Two", "2", 200);
    entries = addHistoryEntry(entries, "# One", "3", 300);
    expect(entries.map((entry) => [entry.id, entry.title])).toEqual([
      ["3", "One"],
      ["2", "Two"],
    ]);
  });

  it("updates the entry of an editing session instead of adding a new version", () => {
    let entries = addHistoryEntry([], "# Draft", "session", 100);
    entries = addHistoryEntry(entries, "# Other", "other", 150);
    entries = addHistoryEntry(entries, "# Draft, edited", "session", 200);
    expect(entries.map((entry) => [entry.id, entry.title])).toEqual([
      ["session", "Draft, edited"],
      ["other", "Other"],
    ]);
  });

  it("keeps at most the limit", () => {
    let entries = addHistoryEntry([], "a", "a", 1, 2);
    entries = addHistoryEntry(entries, "b", "b", 2, 2);
    entries = addHistoryEntry(entries, "c", "c", 3, 2);
    expect(entries.map((entry) => entry.id)).toEqual(["c", "b"]);
  });

  it("removes an entry", () => {
    const entries = addHistoryEntry(addHistoryEntry([], "a", "a", 1), "b", "b", 2);
    expect(removeHistoryEntry(entries, "a").map((entry) => entry.id)).toEqual(["b"]);
  });

  it("ignores corrupted storage", () => {
    expect(parseHistory(undefined)).toEqual([]);
    expect(parseHistory("not json")).toEqual([]);
    expect(parseHistory('{"a":1}')).toEqual([]);
    expect(parseHistory('[{"id":"1","title":"t","markdown":"m","previewedAt":1},{"id":2}]')).toHaveLength(1);
  });
});

describe("AI helpers", () => {
  it("wraps the document and names the target language", () => {
    const prompt = buildPrompt("translate", "# Bonjour", "German");
    expect(prompt).toContain("into German");
    expect(prompt).toContain("<document>\n# Bonjour\n</document>");
  });

  it("removes a fence around the whole answer only", () => {
    expect(stripCodeFence("```markdown\n# Title\n\ntext\n```")).toBe("# Title\n\ntext");
    expect(stripCodeFence("  # Title\n\n```js\nx\n```\n")).toBe("# Title\n\n```js\nx\n```");
  });
});
