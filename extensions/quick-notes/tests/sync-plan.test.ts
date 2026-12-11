// The decision table of folder sync: given the notes, the files and what they looked like
// when they last agreed, what should happen. No file system involved.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import slugify from "slugify";
import { parseMarkdownNote, serializeNoteToMarkdown } from "../src/lib/frontmatter";
import { hashText } from "../src/lib/ids";
import { fileMeaning, noteHash, planSync } from "../src/lib/sync-plan";
import type { FolderFile, PlanInput, SyncPlan } from "../src/lib/sync-plan";
import type { Note, PendingRemoval, SyncRecord, SyncState } from "../src/lib/types";

const NOW = new Date("2026-12-07T12:00:00.000Z");
const MTIME = Date.parse("2026-11-01T08:00:00.000Z");
const BIRTH = Date.parse("2026-10-01T08:00:00.000Z");

let created = 0;
const note = (title: string, extra: Partial<Note> = {}): Note => ({
  id: `id:${title}`,
  title,
  body: `Body of ${title}`,
  tags: [],
  is_draft: false,
  createdAt: new Date(Date.UTC(2026, 0, 1, 12) + created++ * 60_000).toISOString(),
  updatedAt: "2026-06-01T12:00:00.000Z",
  ...extra,
});

const file = (name: string, content: string, extra: Partial<FolderFile> = {}): FolderFile => ({
  name,
  content,
  mtimeMs: MTIME,
  birthtimeMs: BIRTH,
  ...extra,
});

/** The file Quick Notes writes for a note, under the name the published version uses. */
const fileOf = (source: Note, name = `${slugify(source.title)}.md`): FolderFile =>
  file(name, serializeNoteToMarkdown(source));

/** What is remembered once `source` and `target` agree. */
const recordOf = (source: Note, target: FolderFile): SyncRecord => ({
  file: target.name,
  fileHash: hashText(target.content ?? ""),
  fileSem: fileMeaning(parseMarkdownNote(target.content ?? "")),
  noteHash: noteHash(source),
});

const stateOf = (records: Record<string, SyncRecord> = {}, removals: PendingRemoval[] = []): SyncState => ({
  version: 1,
  folder: "/folder",
  records,
  removals,
});

const plan = (input: Partial<PlanInput> & { notes: Note[]; files: FolderFile[] }): SyncPlan => {
  let ids = 0;
  return planSync({
    mode: "sync",
    state: stateOf(),
    platform: "darwin",
    now: NOW,
    newId: () => `new-${++ids}`,
    ...input,
  });
};

const NOTHING: SyncPlan = {
  noteChanges: [],
  imports: [],
  records: [],
  writes: [],
  removals: [],
  settledRemovals: [],
  blocked: [],
};

// Compared without the properties that are left undefined
const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const expectPlan = (actual: SyncPlan, expected: Partial<SyncPlan>) =>
  assert.deepEqual(clean(actual), clean({ ...NOTHING, ...expected }));

const mtimeIso = new Date(MTIME).toISOString();

