// The changes the commands make to notes and tags.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  addTag,
  afterSave,
  autosaveForm,
  deleteNotes,
  deleteTags,
  duplicateNote,
  importMarkdownFiles,
  MAX_TITLE_LENGTH,
  openedForm,
  renameNote,
  saveForm,
  setSummary,
  togglePinned,
  toggleTag,
  toggleTagWithList,
  updateTag,
  valuesOf,
} from "../src/lib/edits";
import type { Collection, FormSaveResult, FormState, NoteValues } from "../src/lib/edits";
import type { Note, Tag } from "../src/lib/types";

const NOW = new Date("2026-12-07T12:00:00.000Z");
const EARLIER = "2026-05-08T01:02:03.000Z";

const note = (title: string, extra: Partial<Note> = {}): Note => ({
  id: `id-${title}`,
  title,
  body: `Body of ${title}`,
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: EARLIER,
  ...extra,
});

const collection = (notes: Note[], tags: Tag[] = []): Collection => ({
  notes: notes.map((item) => ({ ...item, tags: [...item.tags] })),
  tags: tags.map((tag) => ({ ...tag })),
});

const ids = () => {
  let next = 0;
  return () => `new-${++next}`;
};

const form = (values: Partial<NoteValues> = {}): NoteValues => ({
  title: "Title",
  icon: "Document",
  body: "",
  tags: [],
  ...values,
});

const savedNote = (result: FormSaveResult): Note => {
  assert.equal(result.status, "saved");
  return (result as Extract<FormSaveResult, { status: "saved" }>).note;
};

