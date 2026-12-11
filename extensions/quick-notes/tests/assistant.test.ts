// What Raycast AI can find, read and change: the plain functions behind the tools.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  appendToNote,
  clipForConfirmation,
  createNote,
  findNote,
  infoOf,
  INLINE_MENTION_LENGTH,
  listTags,
  MAX_BODY_LENGTH,
  MAX_MENTIONS,
  MAX_RESULTS,
  mentionItems,
  noteUri,
  onlyTags,
  parseNoteUri,
  planAppend,
  planUpdate,
  readMention,
  readNote,
  removeNote,
  renderNote,
  searchNotes,
  ToolError,
  updateNote,
} from "../src/lib/assistant";
import type { WriteContext } from "../src/lib/assistant";
import type { Collection } from "../src/lib/edits";
import type { Note, Tag } from "../src/lib/types";

const note = (title: string, extra: Partial<Note> = {}): Note => ({
  id: `id-${title}`,
  title,
  body: `Body of ${title}`,
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: "2026-05-08T01:02:03.000Z",
  ...extra,
});

const tag = (name: string, color = "red"): Tag => ({ name, color });

const collection = (notes: Note[], tags: Tag[] = []): Collection => ({ notes, tags });

const NOW = "2026-06-01T12:00:00.000Z";
const context = (): WriteContext => {
  let made = 0;
  return { now: new Date(NOW), newId: () => `new-${++made}`, tagColor: () => "blue" };
};