describe("a note and its file", () => {
  test("nothing changed: nothing happens", () => {
    const a = note("Alpha", { tags: ["one"], icon: "Star" });
    const fa = fileOf(a);
    expectPlan(plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(a, fa) }) }), {});
  });

  test("first sync after the update: files written by the published version are only recorded", () => {
    const a = note("Alpha", { tags: ["one"], icon: "Star" });
    const b = note("Beta Note", { body: "", is_draft: true });
    const [fa, fb] = [fileOf(a), fileOf(b)];
    expectPlan(plan({ notes: [a, b], files: [fa, fb] }), {
      records: [
        { id: a.id, record: recordOf(a, fa) },
        { id: b.id, record: recordOf(b, fb) },
      ],
    });
  });

  test("only the file changed: the note takes the edit, the file is left alone", () => {
    const a = note("Alpha");
    const edited = { ...a, body: "edited in the folder" };
    const fa = fileOf(edited);
    expectPlan(plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) }), {
      noteChanges: [
        {
          id: a.id,
          baseHash: noteHash(a),
          body: "edited in the folder",
          updatedAt: mtimeIso,
          record: recordOf(edited, fa),
        },
      ],
    });
  });

  test("tags edited in the file are taken without touching the body", () => {
    // A trailing newline and a heading of its own are not in the file's body as it is read back
    const a = note("Alpha", { body: "# Alpha\n\ntext\n", tags: ["one"] });
    const fa = fileOf({ ...a, tags: ["one", "two"] });
    const result = plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) });
    expectPlan(result, {
      noteChanges: [
        {
          id: a.id,
          baseHash: noteHash(a),
          tags: ["one", "two"],
          updatedAt: mtimeIso,
          record: recordOf({ ...a, tags: ["one", "two"] }, fa),
        },
      ],
    });
    assert.equal("body" in result.noteChanges[0], false);
  });

  test("tags are only taken from a file that states them", () => {
    const a = note("Alpha", { tags: ["keep"] });
    const fa = file("Alpha.md", '---\ntitle: "Alpha"\n---\n\n# Alpha\n\nnew text\n');
    const result = plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) });
    assert.equal(result.noteChanges.length, 1);
    assert.equal(result.noteChanges[0].body, "new text");
    assert.equal(result.noteChanges[0].tags, undefined);
  });

  test("a file that was only reformatted is not an edit", () => {
    const a = note("Alpha", { body: "line one\n\nline two", tags: ["one"] });
    const original = fileOf(a);
    const reformatted = file(
      "Alpha.md",
      [
        "---",
        "layout: post",
        "title: Alpha",
        "date: 2026-01-01 04:00:00",
        "tags:",
        "  - one",
        "---",
        "",
        "",
        "# Alpha",
        "",
        "line one",
        "",
        "line two",
        "",
        "",
      ].join("\r\n"),
    );
    expectPlan(plan({ notes: [a], files: [reformatted], state: stateOf({ [a.id]: recordOf(a, original) }) }), {
      records: [{ id: a.id, record: recordOf(a, reformatted) }],
    });
  });

  test("a changed title, icon or date in the file is not taken, and the file is left alone", () => {
    const a = note("Alpha", { icon: "Star" });
    const edited = file(
      "Alpha.md",
      (fileOf(a).content as string)
        .replace('title: "Alpha"', 'title: "Another"')
        .replace('"Star"', '"Bolt"')
        .replace(/date: .*/, "date: 2020-02-02 02:02:02"),
    );
    // The heading Quick Notes wrote still says Alpha; it does not become part of the text
    expectPlan(plan({ notes: [a], files: [edited], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) }), {
      records: [{ id: a.id, record: recordOf(a, edited) }],
    });
    // The same once the frontmatter is gone altogether, apart from the header it is given again
    const bare = file("Alpha.md", "# Alpha\n\nBody of Alpha\n");
    const result = plan({ notes: [a], files: [bare], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) });
    assert.deepEqual(result.noteChanges, []);
    assert.deepEqual(
      result.writes.map((write) => write.content),
      [serializeNoteToMarkdown(a)],
    );
  });

  test("a file that starts with its own name as a heading does not keep the heading as text", () => {
    const found = file("Idea.md", "# Idea\n\ntext under it\n");
    const result = plan({ notes: [], files: [found] });
    assert.deepEqual(
      result.imports.map(({ title, body }) => ({ title, body })),
      [{ title: "Idea", body: "text under it" }],
    );
    // A heading that is not the title stays
    const other = file("heading-only.md", "# A Heading\n\ntext under it\n");
    assert.equal(plan({ notes: [], files: [other] }).imports[0].body, "# A Heading\n\ntext under it");
  });

  test("only the note changed: the file is rewritten in place", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast", tags: ["new"] };
    const fa = fileOf(before);
    const written = fileOf(a);
    expectPlan(plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(before, fa) }) }), {
      writes: [
        {
          noteId: a.id,
          file: "Alpha.md",
          content: written.content as string,
          expectHash: hashText(fa.content as string),
          record: recordOf(a, written),
        },
      ],
    });
  });

  test("a write keeps frontmatter Quick Notes does not manage", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast" };
    const fa = file(
      "Alpha.md",
      (fileOf(before).content as string).replace("---\n", "---\naliases: [first, second]\nlayout: post\n"),
    );
    const result = plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(before, fa) }) });
    assert.equal(result.writes.length, 1);
    assert.match(result.writes[0].content, /^---\naliases: \[first, second\]\nlayout: post\ntitle: "Alpha"\n/);
    assert.match(result.writes[0].content, /\n# Alpha\n\nedited in Raycast\n$/);
  });

  test("both changed: the file wins and the Raycast version is kept for the Trash", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast" };
    const inFolder = { ...before, body: "edited in the folder" };
    const fa = fileOf(inFolder);
    expectPlan(plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(before, fileOf(before)) }) }), {
      noteChanges: [
        {
          id: a.id,
          baseHash: noteHash(a),
          body: "edited in the folder",
          updatedAt: mtimeIso,
          conflictCopy: { title: "Alpha", content: serializeNoteToMarkdown(a) },
          record: recordOf(inFolder, fa),
        },
      ],
    });
  });

  test("both changed to the same thing: nothing to do but remember it", () => {
    const before = note("Alpha");
    const a = { ...before, body: "same edit" };
    const fa = fileOf(a);
    expectPlan(plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(before, fileOf(before)) }) }), {
      records: [{ id: a.id, record: recordOf(a, fa) }],
    });
  });

  test("no record and they differ: the file wins, as in the published version, with a copy kept", () => {
    const a = note("Alpha", { tags: ["one"] });
    const inFolder = { ...a, body: "what the folder has", tags: ["one", "two"] };
    const fa = fileOf(inFolder);
    expectPlan(plan({ notes: [a], files: [fa] }), {
      noteChanges: [
        {
          id: a.id,
          baseHash: noteHash(a),
          body: "what the folder has",
          tags: ["one", "two"],
          updatedAt: mtimeIso,
          conflictCopy: { title: "Alpha", content: serializeNoteToMarkdown(a) },
          record: recordOf(inFolder, fa),
        },
      ],
    });
  });

  test("an emptied file empties the note only with a copy kept", () => {
    const a = note("Alpha");
    const emptied = file("Alpha.md", "");
    const result = plan({ notes: [a], files: [emptied], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) });
    assert.equal(result.noteChanges.length, 1);
    assert.equal(result.noteChanges[0].body, "");
    assert.deepEqual(result.noteChanges[0].conflictCopy, { title: "Alpha", content: serializeNoteToMarkdown(a) });
  });

  test("a file's time in the future does not put the note's update in the future", () => {
    const a = note("Alpha");
    const fa = file("Alpha.md", fileOf({ ...a, body: "edited" }).content as string, {
      mtimeMs: NOW.getTime() + 86_400_000,
    });
    const result = plan({ notes: [a], files: [fa], state: stateOf({ [a.id]: recordOf(a, fileOf(a)) }) });
    assert.equal(result.noteChanges[0].updatedAt, NOW.toISOString());
  });

  test("a missing file never deletes the note: it is written again", () => {
    const a = note("Alpha");
    const b = note("Beta");
    const written = fileOf(a);
    // ...under the name it had, if that is known
    const numbered = fileOf(b, "Beta-2.md");
    expectPlan(plan({ notes: [a, b], files: [], state: stateOf({ [b.id]: recordOf(b, numbered) }) }), {
      writes: [
        { noteId: a.id, file: "Alpha.md", content: written.content as string, record: recordOf(a, written) },
        { noteId: b.id, file: "Beta-2.md", content: numbered.content as string, record: recordOf(b, numbered) },
      ],
    });
  });

  test("a file found under another spelling of the name is the note's file", () => {
    const a = note("Ideas");
    const fa = fileOf(a, "IDEAS.md");
    expectPlan(plan({ notes: [a], files: [fa] }), { records: [{ id: a.id, record: recordOf(a, fa) }] });
  });

  test("a file without the frontmatter header is given one, as the published sync does", () => {
    const a = note("Gamma", { body: "old", tags: ["stays"] });
    const plain = file("Gamma.md", "no frontmatter at all\n\nsecond paragraph\n");
    const updated = { ...a, body: "no frontmatter at all\n\nsecond paragraph" };
    const written = fileOf(updated);
    expectPlan(plan({ notes: [a], files: [plain] }), {
      noteChanges: [
        {
          id: a.id,
          baseHash: noteHash(a),
          body: updated.body,
          updatedAt: mtimeIso,
          conflictCopy: { title: "Gamma", content: serializeNoteToMarkdown(a) },
          record: recordOf(updated, plain),
        },
      ],
      writes: [
        {
          noteId: a.id,
          file: "Gamma.md",
          content: written.content as string,
          expectHash: hashText(plain.content as string),
          record: recordOf(updated, written),
        },
      ],
    });
    // ...but only by a sync, not by a save
    expectPlan(plan({ mode: "export", notes: [a], files: [plain] }), {});
  });
});

