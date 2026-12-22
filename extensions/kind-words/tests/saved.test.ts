import { describe, expect, it, vi } from "vitest";

vi.mock("@raycast/api", () => ({ LocalStorage: {}, showToast: vi.fn(), Toast: { Style: {} } }));

const { addSaved, newestFirst, putBack, sameSaved, savedMarkdown, savedText } = await import("../src/lib/saved");
const { customList, savedList, stringList } = await import("../src/lib/storage");
type SavedItem = import("../src/lib/storage").SavedItem;

const at = (day: number) => new Date(2026, 10, day, 12);

describe("saving", () => {
  it("puts a new item first and doesn't save the same compliment twice", () => {
    const once = addSaved([], { kind: "compliment", text: "You ask good questions.", sourceId: "c1" }, at(1));
    const twice = addSaved(once, { kind: "compliment", text: "You ask good questions.", sourceId: "c1" }, at(2));
    expect(twice).toHaveLength(1);
    const other = addSaved(twice, { kind: "compliment", text: "Your demos are clear.", sourceId: "c2" }, at(3));
    expect(other.map((s) => s.sourceId)).toEqual(["c2", "c1"]);
  });

  it("treats an edited compliment as the same saved item", () => {
    expect(
      sameSaved(
        { kind: "compliment", text: "old", sourceId: "custom-1" },
        { kind: "compliment", text: "new", sourceId: "custom-1" },
      ),
    ).toBe(true);
  });

  it("keeps notes with the same words for different people apart", () => {
    const list = addSaved([], { kind: "note", text: "Thanks for the review.", to: "Sam" });
    expect(addSaved(list, { kind: "note", text: "Thanks for the review.", to: "Lee" })).toHaveLength(2);
    expect(addSaved(list, { kind: "note", text: "Thanks for the review.", to: "Sam" })).toHaveLength(1);
  });

  it("saving the same question twice keeps one copy", () => {
    const question = { kind: "question" as const, text: "Who made your week easier?", sourceId: "p1" };
    expect(addSaved(addSaved([], question), question)).toHaveLength(1);
  });

  it("sorts newest first without changing the stored order", () => {
    const old: SavedItem = { id: "a", kind: "note", text: "a", savedAt: at(1).toISOString() };
    const recent: SavedItem = { id: "b", kind: "note", text: "b", savedAt: at(9).toISOString() };
    const stored = [old, recent];
    expect(newestFirst(stored).map((s) => s.id)).toEqual(["b", "a"]);
    expect(stored.map((s) => s.id)).toEqual(["a", "b"]);
  });
});

describe("undoing a removal", () => {
  const item: SavedItem = { id: "1", kind: "note", text: "Thanks.", savedAt: "2026-12-21T00:00:00.000Z" };

  it("puts the item back", () => {
    expect(putBack([], [item])).toEqual([item]);
  });

  it("skips an item that was saved again in the meantime", () => {
    const again = { ...item, id: "2" };
    expect(putBack([again], [item])).toEqual([again]);
  });
});

describe("what a saved item pastes and shows", () => {
  const reflection = {
    kind: "reflection" as const,
    text: "Dana walked me through the billing service.",
    question: "Who helped you this week?",
  };

  it("pastes a reflection with its question so it reads right in another app", () => {
    expect(savedText(reflection)).toBe("Who helped you this week?\n\nDana walked me through the billing service.");
  });

  it("pastes everything else as written", () => {
    expect(savedText({ kind: "note", text: "Sam, thanks." })).toBe("Sam, thanks.");
  });

  it("shows the user's words as typed, not as markdown", () => {
    const item: SavedItem = { id: "x", kind: "note", text: "# not a heading *or bold*", savedAt: at(1).toISOString() };
    expect(savedMarkdown(item)).toBe("\\# not a heading \\*or bold\\*");
    expect(savedMarkdown({ ...reflection, id: "r", savedAt: at(1).toISOString() })).toBe(
      "## Who helped you this week?\n\nDana walked me through the billing service\\.",
    );
  });
});

describe("reading stored values", () => {
  it("drops saved entries that don't have the fields a view needs", () => {
    const good: SavedItem = { id: "a", kind: "note", text: "Thanks.", savedAt: at(1).toISOString() };
    expect(savedList([{}, null, "x", { ...good, kind: "diary" }, { ...good, to: 3 }, good])).toEqual([good]);
    expect(savedList({})).toEqual([]);
  });

  it("drops custom compliments with an unknown tone or audience", () => {
    const good = {
      id: "c",
      text: "You ask good questions",
      tone: "warm",
      setting: "work",
      createdAt: "2026-12-21T00:00:00.000Z",
    };
    expect(customList([good, { ...good, tone: "specific-skill" }, { ...good, text: " " }])).toEqual([good]);
    expect(customList({})).toEqual([]);
  });

  it("keeps only strings in id lists", () => {
    expect(stringList(["a", 1, null, "b"])).toEqual(["a", "b"]);
    expect(stringList("a")).toEqual([]);
  });
});

describe("saved markdown", () => {
  it("keeps a Windows line break a single break", () => {
    expect(savedMarkdown({ id: "1", kind: "note", text: "Hello\r\nWorld", savedAt: "" })).toBe("Hello  \nWorld");
  });

  it("escapes literal entities and heading underlines", () => {
    const item: SavedItem = { id: "a", kind: "note", text: "&copy;\n===", savedAt: at(1).toISOString() };
    expect(savedMarkdown(item)).toBe("\\&copy;  \n\\=\\=\\=");
  });

  it("shows strikethrough marks and indented lines as typed", () => {
    const item: SavedItem = { id: "a", kind: "note", text: "~~not this~~\n    indented", savedAt: at(1).toISOString() };
    expect(savedMarkdown(item)).toBe("\\~\\~not this\\~\\~  \n\u00a0\u00a0\u00a0\u00a0indented");
  });
});