describe("saving the note form", () => {
  test("a new note is added, and it is not a draft", () => {
    const data = collection([note("Alpha")]);
    const result = saveForm(data, {
      values: form({ title: "Beta", body: "text", tags: ["a"], icon: "Star" }),
      ifChanged: "ask",
      now: NOW,
      newId: ids(),
    });
    assert.deepEqual(savedNote(result), {
      id: "new-1",
      title: "Beta",
      icon: "Star",
      body: "text",
      tags: ["a"],
      is_draft: false,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    assert.deepEqual(
      data.notes.map((item) => item.title),
      ["Alpha", "Beta"],
    );
  });

  test("a title another note has is refused and nothing changes", () => {
    const data = collection([note("Alpha"), note("Beta")]);
    const before = JSON.stringify(data);
    assert.deepEqual(saveForm(data, { values: form({ title: "Alpha" }), ifChanged: "ask", now: NOW, newId: ids() }), {
      status: "title-taken",
    });
    assert.deepEqual(
      saveForm(data, {
        original: data.notes[1],
        values: { ...valuesOf(data.notes[1]), title: "Alpha" },
        ifChanged: "ask",
        now: NOW,
        newId: ids(),
      }),
      { status: "title-taken" },
    );
    assert.equal(JSON.stringify(data), before);
  });

  test("an edit updates the note in place and keeps what the form does not show", () => {
    const original = note("Alpha", { summary: "short", pinned: true, is_draft: true, tags: ["a"] });
    const data = collection([original, note("Beta")]);
    const result = saveForm(data, {
      original,
      values: { title: "Alpha renamed", icon: "Star", body: "new text", tags: ["a", "b"] },
      ifChanged: "ask",
      now: NOW,
      newId: ids(),
    });
    assert.deepEqual(savedNote(result), {
      ...original,
      title: "Alpha renamed",
      icon: "Star",
      body: "new text",
      tags: ["a", "b"],
      is_draft: false,
      updatedAt: NOW.toISOString(),
    });
    assert.equal(data.notes.length, 2);
    assert.equal(data.notes[0], savedNote(result));
  });

  test("saving without changes still marks the note as saved now, as before", () => {
    const original = note("Alpha");
    const data = collection([original]);
    const saved = savedNote(
      saveForm(data, { original, values: valuesOf(original), ifChanged: "ask", now: NOW, newId: ids() }),
    );
    // The published form wrote its default icon into a note that had none
    assert.deepEqual(saved, { ...original, icon: "Document", updatedAt: NOW.toISOString() });
  });

  test("parts changed by something else while the form was open are kept when the form did not touch them", () => {
    const original = note("Alpha", { tags: ["a"] });
    const data = collection([original]);
    // A sync brought in new tags and an AI summary in the meantime
    data.notes[0].tags = ["a", "from-file"];
    data.notes[0].summary = "written meanwhile";
    const saved = savedNote(
      saveForm(data, {
        original,
        values: { ...valuesOf(original), body: "edited in the form" },
        ifChanged: "ask",
        now: NOW,
        newId: ids(),
      }),
    );
    assert.equal(saved.body, "edited in the form");
    assert.deepEqual(saved.tags, ["a", "from-file"]);
    assert.equal(saved.summary, "written meanwhile");
  });

  test("the same part changed on both sides is not saved without asking", () => {
    const original = note("Alpha");
    const data = collection([original]);
    data.notes[0].body = "edited by a sync";
    const before = JSON.stringify(data);
    const values = { ...valuesOf(original), body: "edited in the form" };

    assert.deepEqual(saveForm(data, { original, values, ifChanged: "ask", now: NOW, newId: ids() }), {
      status: "conflict",
    });
    assert.equal(JSON.stringify(data), before);

    // Both sides made the same change: nothing to ask
    data.notes[0].body = "edited in the form";
    assert.equal(saveForm(data, { original, values, ifChanged: "ask", now: NOW, newId: ids() }).status, "saved");
  });

  test("overwriting replaces the part that was changed on both sides, and nothing else", () => {
    const original = note("Alpha", { tags: ["a"] });
    const data = collection([original]);
    data.notes[0].body = "edited by a sync";
    data.notes[0].tags = ["a", "from-file"];
    const saved = savedNote(
      saveForm(data, {
        original,
        values: { ...valuesOf(original), body: "edited in the form" },
        ifChanged: "overwrite",
        now: NOW,
        newId: ids(),
      }),
    );
    assert.equal(saved.id, original.id);
    assert.equal(saved.body, "edited in the form");
    // The form never touched the tags, so the one that came in meanwhile stays
    assert.deepEqual(saved.tags, ["a", "from-file"]);
    assert.equal(data.notes.length, 1);
  });

  test("...so a new title does not undo what was added to the text meanwhile", () => {
    const original = note("Alpha");
    const data = collection([original]);
    data.notes[0].title = "Renamed elsewhere";
    data.notes[0].body = "Body of Alpha\n\nadded by Raycast AI";
    const saved = savedNote(
      saveForm(data, {
        original,
        values: { ...valuesOf(original), title: "Renamed in the form" },
        ifChanged: "overwrite",
        now: NOW,
        newId: ids(),
      }),
    );
    assert.equal(saved.title, "Renamed in the form");
    assert.equal(saved.body, "Body of Alpha\n\nadded by Raycast AI");
  });

  test("a copy of a note with the longest title there can be gets a title that still fits", () => {
    const long = "x".repeat(MAX_TITLE_LENGTH);
    const original = note(long);
    const data = collection([original]);
    data.notes[0].body = "edited by a sync";
    const values = { ...valuesOf(original), body: "edited in the form" };

    const copy = savedNote(saveForm(data, { original, values, ifChanged: "copy", now: NOW, newId: ids() }));
    assert.equal(copy.title, `${"x".repeat(MAX_TITLE_LENGTH - 4)} (1)`);
    // ...and so does the copy a form leaves behind when it is closed instead
    const kept = autosaveForm(data, { original, values, asDraft: false, now: NOW, newId: ids() });
    assert.equal(kept?.title, `${"x".repeat(MAX_TITLE_LENGTH - 4)} (2)`);
    assert.equal(data.notes.length, 3);
  });

  test("saving as a copy keeps both versions", () => {
    const original = note("Alpha");
    const data = collection([original]);
    data.notes[0].body = "edited by a sync";
    const result = saveForm(data, {
      original,
      values: { ...valuesOf(original), body: "edited in the form" },
      ifChanged: "copy",
      now: NOW,
      newId: ids(),
    });
    assert.equal(result.status === "saved" && result.copied, true);
    assert.deepEqual(
      data.notes.map((item) => [item.id, item.title, item.body]),
      [
        ["id-Alpha", "Alpha", "edited by a sync"],
        ["new-1", "Alpha (1)", "edited in the form"],
      ],
    );
  });

  test("a note that was deleted while its form was open is saved as a new one", () => {
    const original = note("Alpha");
    const data = collection([note("Beta")]);
    const saved = savedNote(
      saveForm(data, { original, values: valuesOf(original), ifChanged: "ask", now: NOW, newId: ids() }),
    );
    assert.equal(saved.id, "new-1");
    assert.equal(saved.title, "Alpha");
    assert.equal(data.notes.length, 2);
  });
});

describe("closing the note form without saving", () => {
  const close = (data: Collection, original: Note | undefined, values: NoteValues, asDraft = true) =>
    autosaveForm(data, { original, values, asDraft, now: NOW, newId: ids() });

  test("a new note with a title is kept as a draft", () => {
    const data = collection([]);
    const kept = close(data, undefined, form({ title: "Idea", body: "half a thought", tags: ["a"] }));
    assert.deepEqual(kept, {
      id: "new-1",
      title: "Idea",
      icon: "Document",
      body: "half a thought",
      tags: ["a"],
      is_draft: true,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    assert.deepEqual(data.notes, [kept]);
  });

  test("without a title, or with one that is too long, nothing is kept", () => {
    const data = collection([]);
    assert.equal(close(data, undefined, form({ title: "", body: "text" })), undefined);
    assert.equal(close(data, undefined, form({ title: "x".repeat(101) })), undefined);
    assert.equal(close(data, undefined, form({ title: "x".repeat(100) }))?.title.length, 100);
    assert.equal(data.notes.length, 1);
  });

  test("a draft never takes the title of another note", () => {
    const data = collection([note("Idea"), note("Idea (1)")]);
    assert.equal(close(data, undefined, form({ title: "Idea" }))?.title, "Idea (2)");
  });

  test("an existing note that was only looked at is not touched", () => {
    for (const original of [note("Alpha"), note("Alpha", { icon: "Star" }), note("Alpha", { is_draft: true })]) {
      const data = collection([original]);
      assert.equal(close(data, original, valuesOf(original)), undefined);
      assert.deepEqual(data.notes, [original]);
    }
  });

  test("a changed title, text or icon is kept; the note stays a draft or a note as it was", () => {
    const original = note("Alpha", { tags: ["a"], icon: "Star" });
    for (const [values, expected] of [
      [{ title: "Alpha 2" }, { title: "Alpha 2" }],
      [{ body: "more text" }, { body: "more text" }],
      [{ icon: "Bolt" }, { icon: "Bolt" }],
      [
        { body: "more text", tags: ["a", "b"] },
        { body: "more text", tags: ["a", "b"] },
      ],
    ] as [Partial<NoteValues>, Partial<Note>][]) {
      const data = collection([original]);
      const kept = close(data, original, { ...valuesOf(original), ...values });
      assert.deepEqual(kept, { ...original, ...expected, updatedAt: NOW.toISOString() });
      assert.deepEqual(data.notes, [kept]);
    }
    const draft = note("Draft", { is_draft: true });
    assert.equal(close(collection([draft]), draft, { ...valuesOf(draft), body: "x" })?.is_draft, true);
  });

  test("tags alone, or a text that was only emptied, are not kept, as before", () => {
    const original = note("Alpha", { tags: ["a"] });
    const data = collection([original]);
    assert.equal(close(data, original, { ...valuesOf(original), tags: [] }), undefined);
    assert.equal(close(data, original, { ...valuesOf(original), body: "" }), undefined);
    // ...but an emptied text is kept along with another change
    assert.equal(close(data, original, { ...valuesOf(original), title: "Renamed", body: "" })?.body, "");
  });

  test("a new title that another note has is not taken; the rest is kept", () => {
    const original = note("Alpha");
    const data = collection([original, note("Beta")]);
    const kept = close(data, original, { ...valuesOf(original), title: "Beta", body: "changed" });
    assert.equal(kept?.title, "Alpha");
    assert.equal(kept?.body, "changed");
  });

  test("when all that is left to keep is already in the note, the note is not touched", () => {
    const original = note("Alpha");
    // Only the title was changed, to one another note has
    const taken = collection([original, note("Beta")]);
    assert.equal(close(taken, original, { ...valuesOf(original), title: "Beta" }), undefined);
    assert.deepEqual(taken.notes, [original, note("Beta")]);
    // The same change was made somewhere else in the meantime
    const same = collection([{ ...original, body: "changed" }]);
    assert.equal(close(same, original, { ...valuesOf(original), body: "changed" }), undefined);
    assert.equal(same.notes[0].updatedAt, EARLIER);
  });

  test("when the note was changed by something else too, both versions are kept", () => {
    const original = note("Alpha");
    const data = collection([original]);
    data.notes[0].body = "edited by a sync";
    const kept = close(data, original, { ...valuesOf(original), body: "edited in the form" });
    assert.deepEqual(
      data.notes.map((item) => [item.title, item.body, item.is_draft]),
      [
        ["Alpha", "edited by a sync", false],
        ["Alpha (1)", "edited in the form", true],
      ],
    );
    assert.equal(kept, data.notes[1]);
  });

  test("a note that was deleted while its form was open is kept if the form was changed", () => {
    const original = note("Alpha");
    const data = collection([]);
    assert.equal(close(data, original, valuesOf(original), false), undefined);
    const kept = close(data, original, { ...valuesOf(original), body: "changed" }, false);
    assert.equal(kept?.id, "new-1");
    assert.equal(kept?.is_draft, false);
  });
});

describe("a note form from when it is opened: what closing it keeps", () => {
  const EMPTY = form({ title: "" });

  const save = (data: Collection, state: FormState, values: NoteValues, held = [values]): FormState => {
    const result = saveForm(data, { original: state.original, values, ifChanged: "ask", now: NOW, newId: ids() });
    // The form gets a copy of the note, as it does from the command
    return afterSave(state, structuredClone(savedNote(result)), held);
  };
  const close = (data: Collection, state: FormState, values: NoteValues) =>
    autosaveForm(data, { ...state, values, asDraft: true, now: NOW, newId: () => "kept-on-closing" });

  test("a form that is closed as it was opened keeps nothing, whatever it was opened with", () => {
    // Create Note can be given a title and a text to start with
    const start = form({ title: "From the command", body: "given with it" });
    const original = note("Alpha");
    const data = collection([original]);
    const before = JSON.stringify(data);

    assert.equal(close(data, openedForm(undefined, EMPTY), EMPTY), undefined);
    assert.equal(close(data, openedForm(undefined, start), start), undefined);
    assert.equal(close(data, openedForm(undefined, start), { ...start, tags: ["a"] }), undefined, "tags alone");
    assert.equal(close(data, openedForm(original, valuesOf(original)), valuesOf(original)), undefined);
    assert.equal(JSON.stringify(data), before);
  });

  test("what is typed into a form for a new note is kept as a draft when it is closed", () => {
    const start = form({ title: "From the command", body: "given with it" });
    for (const [opened, typed] of [
      [EMPTY, form({ title: "Idea" })],
      [EMPTY, form({ title: "Idea", body: "half a thought" })],
      [start, { ...start, body: "given with it, and more" }],
      [start, { ...start, title: "Another title" }],
      [start, { ...start, icon: "Star" }],
    ]) {
      const data = collection([]);
      const kept = close(data, openedForm(undefined, opened), typed);
      assert.deepEqual(kept && valuesOf(kept), typed);
      assert.equal(kept?.is_draft, true);
      assert.deepEqual(data.notes, [kept]);
    }
    // Still nothing without a title
    assert.equal(close(collection([]), openedForm(undefined, EMPTY), form({ title: "", body: "text" })), undefined);
  });

  test("a form for a new note stays one, and keeps only what was typed after the save", () => {
    const data = collection([]);
    const held = form({ title: "Idea", body: "a thought" });
    const state = save(data, openedForm(undefined, EMPTY), held);
    assert.equal(state.original, undefined);

    assert.equal(close(data, state, held), undefined);
    assert.equal(close(data, state, { ...held, tags: ["a"] }), undefined, "tags alone");
    assert.equal(close(data, state, { ...held, body: "" }), undefined, "a text that was only emptied");
    assert.equal(data.notes.length, 1);

    const kept = close(data, state, { ...held, body: "another thought" });
    assert.deepEqual([kept?.title, kept?.body, kept?.is_draft], ["Idea (1)", "another thought", true]);
    assert.deepEqual(
      data.notes.map((item) => item.body),
      ["a thought", "another thought"],
    );
  });

  test("a form for a note goes on from what it holds, not from what the save kept from elsewhere", () => {
    const original = note("Alpha", { body: "A", tags: ["a"] });
    const data = collection([original]);
    // A sync changed the text and the tags while the form was open; the form changes the title
    data.notes[0].body = "A, and more from a sync";
    data.notes[0].tags = ["a", "from-file"];
    const held = { ...valuesOf(original), title: "Alpha renamed" };
    const state = save(data, openedForm(original, valuesOf(original)), held);

    assert.equal(state.original?.id, original.id);
    assert.deepEqual(valuesOf(state.original as Note), held);
    const merged = JSON.stringify(data);
    assert.equal(close(data, state, held), undefined);
    // The note the form goes on from is enough for that, whatever else is remembered
    assert.equal(close(data, { original: state.original, settled: [] }, held), undefined);
    assert.equal(JSON.stringify(data), merged);
    assert.equal(data.notes[0].body, "A, and more from a sync");
    assert.deepEqual(data.notes[0].tags, ["a", "from-file"]);
  });

  test("what is typed into a note's form after saving is kept with the note, or next to it", () => {
    const original = note("Alpha", { body: "A" });
    const held = { ...valuesOf(original), title: "Alpha renamed" };

    // A part nothing else changed
    const plain = collection([original]);
    const opened = openedForm(original, valuesOf(original));
    const kept = close(plain, save(plain, opened, held), { ...held, body: "A, B" });
    assert.deepEqual([kept?.id, kept?.title, kept?.body], [original.id, "Alpha renamed", "A, B"]);
    assert.equal(plain.notes.length, 1);

    // A part a sync changed as well: nobody can be asked any more, so both are kept
    const clashing = collection([original]);
    clashing.notes[0].body = "A, and more from a sync";
    close(clashing, save(clashing, opened, held), { ...held, body: "A, B" });
    assert.deepEqual(
      clashing.notes.map((item) => [item.title, item.body, item.is_draft]),
      [
        ["Alpha renamed", "A, and more from a sync", false],
        ["Alpha renamed (1)", "A, B", true],
      ],
    );
  });

  test("what the form itself held when it was saved counts as saved too", () => {
    // A text field can submit other line endings than it reported while typing
    const data = collection([]);
    const submitted = form({ title: "Idea", body: "one\ntwo" });
    const shown = form({ title: "Idea", body: "one\r\ntwo" });
    const state = save(data, openedForm(undefined, EMPTY), submitted, [submitted, shown]);

    assert.equal(close(data, state, shown), undefined);
    assert.equal(close(data, state, submitted), undefined);
    assert.equal(data.notes.length, 1);
  });

  test("each save replaces what the form remembers of the one before", () => {
    const data = collection([]);
    const first = form({ title: "One", body: "first" });
    const second = form({ title: "Two", body: "second" });
    const state = save(data, save(data, openedForm(undefined, EMPTY), first), second);

    assert.deepEqual(state.settled, [second]);
    assert.equal(close(data, state, second), undefined);
    // Back to what the first note says: typed after the last save, so it is kept
    assert.equal(close(data, state, first)?.title, "One (1)");
  });
});

describe("small edits", () => {
  test("a tag is added to a note, or removed if it is there; the update time stays", () => {
    const data = collection([note("Alpha", { tags: ["a"] })]);
    assert.deepEqual(toggleTag(data, "id-Alpha", "b")?.tags, ["a", "b"]);
    assert.deepEqual(toggleTag(data, "id-Alpha", "a")?.tags, ["b"]);
    assert.equal(data.notes[0].updatedAt, EARLIER);
    assert.equal(toggleTag(data, "missing", "a"), undefined);
  });

  test("an AI summary is set and cleared without touching anything else", () => {
    const data = collection([note("Alpha")]);
    assert.equal(setSummary(data, "id-Alpha", "short")?.summary, "short");
    assert.deepEqual(setSummary(data, "id-Alpha"), note("Alpha"));
    assert.equal("summary" in data.notes[0], false);
    assert.equal(setSummary(data, "missing", "x"), undefined);
  });

  test("notes are deleted by id", () => {
    const data = collection([note("Alpha"), note("Beta"), note("Gamma")]);
    assert.deepEqual(
      deleteNotes(data, ["id-Alpha", "id-Gamma", "missing"]).map((item) => item.title),
      ["Alpha", "Gamma"],
    );
    assert.deepEqual(
      data.notes.map((item) => item.title),
      ["Beta"],
    );
  });
});

describe("pinning, copying and renaming", () => {
  test("a pin is set and taken off again, and nothing else about the note changes", () => {
    const data = collection([note("Alpha")]);
    assert.deepEqual(togglePinned(data, "id-Alpha"), { ...note("Alpha"), pinned: true });
    assert.equal(data.notes[0].updatedAt, EARLIER, "pinning is not an edit of the note");
    assert.deepEqual(togglePinned(data, "id-Alpha"), note("Alpha"));
    assert.equal("pinned" in data.notes[0], false, "a note without a pin is stored as it always was");
    assert.equal(togglePinned(data, "missing"), undefined);
  });

  test("a pin stays on a note that is edited", () => {
    const original = note("Alpha", { pinned: true });
    const data = collection([original]);
    const saved = savedNote(
      saveForm(data, {
        original,
        values: form({ title: "Alpha", body: "new" }),
        now: NOW,
        newId: ids(),
        ifChanged: "ask",
      }),
    );
    assert.equal(saved.body, "new");
    assert.equal(saved.pinned, true);
  });

  test("a copy has the text, tags, icon, summary and draft state of the note, under a title of its own", () => {
    const original = note("Alpha", { icon: "Star", tags: ["a", "b"], summary: "short", is_draft: true, pinned: true });
    const data = collection([original, note("Alpha (1)")]);

    const copy = duplicateNote(data, "id-Alpha", { now: NOW, newId: ids() });

    assert.deepEqual(copy, {
      id: "new-1",
      title: "Alpha (2)",
      icon: "Star",
      body: "Body of Alpha",
      tags: ["a", "b"],
      is_draft: true,
      summary: "short",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    assert.deepEqual(
      data.notes.map((item) => item.title),
      ["Alpha", "Alpha (1)", "Alpha (2)"],
    );
    assert.equal(data.notes[2], copy);
    assert.deepEqual(data.notes[0], original, "the note that was copied is as it was");
    // The copy is a note of its own
    copy?.tags.push("c");
    assert.deepEqual(data.notes[0].tags, ["a", "b"]);
  });

  test("a note without an icon, a summary or a pin is copied without them", () => {
    const data = collection([note("Alpha")]);
    const copy = duplicateNote(data, "id-Alpha", { now: NOW, newId: ids() });
    assert.deepEqual(Object.keys(copy ?? {}), ["id", "title", "body", "tags", "is_draft", "createdAt", "updatedAt"]);
  });

  test("the copy of a note whose title is as long as a title can be still gets a title that fits", () => {
    const long = "x".repeat(100);
    const data = collection([note(long)]);
    const newId = ids();
    assert.equal(duplicateNote(data, `id-${long}`, { now: NOW, newId })?.title, `${"x".repeat(96)} (1)`);
    assert.equal(duplicateNote(data, `id-${long}`, { now: NOW, newId })?.title, `${"x".repeat(96)} (2)`);
    assert.ok(data.notes.every((item) => item.title.length <= 100));
    assert.equal(new Set(data.notes.map((item) => item.title)).size, 3);
  });

  test("a note that is gone is not copied", () => {
    const data = collection([note("Alpha")]);
    assert.equal(duplicateNote(data, "missing", { now: NOW, newId: ids() }), undefined);
    assert.equal(data.notes.length, 1);
  });

  test("a note is renamed unless another note has the title", () => {
    const data = collection([note("Alpha"), note("Beta")]);
    assert.equal(renameNote(data, "id-Alpha", "Gamma", NOW), "renamed");
    assert.deepEqual(data.notes[0], { ...note("Alpha"), title: "Gamma", updatedAt: NOW.toISOString() });

    const later = new Date(NOW.getTime() + 60_000);
    assert.equal(renameNote(data, "id-Alpha", "Gamma", later), "same");
    assert.equal(renameNote(data, "id-Alpha", "Beta", later), "taken");
    assert.equal(renameNote(data, "missing", "Delta", later), "gone");
    assert.deepEqual(
      data.notes.map((item) => [item.title, item.updatedAt]),
      [
        ["Gamma", NOW.toISOString()],
        ["Beta", EARLIER],
      ],
    );
  });

  test("a tag that is put on a note joins the tag list if it is new", () => {
    const data = collection([note("Alpha")], [{ name: "work", color: "red" }]);
    const color = () => "blue";

    assert.deepEqual(toggleTagWithList(data, "id-Alpha", "ideas", color)?.tags, ["ideas"]);
    assert.deepEqual(data.tags, [
      { name: "work", color: "red" },
      { name: "ideas", color: "blue" },
    ]);
    assert.deepEqual(toggleTagWithList(data, "id-Alpha", "work", color)?.tags, ["ideas", "work"]);
    assert.equal(data.tags.length, 2, "a tag that exists is not added again");

    // Taking it off the note leaves it in the list
    assert.deepEqual(toggleTagWithList(data, "id-Alpha", "ideas", color)?.tags, ["work"]);
    assert.equal(data.tags.length, 2);

    assert.equal(toggleTagWithList(data, "missing", "other", color), undefined);
    assert.equal(data.tags.length, 2, "nothing is added for a note that is gone");
    assert.equal(data.notes[0].updatedAt, EARLIER);
  });
});

describe("tags", () => {
  const tags: Tag[] = [
    { name: "work", color: "red" },
    { name: "home", color: "blue" },
  ];

  test("a new tag is added unless one with that name exists, whatever its capitals", () => {
    const data = collection([], tags);
    assert.equal(addTag(data, { name: "ideas", color: "green" }), "saved");
    assert.equal(addTag(data, { name: "WORK", color: "green" }), "taken");
    assert.deepEqual(
      data.tags.map((tag) => tag.name),
      ["work", "home", "ideas"],
    );
  });

  test("renaming a tag renames it on every note, in the same change", () => {
    const data = collection([note("Alpha", { tags: ["work", "home"] }), note("Beta", { tags: ["home"] })], tags);
    assert.equal(updateTag(data, "work", { name: "job", color: "pink" }), "saved");
    assert.deepEqual(data.tags, [
      { name: "job", color: "pink" },
      { name: "home", color: "blue" },
    ]);
    assert.deepEqual(
      data.notes.map((item) => item.tags),
      [["job", "home"], ["home"]],
    );
    assert.equal(data.notes[0].updatedAt, EARLIER);
  });

  test("a tag can change color or capitals, but not take another tag's name", () => {
    const data = collection([note("Alpha", { tags: ["work"] })], tags);
    assert.equal(updateTag(data, "work", { name: "work", color: "green" }), "saved");
    assert.equal(updateTag(data, "work", { name: "Work", color: "green" }), "saved");
    assert.equal(updateTag(data, "Work", { name: "HOME", color: "green" }), "taken");
    assert.equal(updateTag(data, "deleted meanwhile", { name: "x", color: "green" }), "gone");
    assert.deepEqual(data.notes[0].tags, ["Work"]);
  });

  test("a note that already carries the new name does not end up with it twice", () => {
    const data = collection([note("Alpha", { tags: ["work", "job"] })], tags);
    updateTag(data, "work", { name: "job", color: "red" });
    assert.deepEqual(data.notes[0].tags, ["job"]);
  });

  test("deleting tags takes them off every note", () => {
    const data = collection(
      [note("Alpha", { tags: ["work", "home", "other"] }), note("Beta", { tags: ["home"] }), note("Gamma")],
      tags,
    );
    deleteTags(data, ["home"]);
    assert.deepEqual(data.tags, [{ name: "work", color: "red" }]);
    assert.deepEqual(
      data.notes.map((item) => item.tags),
      [["work", "other"], [], []],
    );
    // Deleting all tags leaves a tag that was never in the list where it is, as before
    deleteTags(
      data,
      data.tags.map((tag) => tag.name),
    );
    assert.deepEqual(data.tags, []);
    assert.deepEqual(data.notes[0].tags, ["other"]);
  });
});

describe("importing Markdown files", () => {
  const options = () => ({ now: NOW, newId: ids(), tagColor: () => "purple" });
  const BIRTH = new Date("2026-03-04T05:06:07.000Z");

  test("a file becomes a note named after the file", () => {
    const data = collection([]);
    const content =
      '---\ntitle: "Another title"\ndate: 2026-01-02 03:04:05\nicon: "Star"\ntags: ["a", "b"]\n---\n\ntext\n';
    const [imported] = importMarkdownFiles(data, [{ name: "From disk", content, createdAt: BIRTH }], options());
    assert.deepEqual(imported, {
      id: "new-1",
      title: "From disk",
      icon: "Star",
      body: "text",
      tags: ["a", "b"],
      is_draft: false,
      createdAt: new Date("2026-01-02T03:04:05").toISOString(),
      updatedAt: NOW.toISOString(),
    });
    assert.deepEqual(data.notes, [imported]);
    assert.deepEqual(data.tags, [
      { name: "a", color: "purple" },
      { name: "b", color: "purple" },
    ]);
  });

  test("a plain file gets the default icon and the time the file was created", () => {
    const data = collection([]);
    const [imported] = importMarkdownFiles(
      data,
      [{ name: "Plain", content: "just text", createdAt: BIRTH }],
      options(),
    );
    assert.equal(imported.icon, "Document");
    assert.equal(imported.body, "just text");
    assert.equal(imported.createdAt, BIRTH.toISOString());
    const [undated] = importMarkdownFiles(data, [{ name: "Undated", content: "x" }], options());
    assert.equal(undated.createdAt, NOW.toISOString());
  });

  test("titles and creation times stay unique, among the files and against the notes", () => {
    const data = collection([note("Idea", { createdAt: BIRTH.toISOString() })], [{ name: "a", color: "red" }]);
    const imported = importMarkdownFiles(
      data,
      [
        { name: "Idea", content: "one", createdAt: BIRTH },
        { name: "Idea", content: "---\ntags: [a, new]\n---\ntwo", createdAt: BIRTH },
        { name: "  ", content: "# From the heading\n\nthree", createdAt: BIRTH },
        { name: "", content: "four", createdAt: BIRTH },
      ],
      options(),
    );
    assert.deepEqual(
      imported.map((item) => item.title),
      ["Idea (1)", "Idea (2)", "From the heading", "Untitled note"],
    );
    const times = data.notes.map((item) => item.createdAt);
    assert.equal(new Set(times).size, times.length);
    assert.equal(new Set(data.notes.map((item) => item.id)).size, 5);
    // Only the tag that was not known yet is added
    assert.deepEqual(data.tags, [
      { name: "a", color: "red" },
      { name: "new", color: "purple" },
    ]);
  });
});