describe("files that belong to no note", () => {
  test("a new file becomes a note and is left exactly as it was found", () => {
    const found = file(
      "Idea.md",
      '---\ntitle: "Idea"\ndate: 2026-03-04 05:06:07\nicon: "Star"\ntags:\n  - x\n  - y\n---\n\n# Idea\n\nfrom the folder\n',
    );
    const imported: Note = {
      id: "new-1",
      title: "Idea",
      icon: "Star",
      body: "from the folder",
      tags: ["x", "y"],
      is_draft: false,
      createdAt: new Date("2026-03-04 05:06:07").toISOString(),
      updatedAt: mtimeIso,
    };
    expectPlan(plan({ notes: [], files: [found] }), {
      imports: [imported],
      records: [{ id: "new-1", record: recordOf(imported, found) }],
    });
  });

  test("a file without frontmatter is named after its file and given the header", () => {
    const found = file("plain.md", "a plain file\n");
    const imported: Note = {
      id: "new-1",
      title: "plain",
      body: "a plain file",
      tags: [],
      is_draft: false,
      createdAt: new Date(BIRTH).toISOString(),
      updatedAt: mtimeIso,
    };
    const written = fileOf(imported);
    expectPlan(plan({ notes: [], files: [found] }), {
      imports: [imported],
      writes: [
        {
          noteId: "new-1",
          file: "plain.md",
          content: written.content as string,
          expectHash: hashText(found.content as string),
          record: recordOf(imported, written),
        },
      ],
    });
  });

  test("a file whose name is not the one its title gives is moved to that name, as before", () => {
    const found = file("Spaced Name.md", "file name with a space\n");
    const result = plan({ notes: [], files: [found] });
    assert.equal(result.imports[0].title, "Spaced Name");
    assert.deepEqual(
      result.writes.map(({ file: name, expectHash, remove }) => ({ name, expectHash, remove })),
      [
        {
          name: "Spaced-Name.md",
          expectHash: undefined,
          remove: { file: "Spaced Name.md", hash: hashText(found.content as string) },
        },
      ],
    );
  });

  test("a title that is taken gets a number, and so does the file", () => {
    const a = note("Alpha");
    const fa = fileOf(a);
    const copy = file("Alpha copy.md", fileOf({ ...a, body: "a different text" }).content as string);
    const result = plan({ notes: [a], files: [fa, copy], state: stateOf({ [a.id]: recordOf(a, fa) }) });
    // The note that has its own file is not touched by a second file claiming its title
    assert.deepEqual(result.noteChanges, []);
    assert.deepEqual(
      result.imports.map(({ title, body }) => ({ title, body })),
      [{ title: "Alpha (1)", body: "a different text" }],
    );
    assert.equal(result.writes.length, 1);
    assert.equal(result.writes[0].file, "Alpha-(1).md");
    assert.match(result.writes[0].content, /^---\ntitle: "Alpha \(1\)"\n/);
    assert.match(result.writes[0].content, /\n# Alpha \(1\)\n\na different text\n$/);
    assert.equal(result.writes[0].remove?.file, "Alpha copy.md");
  });

  test("a file with no usable name still gets a title", () => {
    const result = plan({
      notes: [],
      files: [file(".md", "# A Heading\n\ntext\n"), file("   .md", "just text\n")],
    });
    assert.deepEqual(result.imports.map(({ title }) => title).sort(), ["A Heading", "Untitled note"]);
  });

  test("nothing is imported by a save", () => {
    const found = file("Idea.md", "from the folder\n");
    expectPlan(plan({ mode: "export", notes: [], files: [found] }), {});
  });

  test("a file that could not be read is never imported, changed or removed", () => {
    const a = note("Alpha");
    const result = plan({
      notes: [a],
      files: [{ name: "Alpha.md" }, { name: "Stranger.md" }],
      state: stateOf({}, [{ file: "Stranger.md", fileHash: "abc" }]),
      deleted: [{ title: "Gone", file: "Gone.md" }],
    });
    expectPlan(result, {});
  });
});

describe("saving in Raycast", () => {
  test("the saved note is written over the file it wrote before", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast" };
    const fa = fileOf(before);
    const written = fileOf(a);
    const expected = {
      writes: [
        {
          noteId: a.id,
          file: "Alpha.md",
          content: written.content as string,
          expectHash: hashText(fa.content as string),
          record: recordOf(a, written),
        },
      ],
    };
    const saved = new Map([[a.id, before]]);
    const only = new Set([a.id]);
    // With a record, and without one (right after the update)
    expectPlan(
      plan({ mode: "export", notes: [a], files: [fa], saved, only, state: stateOf({ [a.id]: recordOf(before, fa) }) }),
      expected,
    );
    expectPlan(plan({ mode: "export", notes: [a], files: [fa], saved, only }), expected);
  });

  test("a file with changes Raycast never saw goes to the Trash before it is replaced", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast" };
    const fa = fileOf({ ...before, body: "edited in the folder" });
    for (const state of [stateOf(), stateOf({ [a.id]: recordOf(before, fileOf(before)) })]) {
      const result = plan({
        mode: "export",
        notes: [a],
        files: [fa],
        saved: new Map([[a.id, before]]),
        only: new Set([a.id]),
        state,
      });
      assert.deepEqual(result.noteChanges, []);
      assert.equal(result.writes.length, 1);
      assert.equal(result.writes[0].keepOldInTrash, true);
      assert.equal(result.writes[0].expectHash, hashText(fa.content as string));
      assert.equal(result.writes[0].content, serializeNoteToMarkdown(a));
    }
  });

  test("a renamed note moves to its new name and the old file goes to the Trash", () => {
    const before = note("Old Title");
    const a = { ...before, title: "New Title" };
    const old = fileOf(before);
    const written = fileOf(a);
    const expected = {
      writes: [
        {
          noteId: a.id,
          file: "New-Title.md",
          content: written.content as string,
          remove: { file: "Old-Title.md", hash: hashText(old.content as string) },
          record: recordOf(a, written),
        },
      ],
    };
    const saved = new Map([[a.id, before]]);
    const only = new Set([a.id]);
    expectPlan(
      plan({
        mode: "export",
        notes: [a],
        files: [old],
        saved,
        only,
        state: stateOf({ [a.id]: recordOf(before, old) }),
      }),
      expected,
    );
    // Without a record the file is found under the name the old title gives
    expectPlan(plan({ mode: "export", notes: [a], files: [old], saved, only }), expected);
  });

  test("a new note never takes over a file that is already there", () => {
    const a = note("Ideas");
    const foreign = file("Ideas.md", "someone else's ideas\n");
    const result = plan({
      mode: "export",
      notes: [a],
      files: [foreign],
      saved: new Map([[a.id, undefined]]),
      only: new Set([a.id]),
    });
    assert.deepEqual(
      result.writes.map(({ file: name, expectHash, keepOldInTrash, remove }) => ({
        name,
        expectHash,
        keepOldInTrash,
        remove,
      })),
      [{ name: "Ideas-2.md", expectHash: undefined, keepOldInTrash: undefined, remove: undefined }],
    );
  });

  test("only the saved note is looked at", () => {
    const a = note("Alpha");
    const b = note("Beta");
    const result = plan({
      mode: "export",
      notes: [a, b],
      files: [],
      saved: new Map([[a.id, undefined]]),
      only: new Set([a.id]),
    });
    assert.deepEqual(
      result.writes.map((write) => write.noteId),
      [a.id],
    );
  });

  test("a save never brings changes in from the folder", () => {
    const a = note("Alpha");
    const b = note("Beta");
    const fa = fileOf({ ...a, body: "edited in the folder" });
    const fb = fileOf(b);
    expectPlan(
      plan({
        mode: "export",
        notes: [a, b],
        files: [fa, fb],
        state: stateOf({ [a.id]: recordOf(a, fileOf(a)), [b.id]: recordOf(b, fb) }),
      }),
      {},
    );
  });

  test("the file of a deleted note goes to the Trash", () => {
    const b = note("Beta");
    const fb = fileOf(b);
    const state = stateOf({ [b.id]: recordOf(b, fb) });
    const only = new Set<string>();
    expectPlan(
      plan({
        mode: "export",
        notes: [b],
        files: [file("Alpha-2.md", "x"), fb],
        state,
        only,
        deleted: [{ title: "Alpha", file: "Alpha-2.md" }],
      }),
      { removals: [{ file: "Alpha-2.md" }] },
    );
    // Without a record it is the file the published version would have removed
    expectPlan(
      plan({
        mode: "export",
        notes: [b],
        files: [file("Alpha.md", "x"), fb],
        state,
        only,
        deleted: [{ title: "Alpha" }],
      }),
      { removals: [{ file: "Alpha.md" }] },
    );
    expectPlan(
      plan({
        mode: "export",
        notes: [b],
        files: [file("日本語.md", "x"), fb],
        state,
        only,
        deleted: [{ title: "日本語" }],
      }),
      { removals: [{ file: "日本語.md" }] },
    );
    // Never a file another note has
    expectPlan(plan({ mode: "export", notes: [b], files: [fb], state, only, deleted: [{ title: "beta" }] }), {});
  });
});

