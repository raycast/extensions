// What View Notes lists: search, tag filter, sort order and sections.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { format } from "date-fns";
import {
  DATE_FORMAT,
  detailMarkdown,
  filterNotes,
  fullNoteMarkdown,
  groupNotes,
  searchWords,
  sortNotes,
} from "../src/lib/listing";
import type { Note, Tag } from "../src/lib/types";
import { notes as legacyNotes } from "./fixtures/legacy-input";

const note = (title: string, extra: Partial<Note> = {}): Note => ({
  id: `id-${title}`,
  title,
  body: "",
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: "2026-05-08T01:02:03.000Z",
  ...extra,
});

const titles = (notes: Note[]): string[] => notes.map((item) => item.title);

describe("searching", () => {
  const groceries = note("Groceries", { body: "Milk and eggs\nfor the weekend", tags: ["home"] });
  const standup = note("Standup", { body: "Talked about the release", tags: ["work", "weekly"], icon: "Calendar" });
  const reading = note("Reading list", { body: "", summary: "Books about typography", icon: "Document" });
  const all = [groceries, standup, reading];
  const found = (text: string, tag = "") => titles(filterNotes(all, text, tag));

  test("no search text lists everything", () => {
    assert.deepEqual(found(""), ["Groceries", "Standup", "Reading list"]);
    assert.deepEqual(found("   "), ["Groceries", "Standup", "Reading list"]);
  });

  test("a note is found by its title, text, tags or AI summary, whatever the capitals", () => {
    assert.deepEqual(found("grocer"), ["Groceries"]);
    assert.deepEqual(found("RELEASE"), ["Standup"]);
    assert.deepEqual(found("weekly"), ["Standup"]);
    assert.deepEqual(found("typography"), ["Reading list"]);
    assert.deepEqual(found("week"), ["Groceries", "Standup"]);
  });

  test("every word has to be there, in any order and in any of those places", () => {
    assert.deepEqual(found("eggs milk"), ["Groceries"]);
    assert.deepEqual(found("standup work release"), ["Standup"]);
    assert.deepEqual(found("milk release"), []);
    assert.deepEqual(searchWords("  Eggs \t MILK "), ["eggs", "milk"]);
  });

  test("icon names and dates are not searched", () => {
    assert.deepEqual(found("document"), []);
    assert.deepEqual(found("calendar"), []);
    assert.deepEqual(found("2026"), []);
    // Every stored date ends in a Z, which used to make that one letter match every note
    assert.deepEqual(found("z"), []);
  });

  test("the tag filter and the search text narrow the list together", () => {
    assert.deepEqual(found("", "work"), ["Standup"]);
    assert.deepEqual(found("week", "home"), ["Groceries"]);
    assert.deepEqual(found("week", "missing"), []);
  });

  test("whatever the published search found in a title, text, tag or summary is still found", () => {
    // The published rule: the whole search text has to be inside one field
    const publishedMatch = (fields: (string | string[])[], text: string): boolean => {
      const wanted = text.trim().toLowerCase();
      return fields.some((value) =>
        typeof value === "string"
          ? value.trim().toLowerCase().includes(wanted)
          : value.some((item) => item.trim().toLowerCase().includes(wanted)),
      );
    };
    const stored = legacyNotes.map((legacy, index) => ({ ...legacy, id: `legacy-${index}` }));
    const searches = [
      "milk",
      "- eggs",
      "Meeting Notes: Q3",
      "q3",
      "line one\nline two",
      "  spaced",
      "日本",
      "本文",
      "🎉 &",
    ];
    searches.push("short", "Heading inside", "new year", "X", "a, b", "starts after", "Agenda", "second", "IDEA");
    let checked = 0;
    for (const text of searches) {
      for (const candidate of stored) {
        if (publishedMatch([candidate.title, candidate.body, candidate.summary ?? "", candidate.tags], text)) {
          assert.deepEqual(titles(filterNotes([candidate], text, "")), [candidate.title], `"${text}"`);
          checked++;
        }
      }
    }
    assert.ok(checked >= searches.length);
  });
});