/** Asserts that `fn` is refused with a message for the AI that contains `text`. */
const refused = (fn: () => unknown, text: string | RegExp): void => {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${String(error)}`);
    assert.match(
      error.message,
      typeof text === "string" ? new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : text,
    );
    return true;
  });
};

const titlesOf = (result: { notes: { title: string }[] }): string[] => result.notes.map((found) => found.title);

describe("what the AI is told about a note", () => {
  test("times are local, with their offset", () => {
    assert.deepEqual(infoOf(note("Alpha", { tags: ["work"], is_draft: true })), {
      id: "id-Alpha",
      title: "Alpha",
      tags: ["work"],
      isDraft: true,
      createdAt: "2026-05-07T10:00:00-07:00",
      updatedAt: "2026-05-07T18:02:03-07:00",
    });
  });

  test("a time that is not one is passed on as it is stored", () => {
    assert.equal(infoOf(note("Alpha", { createdAt: "some day" })).createdAt, "some day");
  });
});

describe("finding the note that is meant", () => {
  const data = collection([note("Alpha"), note("Beta"), note("beta", { id: "second-beta" }), note("Gamma Ray")]);

  test("by its id", () => {
    assert.equal(findNote(data, "id-Beta").title, "Beta");
    assert.equal(findNote(data, "  id-Beta  ").title, "Beta");
  });

  test("by the address of a mentioned note", () => {
    assert.equal(findNote(data, noteUri("id-Gamma Ray")).title, "Gamma Ray");
  });

  test("by its exact title, when the AI skipped the search", () => {
    assert.equal(findNote(data, "Alpha").id, "id-Alpha");
    assert.equal(findNote(data, "Beta").id, "id-Beta");
    assert.equal(findNote(data, "beta").id, "second-beta");
    assert.equal(findNote(data, "gamma ray").id, "id-Gamma Ray");
  });

  test("a title that several notes have is not guessed at", () => {
    refused(() => findNote(data, "BETA"), '2 notes are called "BETA"');
    const twins = collection([note("Twin", { id: "one" }), note("Twin", { id: "two" })]);
    refused(() => findNote(twins, "Twin"), "pass the id of the one that is meant");
  });

  test("an id nothing has, or none at all, sends the AI to the search", () => {
    refused(() => findNote(data, "nothing-like-it"), 'There is no note with the id "nothing-like-it"');
    refused(() => findNote(data, "nothing-like-it"), "search-notes");
    refused(() => findNote(data, ""), "No note id was given");
    refused(() => findNote(data, undefined), "No note id was given");
  });
});

describe("searching", () => {
  test("without words, every note is listed, the one changed last first", () => {
    const data = collection([
      note("Old", { updatedAt: "2026-01-01T00:00:00.000Z" }),
      note("New", { updatedAt: "2026-03-01T00:00:00.000Z" }),
      note("Middle", { updatedAt: "2026-02-01T00:00:00.000Z" }),
    ]);
    const result = searchNotes(data, {});
    assert.equal(result.total, 3);
    assert.deepEqual(titlesOf(result), ["New", "Middle", "Old"]);
    assert.equal(result.remark, undefined);
  });

  test("a result carries the id, the tags, the dates and an excerpt", () => {
    const data = collection([note("Alpha", { tags: ["work"], body: "First line\n\nSecond   line" })]);
    assert.deepEqual(searchNotes(data, { query: "alpha" }).notes, [
      {
        id: "id-Alpha",
        title: "Alpha",
        tags: ["work"],
        isDraft: false,
        createdAt: "2026-05-07T10:00:00-07:00",
        updatedAt: "2026-05-07T18:02:03-07:00",
        excerpt: "First line Second line",
      },
    ]);
  });

  test("every word has to be in the note, in any order and whatever the capitals", () => {
    const data = collection([
      note("Trip", { body: "Flights to Lisbon are booked" }),
      note("Other trip", { body: "Flights to Porto" }),
    ]);
    assert.deepEqual(titlesOf(searchNotes(data, { query: "LISBON flights" })), ["Trip"]);
    assert.deepEqual(titlesOf(searchNotes(data, { query: "  flights  " })).sort(), ["Other trip", "Trip"]);
  });

  test("tags and the AI summary are searched as well, like in the list", () => {
    const data = collection([
      note("Alpha", { tags: ["recipes"] }),
      note("Beta", { summary: "About sourdough" }),
      note("Gamma"),
    ]);
    assert.deepEqual(titlesOf(searchNotes(data, { query: "recipes" })), ["Alpha"]);
    assert.deepEqual(titlesOf(searchNotes(data, { query: "sourdough" })), ["Beta"]);
  });

  test("a note with the word in its title comes before a newer note that only mentions it", () => {
    const data = collection([
      note("Groceries", { body: "milk", updatedAt: "2026-01-01T00:00:00.000Z" }),
      note("Weekend", { body: "buy groceries", updatedAt: "2026-03-01T00:00:00.000Z" }),
      note("Groceries for the party", { body: "cake", updatedAt: "2026-02-01T00:00:00.000Z" }),
    ]);
    assert.deepEqual(titlesOf(searchNotes(data, { query: "groceries" })), [
      "Groceries for the party",
      "Groceries",
      "Weekend",
    ]);
  });

  test("when no note has every word, the notes with some of them are listed and the AI is told", () => {
    const data = collection([
      note("Hotel", { body: "the hotel in Alfama" }),
      note("Trip", { body: "flights to lisbon" }),
      note("Unrelated", { body: "nothing" }),
    ]);
    const result = searchNotes(data, { query: "lisbon flights hotel" });
    assert.equal(result.total, 2);
    assert.deepEqual(titlesOf(result), ["Trip", "Hotel"]);
    assert.equal(result.remark, "No note has all of these words. These notes have some of them.");
  });

  test("a single word that is nowhere finds nothing, without a remark", () => {
    assert.deepEqual(searchNotes(collection([note("Alpha")]), { query: "zebra" }), { total: 0, notes: [] });
    assert.deepEqual(searchNotes(collection([note("Alpha")]), { query: "zebra crossing" }), { total: 0, notes: [] });
  });

  test("a tag narrows the list, whatever its capitals and with or without a #", () => {
    const data = collection(
      [note("Alpha", { tags: ["Work"] }), note("Beta", { tags: ["work", "home"] }), note("Gamma", { tags: ["home"] })],
      [tag("Work"), tag("home")],
    );
    assert.deepEqual(titlesOf(searchNotes(data, { tag: "work" })).sort(), ["Alpha", "Beta"]);
    assert.deepEqual(titlesOf(searchNotes(data, { tag: "#WORK" })).sort(), ["Alpha", "Beta"]);
    assert.deepEqual(titlesOf(searchNotes(data, { tag: " home " })).sort(), ["Beta", "Gamma"]);
    assert.deepEqual(titlesOf(searchNotes(data, { tag: "home", query: "beta" })), ["Beta"]);
  });

  test("a tag that is only on notes, not in the tag list, works too", () => {
    const data = collection([note("Alpha", { tags: ["imported"] })]);
    assert.deepEqual(titlesOf(searchNotes(data, { tag: "Imported" })), ["Alpha"]);
  });

  test("a tag that does not exist finds nothing and says so", () => {
    const data = collection([note("Alpha", { tags: ["work"] })], [tag("work")]);
    assert.deepEqual(searchNotes(data, { tag: "wrok" }), {
      total: 0,
      notes: [],
      remark: 'There is no tag "wrok". Use list-tags to see the tags that exist.',
    });
  });

  test("the list stops at twenty notes and says how many there are", () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      note(`Note ${i}`, { updatedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }),
    );
    const result = searchNotes(collection(many), { query: "note" });
    assert.equal(result.total, 25);
    assert.equal(result.notes.length, MAX_RESULTS);
    assert.equal(result.notes[0].title, "Note 24");
    assert.equal(
      result.remark,
      "Only 20 of the 25 matching notes are listed. Search with more specific words or a tag to find the others.",
    );
  });

  test("what the AI sends is not always text", () => {
    const data = collection([note("Alpha"), note("Note 42")]);
    const odd = { query: 42, tag: null } as unknown as { query: string; tag: string };
    assert.deepEqual(titlesOf(searchNotes(data, odd)), ["Note 42"]);
  });

  describe("the excerpt", () => {
    const filler = (words: number, word = "lorem") => Array.from({ length: words }, () => word).join(" ");

    test("is the beginning of the text when the words are only in the title", () => {
      const data = collection([note("Alpha", { body: `Start here. ${filler(80)}` })]);
      const [found] = searchNotes(data, { query: "alpha" }).notes;
      assert.ok(found.excerpt.startsWith("Start here. lorem"));
      assert.ok(found.excerpt.endsWith("…"));
      assert.ok(found.excerpt.length <= 241, `${found.excerpt.length} characters`);
    });

    test("is taken from around the first word that was searched for", () => {
      const data = collection([note("Alpha", { body: `${filler(100)} the needle is here ${filler(100, "ipsum")}` })]);
      const [found] = searchNotes(data, { query: "needle" }).notes;
      assert.ok(found.excerpt.startsWith("…lorem"), found.excerpt);
      assert.ok(found.excerpt.includes("the needle is here ipsum"), found.excerpt);
      assert.ok(found.excerpt.endsWith("…"), found.excerpt);
      assert.ok(found.excerpt.length <= 242, `${found.excerpt.length} characters`);
    });

    test("never cuts an emoji in half", () => {
      // The cut would fall between the two halves of the 120th emoji
      const data = collection([note("Alpha", { body: `a${"🙂".repeat(300)}` })]);
      const [found] = searchNotes(data, { query: "alpha" }).notes;
      assert.equal(found.excerpt, `a${"🙂".repeat(119)}…`);
    });

    test("is empty for a note without text", () => {
      assert.equal(searchNotes(collection([note("Alpha", { body: "" })]), {}).notes[0].excerpt, "");
    });
  });
});

describe("reading a note", () => {
  test("gives the whole text", () => {
    const data = collection([note("Alpha", { body: "# Heading\n\n- one\n- two\n", tags: ["work"] })]);
    assert.deepEqual(readNote(data, "id-Alpha"), {
      id: "id-Alpha",
      title: "Alpha",
      tags: ["work"],
      isDraft: false,
      createdAt: "2026-05-07T10:00:00-07:00",
      updatedAt: "2026-05-07T18:02:03-07:00",
      body: "# Heading\n\n- one\n- two\n",
    });
  });

  test("a very long note is cut, and the AI is told that it did not get all of it", () => {
    const data = collection([note("Long", { body: "x".repeat(MAX_BODY_LENGTH + 5) })]);
    const read = readNote(data, "id-Long");
    assert.equal(read.body.length, MAX_BODY_LENGTH);
    assert.equal(
      read.remark,
      "This note has 100005 characters; only the first 100000 are given here. Its text cannot be replaced with update-note.",
    );
  });

  test("a note that is not there is refused", () => {
    refused(() => readNote(collection([]), "id-Alpha"), "There is no note with the id");
  });
});

describe("listing the tags", () => {
  test("counts the notes of each tag, in the order of the tag list, then the tags that are only on notes", () => {
    const data = collection(
      [
        note("Alpha", { tags: ["work", "home"] }),
        note("Beta", { tags: ["work", "imported"] }),
        note("Gamma"),
        note("Delta", { tags: [] }),
      ],
      [tag("home"), tag("unused"), tag("work")],
    );
    assert.deepEqual(listTags(data), {
      tags: [
        { name: "home", notes: 1 },
        { name: "unused", notes: 0 },
        { name: "work", notes: 2 },
        { name: "imported", notes: 1 },
      ],
      untagged: 2,
    });
  });

  test("a tag that is twice on one note counts once", () => {
    assert.deepEqual(listTags(collection([note("Alpha", { tags: ["a", "a"] })])).tags, [{ name: "a", notes: 1 }]);
  });
});

describe("creating a note", () => {
  test("adds a note with the default icon that is not a draft", () => {
    const data = collection([note("Alpha")]);
    const created = createNote(data, { title: "Beta", body: "Some text", tags: [] }, context());

    assert.deepEqual(created, {
      note: {
        id: "new-1",
        title: "Beta",
        tags: [],
        isDraft: false,
        createdAt: "2026-06-01T05:00:00-07:00",
        updatedAt: "2026-06-01T05:00:00-07:00",
      },
    });
    assert.deepEqual(data.notes[1], {
      id: "new-1",
      title: "Beta",
      icon: "Document",
      body: "Some text",
      tags: [],
      is_draft: false,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  test("the title is put on one line; the text loses blank lines in front and white space at the end", () => {
    const data = collection([]);
    createNote(data, { title: "  Shopping \n list\t", body: "\n  \n- milk\n- eggs  \n\n" }, context());
    assert.equal(data.notes[0].title, "Shopping list");
    assert.equal(data.notes[0].body, "- milk\n- eggs");
  });

  test("a note can be created without text", () => {
    const data = collection([]);
    createNote(data, { title: "Empty" }, context());
    assert.equal(data.notes[0].body, "");
  });

  test("a title is needed, and it has to fit the note form", () => {
    const data = collection([]);
    refused(() => createNote(data, { title: "   " }, context()), "A note needs a title");
    refused(
      () => createNote(data, { title: "x".repeat(101) }, context()),
      "at most 100 characters long and this one has 101",
    );
    assert.deepEqual(data.notes, []);
    createNote(data, { title: "x".repeat(100) }, context());
    assert.equal(data.notes.length, 1);
  });

  test("a title another note has gets a number, and the AI is told the title that was used", () => {
    const data = collection([note("Alpha"), note("Alpha (1)")]);
    const created = createNote(data, { title: "Alpha" }, context());
    assert.equal(created.note.title, "Alpha (2)");
    assert.equal(created.remark, 'A note called "Alpha" exists already, so this one is called "Alpha (2)".');
    assert.equal(data.notes[2].title, "Alpha (2)");
  });

  test("the number never makes the title longer than the note form allows", () => {
    const long = "y".repeat(100);
    const data = collection([note(long), note(`${"y".repeat(96)} (1)`)]);
    const created = createNote(data, { title: long }, context());
    assert.equal(created.note.title, `${"y".repeat(96)} (2)`);
    assert.equal(created.note.title.length, 100);
  });

  test("tags are spelled as they exist; new ones are added to the tag list", () => {
    const data = collection([note("Alpha", { tags: ["Imported"] })], [tag("Work"), tag("home")]);
    const created = createNote(
      data,
      { title: "Beta", tags: ["work", "#HOME", "imported", " new  tag ", "WORK", "#ideas", "", "#"] },
      context(),
    );
    assert.deepEqual(created.note.tags, ["Work", "home", "Imported", "new tag", "ideas"]);
    assert.deepEqual(data.tags, [
      tag("Work"),
      tag("home"),
      tag("Imported", "blue"),
      tag("new tag", "blue"),
      tag("ideas", "blue"),
    ]);
  });

  test("a tag that really starts with # is found as it is", () => {
    const data = collection([], [tag("#inbox")]);
    assert.deepEqual(createNote(data, { title: "Alpha", tags: ["#inbox"] }, context()).note.tags, ["#inbox"]);
  });

  test("a tag that is too long is refused before anything is added", () => {
    const data = collection([]);
    refused(() => createNote(data, { title: "Alpha", tags: ["t".repeat(101)] }, context()), "A tag can be at most 100");
    assert.deepEqual(data, { notes: [], tags: [] });
  });

  test("tags that are not a list are still understood", () => {
    const data = collection([]);
    const odd = { title: "Alpha", tags: "work" } as unknown as { title: string; tags: string[] };
    assert.deepEqual(createNote(data, odd, context()).note.tags, ["work"]);
    const odder = { title: "Beta", tags: [1, "home", null] } as unknown as { title: string; tags: string[] };
    assert.deepEqual(createNote(data, odder, context()).note.tags, ["home"]);
  });
});

describe("adding text to a note", () => {
  const appended = (body: string, text: string): string => {
    const data = collection([note("Alpha", { body })]);
    appendToNote(data, { id: "id-Alpha", text }, context());
    return data.notes[0].body;
  };

  test("the text goes behind what is there, after a blank line", () => {
    assert.equal(appended("First paragraph.", "Second paragraph."), "First paragraph.\n\nSecond paragraph.");
    assert.equal(
      appended("First paragraph.\n\n\n", "\n\nSecond paragraph.\n"),
      "First paragraph.\n\nSecond paragraph.",
    );
  });

  test("a list is carried on without a gap", () => {
    assert.equal(appended("Shopping:\n\n- milk\n- eggs\n", "- bread"), "Shopping:\n\n- milk\n- eggs\n- bread");
    assert.equal(appended("1. one\n2. two", "3. three\n4. four"), "1. one\n2. two\n3. three\n4. four");
    assert.equal(appended("- [x] done", "- [ ] to do"), "- [x] done\n- [ ] to do");
    assert.equal(appended("* one", "+ two"), "* one\n+ two");
  });

  test("a table is carried on without a gap", () => {
    assert.equal(
      appended("| a | b |\n| - | - |\n| 1 | 2 |", "| 3 | 4 |"),
      "| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |",
    );
  });

  test("a list after a paragraph, or a paragraph after a list, starts after a blank line", () => {
    assert.equal(appended("Some text", "- item"), "Some text\n\n- item");
    assert.equal(appended("- item", "Some text"), "- item\n\nSome text");
    assert.equal(appended("- item", "| a | b |"), "- item\n\n| a | b |");
  });

  test("a note without text just gets the text", () => {
    assert.equal(appended("", "Hello"), "Hello");
    assert.equal(appended("  \n\n", "Hello"), "Hello");
  });

  test("the note counts as changed now; everything else stays", () => {
    const data = collection([note("Alpha", { tags: ["work"], is_draft: true, summary: "Old summary" })]);
    const written = appendToNote(data, { id: "id-Alpha", text: "More" }, context());
    assert.deepEqual(data.notes[0], {
      ...note("Alpha", { tags: ["work"], is_draft: true, summary: "Old summary" }),
      body: "Body of Alpha\n\nMore",
      updatedAt: NOW,
    });
    assert.equal(written.note.updatedAt, "2026-06-01T05:00:00-07:00");
  });

  test("nothing to add, or no note to add it to, is refused and changes nothing", () => {
    const data = collection([note("Alpha")]);
    refused(() => appendToNote(data, { id: "id-Alpha", text: " \n " }, context()), "There is no text to add");
    refused(() => appendToNote(data, { id: "id-Beta", text: "More" }, context()), "There is no note with the id");
    assert.deepEqual(data.notes, [note("Alpha")]);
  });

  test("the plan names the note that is meant and the text as it will be added", () => {
    const data = collection([note("Alpha")]);
    const plan = planAppend(data, { id: "alpha", text: "\n\nMore  \n" });
    assert.equal(plan.note, data.notes[0]);
    assert.equal(plan.text, "More");
    assert.deepEqual(data.notes, [note("Alpha")], "planning changes nothing");
  });
});

describe("changing a note", () => {
  test("only what is passed changes", () => {
    const data = collection([note("Alpha", { tags: ["work"], icon: "Star", summary: "A summary" })]);
    const updated = updateNote(data, { id: "id-Alpha", title: "Alpha 2" }, context());
    assert.deepEqual(updated.changed, ["title"]);
    assert.equal(updated.remark, undefined);
    assert.deepEqual(data.notes[0], {
      ...note("Alpha", { tags: ["work"], icon: "Star", summary: "A summary" }),
      title: "Alpha 2",
      updatedAt: NOW,
    });
  });

  test("the text is replaced as a whole", () => {
    const data = collection([note("Alpha")]);
    const updated = updateNote(data, { id: "id-Alpha", body: "\nAll new\n" }, context());
    assert.deepEqual(updated.changed, ["text"]);
    assert.equal(data.notes[0].body, "All new");
    assert.equal(data.notes[0].updatedAt, NOW);
  });

  test("an empty title or text means: leave it. A note is never emptied this way", () => {
    const data = collection([note("Alpha")]);
    const updated = updateNote(data, { id: "id-Alpha", title: " ", body: "\n\n" }, context());
    assert.deepEqual(updated.changed, []);
    assert.equal(updated.remark, "Nothing was changed: the note is like this already.");
    assert.deepEqual(data.notes, [note("Alpha")]);
  });

  test("the same title and text change nothing, not even the time of the last change", () => {
    const data = collection([note("Alpha", { body: "Text\n" })]);
    const updated = updateNote(data, { id: "id-Alpha", title: "Alpha", body: "Text" }, context());
    assert.deepEqual(updated.changed, []);
    assert.deepEqual(data.notes, [note("Alpha", { body: "Text\n" })]);
  });

  test("a title another note has, or one that is too long, is refused", () => {
    const data = collection([note("Alpha"), note("Beta")]);
    refused(
      () => updateNote(data, { id: "id-Alpha", title: "Beta" }, context()),
      'Another note is called "Beta" already',
    );
    refused(() => updateNote(data, { id: "id-Alpha", title: "z".repeat(101) }, context()), "at most 100 characters");
    assert.deepEqual(data.notes, [note("Alpha"), note("Beta")]);
  });

  test("the text of a note that the AI cannot have read in full is not replaced", () => {
    const long = "x".repeat(MAX_BODY_LENGTH + 1);
    const data = collection([note("Long", { body: long })]);
    refused(
      () => updateNote(data, { id: "id-Long", body: "Short now" }, context()),
      "too long for its text to be replaced",
    );
    assert.equal(data.notes[0].body, long);
    // Its title and tags can still be changed
    assert.deepEqual(updateNote(data, { id: "id-Long", title: "Longer", addTags: ["big"] }, context()).changed, [
      "title",
      "tags",
    ]);
  });

  test("tags are added and taken off one by one, spelled as they exist", () => {
    const data = collection([note("Alpha", { tags: ["Work", "old", "keep"] })], [tag("Work"), tag("Home"), tag("old")]);
    const updated = updateNote(
      data,
      { id: "id-Alpha", addTags: ["home", "work", "fresh"], removeTags: ["OLD", "#missing", ""] },
      context(),
    );
    assert.deepEqual(updated.changed, ["tags"]);
    assert.deepEqual(updated.note.tags, ["Work", "keep", "Home", "fresh"]);
    assert.equal(updated.remark, 'The note does not have the tag "#missing".');
    assert.deepEqual(data.tags, [tag("Work"), tag("Home"), tag("old"), tag("fresh", "blue")]);
    // As in the list, tagging does not count as writing in the note
    assert.equal(data.notes[0].updatedAt, "2026-05-08T01:02:03.000Z");
  });

  test("a tag that is both taken off and put on ends up on the note", () => {
    const data = collection([note("Alpha", { tags: ["a", "b"] })]);
    const updated = updateNote(data, { id: "id-Alpha", addTags: ["a"], removeTags: ["a"] }, context());
    assert.deepEqual(updated.note.tags, ["b", "a"]);
  });

  test("tags the note does not have are named", () => {
    const data = collection([note("Alpha", { tags: ["a"] })]);
    const updated = updateNote(data, { id: "id-Alpha", removeTags: ["x", "y"] }, context());
    assert.deepEqual(updated.changed, []);
    assert.equal(
      updated.remark,
      'Nothing was changed: the note is like this already. The note does not have the tags "x", "y".',
    );
  });

  test("the plan says what would change without changing it", () => {
    const data = collection([note("Alpha", { tags: ["a"] }), note("Beta")], [tag("a"), tag("B")]);
    const plan = planUpdate(data, {
      id: "Alpha",
      title: " New  title ",
      body: "New text",
      addTags: ["b"],
      removeTags: ["A"],
    });
    assert.equal(plan.note, data.notes[0]);
    assert.equal(plan.title, "New title");
    assert.equal(plan.body, "New text");
    assert.deepEqual(plan.addTags, ["B"]);
    assert.deepEqual(plan.removeTags, ["a"]);
    assert.deepEqual(plan.missingTags, []);
    assert.equal(onlyTags(plan), false);
    assert.deepEqual(data.notes, [note("Alpha", { tags: ["a"] }), note("Beta")]);

    assert.equal(onlyTags(planUpdate(data, { id: "id-Alpha", addTags: ["b"] })), true);
    assert.equal(onlyTags(planUpdate(data, { id: "id-Alpha" })), true);
    assert.equal(onlyTags(planUpdate(data, { id: "id-Alpha", title: "Alpha" })), true, "the same title is no change");
    assert.equal(onlyTags(planUpdate(data, { id: "id-Alpha", title: "Other" })), false);
    const same = planUpdate(data, { id: "id-Alpha", body: data.notes[0].body });
    assert.equal(same.body, undefined, "the same text is no change");
    assert.equal(onlyTags(same), false, "but it was passed, and is written if the note says something else by then");
  });
});

describe("deleting a note", () => {
  test("removes that one note and says what it was", () => {
    const data = collection([note("Alpha"), note("Beta"), note("Gamma")]);
    assert.deepEqual(removeNote(data, "id-Beta"), infoOf(note("Beta")));
    assert.deepEqual(data.notes, [note("Alpha"), note("Gamma")]);
  });

  test("a note that is not there is refused and nothing is removed", () => {
    const data = collection([note("Alpha")]);
    refused(() => removeNote(data, "id-Beta"), "There is no note with the id");
    assert.deepEqual(data.notes, [note("Alpha")]);
  });
});

describe("mentioning a note", () => {
  test("a note's address leads back to its id, whatever is in the id", () => {
    for (const id of [
      "0b9d6c2e-8a41-4c58-9d3f-2f1f8a7b6c5d",
      "legacy-0123456789abcdef0123-2",
      "odd id/with?marks#and%",
    ]) {
      assert.equal(parseNoteUri(noteUri(id)), id);
    }
    assert.equal(noteUri("abc"), "quick-notes://note/abc");
    assert.equal(parseNoteUri("https://example.com/note/abc"), undefined);
    assert.equal(parseNoteUri("quick-notes://note/%E0%A4%A"), undefined);
  });

  test("a mentioned note is read with its title, its id and its text", () => {
    const trip = note("Trip", { tags: ["travel", "2026"], is_draft: true, body: "Flights booked.\n" });
    assert.equal(
      renderNote(trip),
      [
        "# Trip",
        "",
        "- Note id: id-Trip",
        "- Tags: travel, 2026",
        "- Draft: yes",
        "- Created: 2026-05-07T10:00:00-07:00",
        "- Updated: 2026-05-07T18:02:03-07:00",
        "",
        "---",
        "",
        "Flights booked.\n",
      ].join("\n"),
    );
    assert.equal(
      renderNote(note("Plain", { body: "" })),
      [
        "# Plain",
        "",
        "- Note id: id-Plain",
        "- Created: 2026-05-07T10:00:00-07:00",
        "- Updated: 2026-05-07T18:02:03-07:00",
        "",
        "---",
        "",
        "(This note has no text yet.)",
      ].join("\n"),
    );
  });

  test("a very long note is cut, and says so", () => {
    const rendered = renderNote(note("Long", { body: "x".repeat(MAX_BODY_LENGTH + 7) }));
    assert.ok(rendered.endsWith("\n\n(Only the first 100000 of this note's 100007 characters are shown.)"));
    assert.ok(!rendered.includes("x".repeat(MAX_BODY_LENGTH + 1)));
  });

  test("the menu lists the notes, the one changed last first, each with its address", () => {
    const data = collection([
      note("Old", { updatedAt: "2026-01-01T12:00:00.000Z" }),
      note("New", { updatedAt: "2026-03-01T12:00:00.000Z", tags: ["work", "home"], is_draft: true }),
    ]);
    assert.deepEqual(mentionItems(data, ""), [
      {
        title: "New",
        description: "Draft · work, home · Updated Mar 1, 2026",
        uri: "quick-notes://note/id-New",
        content: renderNote(data.notes[1]),
      },
      {
        title: "Old",
        description: "Updated Jan 1, 2026",
        uri: "quick-notes://note/id-Old",
        content: renderNote(data.notes[0]),
      },
    ]);
  });

  test("what is typed narrows the menu like a search", () => {
    const data = collection([note("Groceries"), note("Trip", { body: "groceries for the trip" }), note("Other")]);
    assert.deepEqual(
      mentionItems(data, "groceries").map((item) => item.title),
      ["Groceries", "Trip"],
    );
    assert.deepEqual(mentionItems(data, "zebra"), []);
  });

  test("a long note is read when the message is sent instead of travelling with the mention", () => {
    const short = note("Short", { body: "x".repeat(100) });
    const long = note("Long", { body: "x".repeat(INLINE_MENTION_LENGTH) });
    const [first, second] = mentionItems(collection([short, long]), "");
    assert.equal(first.content, renderNote(short));
    assert.equal(second.title, "Long");
    assert.equal("content" in second, false);
    assert.equal(second.uri, "quick-notes://note/id-Long");
  });

  test("the menu is given fifty notes at most", () => {
    const many = Array.from({ length: 60 }, (_, i) => note(`Note ${i}`));
    assert.equal(mentionItems(collection(many), "").length, MAX_MENTIONS);
  });

  test("reading an address gives the note as it is now", () => {
    const data = collection([note("Alpha")]);
    const [item] = mentionItems(data, "");
    data.notes[0].body = "Changed since";
    assert.equal(readMention(data, item.uri), renderNote(data.notes[0]));
    assert.ok(readMention(data, item.uri).includes("Changed since"));
  });

  test("a note that was deleted since, or an address that is not a note's, gives a sentence", () => {
    const data = collection([note("Alpha")]);
    assert.equal(
      readMention(data, noteUri("id-Gone")),
      "This note is not in Quick Notes any more. It was deleted after it was mentioned.",
    );
    assert.equal(readMention(data, "https://example.com"), '"https://example.com" is not a note in Quick Notes.');
    // A title is not an address: a mention always means one particular note
    assert.equal(readMention(data, "Alpha"), '"Alpha" is not a note in Quick Notes.');
  });
});

describe("text shown in a confirmation", () => {
  test("is shown whole when it is short and cut when it is long", () => {
    assert.equal(clipForConfirmation("Short"), "Short");
    assert.equal(clipForConfirmation("x".repeat(1000)), "x".repeat(1000));
    assert.equal(clipForConfirmation("x".repeat(1200)), `${"x".repeat(1000)}… (200 more characters)`);
    assert.equal(clipForConfirmation("abcdefghij", 4), "abcd… (6 more characters)");
  });
});