describe("names", () => {
  test("two titles that used to share one file get a file each", () => {
    const first = note("What?");
    const second = note("What");
    // The published version wrote both to What.md; the one written last is in it
    const shared = fileOf(second);
    const written = fileOf(first, "What-2.md");
    expectPlan(plan({ notes: [first, second], files: [shared] }), {
      records: [{ id: second.id, record: recordOf(second, shared) }],
      writes: [
        { noteId: first.id, file: "What-2.md", content: written.content as string, record: recordOf(first, written) },
      ],
    });
  });

  test("a title slugify cannot turn into a name moves out of the file called .md", () => {
    const a = note("日本語のメモ");
    const legacy = fileOf(a);
    assert.equal(legacy.name, ".md");
    const written = fileOf(a, "日本語のメモ.md");
    expectPlan(plan({ notes: [a], files: [legacy] }), {
      writes: [
        {
          noteId: a.id,
          file: "日本語のメモ.md",
          content: written.content as string,
          remove: { file: ".md", hash: hashText(legacy.content as string) },
          record: recordOf(a, written),
        },
      ],
    });
  });

  test("on Windows a title with characters it rejects is written under a name it accepts", () => {
    const a = note('Meeting Notes: Q3 "Plan"');
    assert.deepEqual(
      plan({ notes: [a], files: [] }).writes.map((write) => write.file),
      ['Meeting-Notes:-Q3-"Plan".md'],
    );
    assert.deepEqual(
      plan({ notes: [a], files: [], platform: "win32" }).writes.map((write) => write.file),
      ["Meeting-Notes-Q3-Plan.md"],
    );
  });

  test("a file recorded for one note is never handed to another", () => {
    const a = note("Plan");
    const fa = fileOf(a);
    const b = note("plan");
    const result = plan({
      mode: "export",
      notes: [a, b],
      files: [fa],
      state: stateOf({ [a.id]: recordOf(a, fa) }),
      saved: new Map([[b.id, undefined]]),
      only: new Set([b.id]),
    });
    assert.deepEqual(
      result.writes.map(({ noteId, file: name }) => ({ noteId, name })),
      [{ noteId: b.id, name: "plan-2.md" }],
    );
  });

  test("a file renamed in the folder is found by its title and put back under the note's name", () => {
    const a = note("Shopping List");
    const original = fileOf(a);
    const renamed = file("Groceries.md", original.content as string);
    expectPlan(plan({ notes: [a], files: [renamed], state: stateOf({ [a.id]: recordOf(a, original) }) }), {
      writes: [
        {
          noteId: a.id,
          file: "Shopping-List.md",
          content: original.content as string,
          remove: { file: "Groceries.md", hash: hashText(original.content as string) },
          record: recordOf(a, original),
        },
      ],
    });
  });

  test("a renamed file that says something else is taken, and what the note said is kept", () => {
    const a = note("Shopping List", { body: "milk" });
    const original = fileOf(a);
    const renamed = file("Groceries.md", (original.content as string).replace("milk", "milk and eggs"));
    const result = plan({ notes: [a], files: [renamed], state: stateOf({ [a.id]: recordOf(a, original) }) });
    assert.deepEqual(
      result.noteChanges.map(({ body, conflictCopy }) => ({ body, kept: conflictCopy?.content })),
      [{ body: "milk and eggs", kept: original.content }],
    );
    assert.deepEqual(
      result.writes.map(({ file: name, remove }) => ({ name, remove: remove?.file })),
      [{ name: "Shopping-List.md", remove: "Groceries.md" }],
    );
  });

  test("a one-off export does not take a file under another name for a note's own", () => {
    const a = note("Shopping List");
    const kept = file("Shopping-List (v1).md", fileOf({ ...a, body: "an older text" }).content as string);
    const exported = { mode: "export" as const, notes: [a], saved: new Map([[a.id, a]]), only: new Set([a.id]) };

    const once = plan({ ...exported, files: [kept], claimByTitle: false });
    assert.deepEqual(
      once.writes.map(({ file: name, remove }) => ({ name, remove })),
      [{ name: "Shopping-List.md", remove: undefined }],
    );
    assert.deepEqual(once.removals, []);
    // A save to the Auto Save folder does: there the file is the note's, left under an older name
    assert.equal(plan({ ...exported, files: [kept] }).writes[0].remove?.file, "Shopping-List (v1).md");
  });

  test("an edit under another file name is taken and the file moves to the note's name", () => {
    const a = note("Renamed In Raycast", { body: "raycast body", tags: ["a"] });
    const found = file(
      "old-name.md",
      '---\ntitle: "Renamed In Raycast"\ntags: ["a", "b"]\n---\n\n# Renamed In Raycast\n\nfile body\n',
    );
    const result = plan({ notes: [a], files: [found] });
    assert.deepEqual(
      result.noteChanges.map(({ body, tags }) => ({ body, tags })),
      [{ body: "file body", tags: ["a", "b"] }],
    );
    assert.deepEqual(
      result.writes.map(({ file: name, remove }) => ({ name, remove: remove?.file })),
      [{ name: "Renamed-In-Raycast.md", remove: "old-name.md" }],
    );
    assert.equal(result.writes[0].record.noteHash, noteHash({ ...a, body: "file body", tags: ["a", "b"] }));
  });
});