describe("sorting", () => {
  const first = note("banana", { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" });
  const second = note("Apple pie", { createdAt: "2026-02-01T00:00:00.000Z", updatedAt: "2026-01-15T00:00:00.000Z" });
  const third = note("cherry", { createdAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" });
  const stored = [first, second, third];

  test("newest first by creation or by update", () => {
    assert.deepEqual(titles(sortNotes(stored, "created")), ["cherry", "Apple pie", "banana"]);
    assert.deepEqual(titles(sortNotes(stored, "updated")), ["banana", "cherry", "Apple pie"]);
  });

  test("alphabetically by the name the title gives", () => {
    assert.deepEqual(titles(sortNotes(stored, "alphabetical")), ["Apple pie", "banana", "cherry"]);
  });

  test("sorting by tags keeps the stored order, and no sort changes the list it was given", () => {
    assert.deepEqual(titles(sortNotes(stored, "tags")), ["banana", "Apple pie", "cherry"]);
    assert.deepEqual(titles(stored), ["banana", "Apple pie", "cherry"]);
  });

  test("notes with the same time keep their order", () => {
    const same = [note("one"), note("two"), note("three")];
    assert.deepEqual(titles(sortNotes(same, "updated")), ["one", "two", "three"]);
    assert.deepEqual(titles(sortNotes(same, "created")), ["one", "two", "three"]);
  });
});

describe("sections", () => {
  const tags: Tag[] = [
    { name: "work", color: "red" },
    { name: "home", color: "blue" },
    { name: "unused", color: "green" },
  ];
  const draft = note("Draft", { is_draft: true, tags: ["work"] });
  const both = note("Both", { tags: ["home", "work"] });
  const home = note("Home", { tags: ["home"] });
  const plain = note("Plain");
  const imported = note("Imported", { tags: ["from-a-file"] });
  const all = [draft, both, home, plain, imported];
  const shape = (sort: Parameters<typeof groupNotes>[2], notes = all) =>
    groupNotes(notes, tags, sort).map((section) => [section.title, section.subtitle, titles(section.notes)]);

  test("drafts come first, then everything else under the sort order", () => {
    assert.deepEqual(shape("updated"), [
      ["Drafts", "1 note", ["Draft"]],
      ["Sorting by Updated At", "4", ["Both", "Home", "Plain", "Imported"]],
    ]);
    assert.deepEqual(shape("created")[1][0], "Sorting by Created At");
    assert.deepEqual(shape("alphabetical")[1][0], "Sorting Alphabetically");
    assert.deepEqual(shape("updated", [draft, { ...draft, id: "second", title: "Second" }])[0][1], "2 notes");
  });

  test("sorted by tags, a note is listed under each of its tags, in the order of the tag list", () => {
    assert.deepEqual(shape("tags"), [
      ["Drafts", "1 note", ["Draft"]],
      ["work", "1", ["Both"]],
      ["home", "2", ["Both", "Home"]],
      ["Other Tags", "1", ["Imported"]],
      ["No Tags", "1", ["Plain"]],
    ]);
  });

  test("pinned notes come first, whatever else they are, and are listed once", () => {
    const pinnedDraft = note("Pinned draft", { is_draft: true, pinned: true });
    const pinnedBoth = note("Pinned both", { tags: ["home", "work"], pinned: true });
    const withPins = [draft, pinnedBoth, both, home, pinnedDraft, plain, imported];

    assert.deepEqual(shape("updated", withPins), [
      ["Pinned", "2", ["Pinned both", "Pinned draft"]],
      ["Drafts", "1 note", ["Draft"]],
      ["Sorting by Updated At", "4", ["Both", "Home", "Plain", "Imported"]],
    ]);
    assert.deepEqual(shape("tags", withPins), [
      ["Pinned", "2", ["Pinned both", "Pinned draft"]],
      ["Drafts", "1 note", ["Draft"]],
      ["work", "1", ["Both"]],
      ["home", "2", ["Both", "Home"]],
      ["Other Tags", "1", ["Imported"]],
      ["No Tags", "1", ["Plain"]],
    ]);
    for (const sort of ["updated", "created", "alphabetical", "tags"] as const) {
      const listed = groupNotes(withPins, tags, sort).flatMap((section) => titles(section.notes));
      assert.equal(listed.filter((title) => title.startsWith("Pinned")).length, 2, sort);
      assert.deepEqual([...new Set(listed)].sort(), titles(withPins).sort(), sort);
    }
  });

  test("without a pinned note the list is what it was before there were pins", () => {
    assert.equal(
      groupNotes(all, tags, "updated").some((section) => section.key === "pinned"),
      false,
    );
    // Only `true` is a pin
    const odd = { ...plain, pinned: false };
    assert.deepEqual(shape("updated", [odd]), [["Sorting by Updated At", "1", ["Plain"]]]);
  });

  test("a note whose tags are all missing from the tag list is still listed", () => {
    const listed = new Set(groupNotes(all, tags, "tags").flatMap((section) => titles(section.notes)));
    assert.deepEqual([...listed].sort(), titles(all).sort());
  });

  test("sections without notes are left out, and their keys are unique", () => {
    assert.deepEqual(shape("updated", []), []);
    assert.deepEqual(shape("tags", [plain]), [["No Tags", "1", ["Plain"]]]);
    const keys = groupNotes(all, [...tags, { name: "work", color: "pink" }], "tags").map((section) => section.key);
    assert.equal(new Set(keys).size, keys.length);
  });
});

describe("what is shown of a note", () => {
  const plain = note("Groceries", { body: "Milk and eggs" });
  const summarized = note("Standup", { body: "Talked about the release", summary: "Release talk" });

  test("next to the list: the text, below the AI summary if there is one, as before", () => {
    assert.equal(detailMarkdown(plain), "Milk and eggs");
    assert.equal(detailMarkdown(summarized), "\n### AI Summary\n\nRelease talk\n\n---\n\nTalked about the release\n");
    assert.equal(detailMarkdown(note("Empty")), "");
  });

  test("on a screen of its own: the same, below the title", () => {
    assert.equal(fullNoteMarkdown(plain), "# Groceries\n\nMilk and eggs");
    assert.equal(
      fullNoteMarkdown(summarized),
      "# Standup\n\n### AI Summary\n\nRelease talk\n\n---\n\nTalked about the release\n",
    );
    assert.equal(fullNoteMarkdown(note("Empty")), "# Empty\n\n");
  });

  test("a text that opens with the title as its heading is not given a second one", () => {
    const titled = note("Groceries", { body: "# Groceries\n\nMilk and eggs" });
    assert.equal(fullNoteMarkdown(titled), "# Groceries\n\nMilk and eggs");
    // Another heading, or a summary above it, and the title is needed
    assert.equal(fullNoteMarkdown({ ...titled, title: "Shopping" }), "# Shopping\n\n# Groceries\n\nMilk and eggs");
    assert.match(fullNoteMarkdown({ ...titled, summary: "Food" }), /^# Groceries\n\n### AI Summary\n\nFood\n/);
  });

  test("dates are written the way the list always wrote them", () => {
    assert.equal(format(new Date(2026, 4, 7, 9, 5), DATE_FORMAT), "May 7, 2026 @ 09:05");
  });
});