describe("runs that were cut short", () => {
  test("a file that could not be moved to the Trash is tried again and never imported", () => {
    const leftover = file("Gone.md", "left behind\n");
    const removal = { file: "Gone.md", fileHash: hashText(leftover.content as string) };
    expectPlan(plan({ notes: [], files: [leftover], state: stateOf({}, [removal]) }), {
      removals: [{ file: "Gone.md", hash: removal.fileHash }],
    });
    // Changed since: it is an ordinary file again
    const edited = file("Gone.md", "edited after all\n");
    const result = plan({ notes: [], files: [edited], state: stateOf({}, [removal]) });
    assert.deepEqual(result.settledRemovals, [removal]);
    assert.deepEqual(result.removals, []);
    assert.equal(result.imports.length, 1);
    // Gone by other means
    expectPlan(plan({ notes: [], files: [], state: stateOf({}, [removal]) }), { settledRemovals: [removal] });
  });

  test("a write that never started is simply done", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast" };
    const fa = fileOf(before);
    const result = plan({
      notes: [a],
      files: [fa],
      state: stateOf({ [a.id]: { ...recordOf(before, fa), pending: true } }),
    });
    assert.equal(result.writes.length, 1);
    assert.equal(result.writes[0].keepOldInTrash, undefined);
    assert.equal(result.writes[0].content, serializeNoteToMarkdown(a));
  });

  test("a write that finished only needs remembering", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast" };
    const fa = fileOf(a);
    expectPlan(
      plan({
        notes: [a],
        files: [fa],
        state: stateOf({ [a.id]: { ...recordOf(before, fileOf(before)), pending: true } }),
      }),
      { records: [{ id: a.id, record: recordOf(a, fa) }] },
    );
  });

  test("a half-written file is not read as an edit: it goes to the Trash and is written again", () => {
    const before = note("Alpha");
    const a = { ...before, body: "edited in Raycast, a long text" };
    const half = file("Alpha.md", (fileOf(a).content as string).slice(0, 60));
    for (const record of [
      { ...recordOf(before, fileOf(before)), pending: true },
      { file: "Alpha.md", fileHash: "", fileSem: "", noteHash: "", pending: true },
    ]) {
      const result = plan({ notes: [a], files: [half], state: stateOf({ [a.id]: record }) });
      assert.deepEqual(result.noteChanges, []);
      assert.equal(result.writes.length, 1);
      assert.equal(result.writes[0].keepOldInTrash, true);
      assert.equal(result.writes[0].content, serializeNoteToMarkdown(a));
    }
  });

  test("a note saved again before its last write was noted down is written over what Raycast wrote", () => {
    const first = note("Alpha");
    const second = { ...first, body: "second" };
    const third = { ...first, body: "third" };
    // The write of "second" finished, but was never noted down
    const fa = fileOf(second);
    const state = stateOf({ [first.id]: { ...recordOf(first, fileOf(first)), pending: true } });
    expectPlan(
      plan({
        mode: "export",
        notes: [third],
        files: [fa],
        state,
        saved: new Map([[third.id, second]]),
        only: new Set([third.id]),
      }),
      {
        writes: [
          {
            noteId: third.id,
            file: "Alpha.md",
            content: serializeNoteToMarkdown(third),
            expectHash: hashText(fa.content as string),
            record: recordOf(third, fileOf(third)),
          },
        ],
      },
    );
    // A sync cannot tell where the file's text came from, so it keeps it in the Trash
    const syncing = plan({ notes: [third], files: [fa], state });
    assert.deepEqual(syncing.noteChanges, []);
    assert.equal(syncing.writes.length, 1);
    assert.equal(syncing.writes[0].keepOldInTrash, true);
    assert.equal(syncing.writes[0].content, serializeNoteToMarkdown(third));
  });

  test("a move to a new name that stopped half way is finished without a duplicate", () => {
    const before = note("Old Title");
    const a = { ...before, title: "New Title" };
    const old = fileOf(before);
    const written = fileOf(a);
    const oldHash = hashText(old.content as string);
    // What is noted down before a move starts: where the note is going, and what it leaves
    const state = stateOf({ [a.id]: { file: written.name, fileHash: "", fileSem: "", noteHash: "", pending: true } }, [
      { file: old.name, fileHash: oldHash, note: a.id },
    ]);

    // The new file is there, the old one was not removed yet
    expectPlan(plan({ notes: [a], files: [old, written], state }), {
      records: [{ id: a.id, record: recordOf(a, written) }],
      removals: [{ file: "Old-Title.md", hash: oldHash }],
    });
    // The new file was never written: the old one is still the note's, and the move is done again
    expectPlan(plan({ notes: [a], files: [old], state }), {
      writes: [
        {
          noteId: a.id,
          file: "New-Title.md",
          content: written.content as string,
          remove: { file: "Old-Title.md", hash: oldHash },
          record: recordOf(a, written),
        },
      ],
    });
    // The new file was cut off half way: it is not read as an edit, and not as another note
    const half = file("New-Title.md", (written.content as string).slice(0, 40));
    const redone = plan({ notes: [a], files: [old, half], state });
    assert.deepEqual(redone.imports, []);
    assert.deepEqual(redone.noteChanges, []);
    assert.deepEqual(redone.removals, [{ file: "Old-Title.md", hash: oldHash }]);
    assert.equal(redone.writes.length, 1);
    assert.equal(redone.writes[0].keepOldInTrash, true);
    assert.equal(redone.writes[0].content, written.content);
    // The note was deleted in the meantime: the old file goes the way a deleted note's file does
    expectPlan(plan({ notes: [], files: [old], state: stateOf({}, state.removals) }), {
      removals: [{ file: "Old-Title.md", hash: oldHash }],
    });
    // The old file was edited in the meantime: it is not rubbish any more, but a note of its own
    const kept = file("Old-Title.md", (old.content as string).replace("Body of", "Much better body of"));
    const both = plan({ notes: [a], files: [kept, written], state });
    assert.deepEqual(both.settledRemovals, state.removals);
    assert.deepEqual(both.removals, []);
    assert.deepEqual(
      both.imports.map((imported) => [imported.title, imported.body]),
      [["Old Title", "Much better body of Old Title"]],
    );
    assert.deepEqual(both.records, [
      { id: a.id, record: recordOf(a, written) },
      { id: "new-1", record: recordOf(both.imports[0], kept) },
    ]);
  });

  test("an edit to a file that was about to be moved is taken, not thrown away with the move", () => {
    // Alpha's file had been renamed in the folder and was being put back under the note's
    // name when the run stopped; then the file was edited
    const a = note("Alpha");
    const edited = { ...a, body: "edited in the folder" };
    const found = fileOf(edited, "Renamed.md");
    expectPlan(
      plan({
        notes: [a],
        files: [found],
        state: stateOf({ [a.id]: { file: "Alpha.md", fileHash: "", fileSem: "", noteHash: "", pending: true } }),
      }),
      {
        noteChanges: [
          {
            id: a.id,
            baseHash: noteHash(a),
            body: "edited in the folder",
            updatedAt: mtimeIso,
            conflictCopy: { title: "Alpha", content: serializeNoteToMarkdown(a) },
            record: recordOf(edited, found),
          },
        ],
        writes: [
          {
            noteId: a.id,
            file: "Alpha.md",
            content: found.content as string,
            remove: { file: "Renamed.md", hash: hashText(found.content as string) },
            record: recordOf(edited, fileOf(edited)),
          },
        ],
      },
    );
  });
});

describe("things that are not files", () => {
  test("a folder that has a note's name is not the note's file, and its name is not given out", () => {
    const a = note("Alpha");
    const b = note("Beta");
    const fb = fileOf(b);
    const result = plan({
      notes: [a, b],
      files: [{ name: "Alpha.md", notAFile: true }, { name: "Gamma.md", notAFile: true }, fb],
      state: stateOf({ [b.id]: recordOf(b, fb) }),
    });
    assert.deepEqual(
      result.writes.map((write) => [write.noteId, write.file, write.expectHash]),
      [[a.id, "Alpha-2.md", undefined]],
    );
    assert.deepEqual(result.imports, []);
    assert.deepEqual(result.removals, []);
    assert.deepEqual(result.blocked, []);
  });

  test("a note whose file was replaced by a folder is written under another name", () => {
    const a = note("Alpha");
    const fa = fileOf(a);
    const result = plan({
      notes: [a],
      files: [{ name: "Alpha.md", notAFile: true }],
      state: stateOf({ [a.id]: recordOf(a, fa) }),
    });
    assert.deepEqual(
      result.writes.map((write) => [write.file, write.remove]),
      [["Alpha-2.md", undefined]],
    );
    assert.deepEqual(result.removals, []);
  });

  test("a folder named like the file of a deleted note is not sent to the Trash", () => {
    const a = note("Alpha");
    const fa = fileOf(a);
    const removal: PendingRemoval = { file: "Alpha.md", fileHash: hashText(fa.content ?? "") };
    const result = plan({
      notes: [],
      files: [{ name: "Alpha.md", notAFile: true }],
      state: stateOf({}, [removal]),
      deleted: [{ title: "Alpha", file: "Alpha.md" }],
    });
    assert.deepEqual(result.removals, []);
    assert.deepEqual(result.imports, []);
  });
});
