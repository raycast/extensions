// The AI tools as Raycast calls them: the files in src/tools and the reader of mentioned
// notes, with Raycast replaced by the stand-in in mocks/ and the data in real files.
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { serializeNoteToMarkdown } from "../src/lib/frontmatter";
import type { Note, Tag } from "../src/lib/types";
import readMentionedNote from "../src/read-note";
import { dataPaths } from "../src/services/config";
import { refreshStore, settle } from "../src/services/store";
import { FOLDER_AWAY } from "../src/storage/session";
import { readStore, transact } from "../src/storage/store";
import appendToNote, { confirmation as confirmAppend } from "../src/tools/append-to-note";
import createNote from "../src/tools/create-note";
import deleteNote, { confirmation as confirmDelete } from "../src/tools/delete-note";
import getNote from "../src/tools/get-note";
import listTags from "../src/tools/list-tags";
import searchMentions from "../src/tools/search-note-mentions";
import searchNotes from "../src/tools/search-notes";
import updateNote, { confirmation as confirmUpdate } from "../src/tools/update-note";
import { colors } from "../src/utils/utils";
import { alerts, resetRaycast, toasts, trashed } from "./mocks/raycast-api";
import { tempDir } from "./helpers/temp";

let support = "";
let folder = "";

beforeEach(() => {
  const root = tempDir("tools");
  support = path.join(root, "support");
  folder = path.join(root, "folder");
  fs.mkdirSync(support);
  fs.mkdirSync(folder);
  process.env.QUICK_NOTES_TEST_SUPPORT_PATH = support;
  process.env.QUICK_NOTES_TEST_FOLDER = folder;
  resetRaycast();
  refreshStore();
});

afterEach(async () => {
  await settle();
});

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

/** Puts notes and tags in place the way a command would have left them, files included. */
const seed = async (notes: Note[], tags: Tag[] = []): Promise<void> => {
  transact(dataPaths(), (draft) => {
    draft.notes = notes.map((item) => ({ ...item }));
    draft.tags = tags.map((tag) => ({ ...tag }));
  });
  refreshStore();
  for (const item of notes) {
    fs.writeFileSync(path.join(folder, `${item.title}.md`), serializeNoteToMarkdown(item));
  }
};

const notes = (): Note[] => readStore(dataPaths()).notes;
const stored = (title: string): Note => {
  const found = notes().find((item) => item.title === title);
  assert.ok(found, `no note titled ${title}`);
  return found;
};
const files = (): string[] => fs.readdirSync(folder).sort();
const file = (name: string): string => fs.readFileSync(path.join(folder, name), "utf8");
const notesFile = (): string => fs.readFileSync(dataPaths().notes, "utf8");

const message = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return assert.fail("expected the tool to refuse");
};

describe("the manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
  const tools: { name: string; functionalities?: string[] }[] = manifest.tools;

  test("every tool has its file, and every file in src/tools is a tool", () => {
    const declared = tools.map((tool) => `${tool.name}.ts`).sort();
    assert.deepEqual(fs.readdirSync(path.join(process.cwd(), "src", "tools")).sort(), declared);
  });

  test("the tools that change something a note already holds ask first", async () => {
    const asking: string[] = [];
    for (const tool of tools) {
      const module = await import(`../src/tools/${tool.name}.ts`);
      assert.equal(typeof module.default, "function", tool.name);
      if (typeof module.confirmation === "function") {
        asking.push(tool.name);
      }
    }
    assert.deepEqual(asking, ["append-to-note", "update-note", "delete-note"]);
  });

  test("the @ menu has its search, and mentioned notes have their reader", () => {
    assert.deepEqual(
      tools.filter((tool) => tool.functionalities?.includes("AI mention search")).map((tool) => tool.name),
      ["search-note-mentions"],
    );
    assert.equal(manifest.resourceProvider, "read-note");
    assert.ok(fs.existsSync(path.join(process.cwd(), "src", "read-note.ts")));
  });

  test("the commands people have hotkeys and aliases for are all still there", () => {
    assert.deepEqual(
      manifest.commands.map((command: { name: string }) => command.name),
      ["index", "create", "manage-tags", "search", "export", "import-notes", "sync"],
    );
    assert.deepEqual(
      manifest.preferences.map((preference: { name: string }) => preference.name),
      ["fileLocation"],
    );
  });

  test("the evals only speak of tools the AI has", () => {
    const evals = fs.readFileSync(path.join(process.cwd(), "ai.yaml"), "utf8");
    const forTheAI = new Set(
      tools.filter((tool) => !tool.functionalities?.includes("AI mention search")).map((tool) => tool.name),
    );
    const named = [
      // "- callsTool: name" and "callsTool: name" under "not:"
      ...evals.matchAll(/^\s+(?:- )?callsTool: (\S+)\s*$/gm),
      // "callsTool:" followed by "name: name"
      ...evals.matchAll(/^\s+(?:- )?callsTool:\s*\n\s+name: (\S+)\s*$/gm),
      // The tools an eval gives an answer for, listed under "mocks:"
      ...evals.matchAll(/^ {6}([a-z][a-z-]+):\s*$/gm),
    ].map((match) => match[1]);
    assert.ok(named.length >= 40, `only ${named.length} tool names were found in ai.yaml`);
    for (const name of named) {
      assert.ok(forTheAI.has(name), `ai.yaml speaks of "${name}", which is not a tool the AI has`);
    }
    for (const name of forTheAI) {
      assert.ok(named.includes(name), `no eval covers ${name}`);
    }

    const inputs = [...evals.matchAll(/^ {2}- input: (.*)$/gm)].map((match) => match[1]);
    assert.ok(inputs.length >= 10, `only ${inputs.length} evals were found`);
    for (const input of inputs) {
      assert.match(input, /^"@quick-notes /, "an eval addresses the extension");
    }
  });
});

describe("reading", () => {
  test("search-notes finds notes and hands out their ids", async () => {
    await seed([note("Alpha", { tags: ["work"] }), note("Beta")]);
    const result = await searchNotes({ query: "alpha" });
    assert.equal(result.total, 1);
    assert.deepEqual(
      result.notes.map((found) => [found.id, found.title, found.tags, found.excerpt]),
      [["id-Alpha", "Alpha", ["work"], "Body of Alpha"]],
    );
    assert.equal((await searchNotes({})).total, 2);
    assert.equal((await searchNotes({ tag: "work" })).total, 1);
    // Called with no arguments at all, which is what a tool gets when the AI passes none
    assert.equal((await searchNotes(undefined as never)).total, 2);
    assert.equal((await searchMentions(undefined as never)).length, 2);
  });

  test("get-note reads the whole note", async () => {
    await seed([note("Alpha", { body: "Line one\n\nLine two" })]);
    const read = await getNote({ id: "id-Alpha" });
    assert.equal(read.title, "Alpha");
    assert.equal(read.body, "Line one\n\nLine two");
    assert.match(await message(getNote({ id: "id-Gone" })), /There is no note with the id "id-Gone"/);
  });

  test("list-tags counts the notes of each tag", async () => {
    await seed([note("Alpha", { tags: ["work"] }), note("Beta")], [{ name: "work", color: "red" }]);
    assert.deepEqual(await listTags(), { tags: [{ name: "work", notes: 1 }], untagged: 1 });
  });

  test("a change made by another command is seen at once", async () => {
    await seed([note("Alpha")]);
    assert.equal((await searchNotes({})).total, 1);
    // Another command writes while this one is still loaded
    transact(dataPaths(), (draft) => {
      draft.notes.push(note("Beta"));
    });
    assert.equal((await searchNotes({})).total, 2);
    assert.equal((await getNote({ id: "id-Beta" })).title, "Beta");
  });

  test("reading shows nothing to the user and changes nothing", async () => {
    await seed([note("Alpha", { tags: ["work"] })]);
    const before = notesFile();
    await searchNotes({ query: "alpha" });
    await getNote({ id: "id-Alpha" });
    await listTags();
    await searchMentions({ query: "" });
    assert.equal(notesFile(), before);
    assert.deepEqual(files(), ["Alpha.md"]);
    assert.deepEqual([toasts, alerts, trashed], [[], [], []]);
  });
});

describe("create-note", () => {
  test("saves the note and writes its Markdown file before it answers", async () => {
    const created = await createNote({ title: "Alpha", body: "Some text", tags: ["ideas"] });

    assert.equal(created.note.title, "Alpha");
    assert.equal(created.remark, undefined);
    const saved = stored("Alpha");
    assert.equal(saved.id, created.note.id);
    assert.equal(saved.body, "Some text");
    assert.deepEqual(saved.tags, ["ideas"]);
    assert.equal(saved.is_draft, false);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(saved));

    const { tags } = readStore(dataPaths());
    assert.deepEqual(
      tags.map((tag) => tag.name),
      ["ideas"],
    );
    assert.ok(colors.some((color) => color.name === tags[0].color));
    assert.deepEqual([toasts, alerts], [[], []], "the AI reports, not Quick Notes");
  });

  test("leaves the notes that exist alone, also when the title is taken", async () => {
    await seed([note("Alpha")]);
    const before = file("Alpha.md");
    const created = await createNote({ title: "Alpha", body: "Another one" });

    assert.equal(created.note.title, "Alpha (1)");
    assert.match(created.remark ?? "", /this one is called "Alpha \(1\)"/);
    assert.deepEqual(stored("Alpha"), note("Alpha"));
    assert.equal(file("Alpha.md"), before);
    assert.deepEqual(files(), ["Alpha-(1).md", "Alpha.md"]);
    assert.deepEqual(trashed, []);
  });

  test("the note is saved when the Auto Save folder is away, and the AI is told about the folder", async () => {
    fs.rmSync(folder, { recursive: true });
    const created = await createNote({ title: "Alpha" });
    assert.equal(created.remark, FOLDER_AWAY);
    assert.equal(stored("Alpha").id, created.note.id);
  });

  test("works without an Auto Save folder", async () => {
    delete process.env.QUICK_NOTES_TEST_FOLDER;
    const created = await createNote({ title: "Alpha" });
    assert.equal(created.remark, undefined);
    assert.equal(stored("Alpha").id, created.note.id);
    assert.deepEqual(files(), []);
  });

  test("a note that cannot be created is not created", async () => {
    await seed([note("Alpha")]);
    const before = notesFile();
    assert.match(await message(createNote({ title: " " })), /A note needs a title/);
    assert.equal(notesFile(), before);
  });
});

describe("append-to-note", () => {
  test("asks first, naming the note that is really meant", async () => {
    await seed([note("Alpha")]);
    assert.deepEqual(await confirmAppend({ id: "id-Alpha", text: "- one more\n" }), {
      message: "Add this text to the end of the note?",
      info: [
        { name: "Note", value: "Alpha" },
        { name: "Text to Add", value: "- one more" },
      ],
    });
    assert.deepEqual(stored("Alpha"), note("Alpha"), "asking changes nothing");
  });

  test("adds the text and updates the file", async () => {
    await seed([note("Alpha")]);
    const written = await appendToNote({ id: "id-Alpha", text: "More text" });
    assert.equal(written.note.title, "Alpha");
    assert.equal(stored("Alpha").body, "Body of Alpha\n\nMore text");
    assert.notEqual(stored("Alpha").updatedAt, note("Alpha").updatedAt);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")));
    assert.deepEqual(files(), ["Alpha.md"]);
    assert.deepEqual(trashed, []);
  });

  test("a note that is not there: nothing to confirm, and the tool says what is wrong", async () => {
    await seed([note("Alpha")]);
    assert.equal(await confirmAppend({ id: "id-Gone", text: "More" }), undefined);
    assert.match(await message(appendToNote({ id: "id-Gone", text: "More" })), /Find the note with search-notes/);
    assert.equal(await confirmAppend({ id: "id-Alpha", text: "  " }), undefined);
    assert.match(await message(appendToNote({ id: "id-Alpha", text: "  " })), /There is no text to add/);
    assert.deepEqual(stored("Alpha"), note("Alpha"));
  });
});

describe("update-note", () => {
  test("tags are changed without asking", async () => {
    await seed([note("Alpha", { tags: ["old"] })], [{ name: "old", color: "red" }]);
    assert.equal(await confirmUpdate({ id: "id-Alpha", addTags: ["new"], removeTags: ["old"] }), undefined);

    const updated = await updateNote({ id: "id-Alpha", addTags: ["new"], removeTags: ["old"] });
    assert.deepEqual(updated.changed, ["tags"]);
    assert.deepEqual(stored("Alpha").tags, ["new"]);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")));
  });

  test("a new title is asked about as an ordinary change", async () => {
    await seed([note("Alpha")]);
    assert.deepEqual(await confirmUpdate({ id: "id-Alpha", title: "Beta", addTags: ["work"] }), {
      style: "regular",
      message: "Rename this note?",
      info: [
        { name: "Note", value: "Alpha" },
        { name: "New Title", value: "Beta" },
        { name: "New Text", value: undefined },
        { name: "Tags Added", value: "work" },
        { name: "Tags Removed", value: undefined },
      ],
    });
  });

  test("replacing the text is asked about as something that cannot be taken back", async () => {
    await seed([note("Alpha", { tags: ["old"] })]);
    assert.deepEqual(await confirmUpdate({ id: "Alpha", body: "All new", removeTags: ["old"] }), {
      style: "destructive",
      message: "Replace the text of this note? What it says now is overwritten.",
      info: [
        { name: "Note", value: "Alpha" },
        { name: "New Title", value: undefined },
        { name: "New Text", value: "All new" },
        { name: "Tags Added", value: undefined },
        { name: "Tags Removed", value: "old" },
      ],
    });
    assert.deepEqual(stored("Alpha"), note("Alpha", { tags: ["old"] }), "asking changes nothing");
  });

  test("a text that was passed is asked about even when the note says the same right now", async () => {
    await seed([note("Alpha")]);
    const same = stored("Alpha").body;
    assert.deepEqual(await confirmUpdate({ id: "id-Alpha", title: "Beta", body: same }), {
      style: "destructive",
      message: "Replace the text of this note? What it says now is overwritten.",
      info: [
        { name: "Note", value: "Alpha" },
        { name: "New Title", value: "Beta" },
        { name: "New Text", value: same },
        { name: "Tags Added", value: undefined },
        { name: "Tags Removed", value: undefined },
      ],
    });
    assert.notEqual(await confirmUpdate({ id: "id-Alpha", body: same, addTags: ["work"] }), undefined);

    // Why: the note is edited before the answer is in, and the tool then writes the text it was given
    transact(dataPaths(), (draft) => {
      draft.notes[0].body = `${same}\n\nadded in the meantime`;
    });
    const updated = await updateNote({ id: "id-Alpha", title: "Beta", body: same });
    assert.deepEqual(updated.changed, ["title", "text"]);
  });

  test("renaming moves the Markdown file along", async () => {
    await seed([note("Alpha")]);
    const updated = await updateNote({ id: "id-Alpha", title: "Beta", body: "All new" });
    assert.deepEqual(updated.changed, ["title", "text"]);
    assert.equal(updated.note.title, "Beta");
    assert.equal(stored("Beta").body, "All new");
    assert.equal(stored("Beta").id, "id-Alpha");
    assert.deepEqual(files(), ["Beta.md"]);
    assert.equal(file("Beta.md"), serializeNoteToMarkdown(stored("Beta")));
    assert.deepEqual(
      trashed.map((trashedPath) => path.basename(trashedPath)),
      ["Alpha.md"],
    );
  });

  test("what cannot be done is not asked about, and the tool says why", async () => {
    await seed([note("Alpha"), note("Beta")]);
    const before = notesFile();
    assert.equal(await confirmUpdate({ id: "id-Alpha", title: "Beta" }), undefined);
    assert.match(await message(updateNote({ id: "id-Alpha", title: "Beta" })), /Another note is called "Beta" already/);
    assert.equal(notesFile(), before);
  });
});

describe("delete-note", () => {
  test("asks first, as something that cannot be taken back, showing which note it is", async () => {
    await seed([note("Alpha", { tags: ["work", "home"], body: "First line\nSecond line" })]);
    assert.deepEqual(await confirmDelete({ id: "id-Alpha" }), {
      style: "destructive",
      message: "Delete this note?",
      info: [
        { name: "Note", value: "Alpha" },
        { name: "Tags", value: "work, home" },
        { name: "Text", value: "First line Second line" },
        { name: "Markdown File", value: "Moved to the Trash" },
      ],
    });
    assert.deepEqual(stored("Alpha").title, "Alpha", "asking deletes nothing");
  });

  test("without an Auto Save folder there is no file to speak of", async () => {
    await seed([note("Alpha", { body: "" })]);
    delete process.env.QUICK_NOTES_TEST_FOLDER;
    assert.deepEqual(await confirmDelete({ id: "id-Alpha" }), {
      style: "destructive",
      message: "Delete this note?",
      info: [
        { name: "Note", value: "Alpha" },
        { name: "Tags", value: undefined },
        { name: "Text", value: undefined },
        { name: "Markdown File", value: undefined },
      ],
    });
  });

  test("a long note is shown by its beginning", async () => {
    await seed([note("Alpha", { body: "word ".repeat(100) })]);
    const asked = await confirmDelete({ id: "id-Alpha" });
    const text = asked?.info?.find((row) => row.name === "Text")?.value ?? "";
    assert.ok(text.startsWith("word word"));
    assert.ok(text.endsWith("… (299 more characters)"), text);
  });

  test("deletes that one note and moves its file to the Trash", async () => {
    await seed([note("Alpha"), note("Beta")]);
    const result = await deleteNote({ id: "id-Alpha" });
    assert.equal(result.deleted.title, "Alpha");
    assert.equal(result.remark, undefined);
    assert.deepEqual(
      notes().map((item) => item.title),
      ["Beta"],
    );
    assert.deepEqual(files(), ["Beta.md"]);
    assert.deepEqual(
      trashed.map((trashedPath) => path.basename(trashedPath)),
      ["Alpha.md"],
    );
  });

  test("a note that is not there: nothing to confirm, nothing deleted", async () => {
    await seed([note("Alpha")]);
    assert.equal(await confirmDelete({ id: "id-Gone" }), undefined);
    assert.match(await message(deleteNote({ id: "id-Gone" })), /There is no note with the id "id-Gone"/);
    assert.deepEqual(
      notes().map((item) => item.title),
      ["Alpha"],
    );
    assert.deepEqual(trashed, []);
  });
});

describe("mentions", () => {
  test("the @ menu lists the notes, and a note picked there can be read", async () => {
    await seed([note("Alpha", { tags: ["work"] }), note("Beta")]);
    const items = await searchMentions({ query: "alpha" });
    assert.deepEqual(
      items.map((item) => [item.title, item.uri]),
      [["Alpha", "quick-notes://note/id-Alpha"]],
    );

    const text = await readMentionedNote({ uri: items[0].uri ?? "" });
    assert.equal(text, items[0].content);
    assert.match(text, /^# Alpha\n/);
    assert.match(text, /- Note id: id-Alpha\n/);
    assert.match(text, /Body of Alpha$/);
  });

  test("the id a mentioned note shows is one the tools take", async () => {
    await seed([note("Alpha")]);
    const [item] = await searchMentions({ query: "" });
    const id = /- Note id: (.+)/.exec(await readMentionedNote({ uri: item.uri ?? "" }))?.[1] ?? "";
    await appendToNote({ id, text: "Added through a mention" });
    assert.equal(stored("Alpha").body, "Body of Alpha\n\nAdded through a mention");
    // The address itself is understood as well
    assert.equal((await getNote({ id: item.uri ?? "" })).title, "Alpha");
  });

  test("a note deleted after it was mentioned reads as a sentence, not as an error", async () => {
    await seed([note("Alpha")]);
    const [item] = await searchMentions({ query: "" });
    await deleteNote({ id: "id-Alpha" });
    assert.match(await readMentionedNote({ uri: item.uri ?? "" }), /not in Quick Notes any more/);
  });
});

describe("when the notes file cannot be read", () => {
  beforeEach(async () => {
    await seed([note("Alpha")]);
    fs.writeFileSync(dataPaths().notes, "[{ not json");
  });

  test("every tool says so instead of acting as if there were no notes", async () => {
    const attempts: [string, () => Promise<unknown>][] = [
      ["search-notes", () => searchNotes({ query: "alpha" })],
      ["get-note", () => getNote({ id: "id-Alpha" })],
      ["list-tags", () => listTags()],
      ["create-note", () => createNote({ title: "Beta" })],
      ["append-to-note", () => appendToNote({ id: "id-Alpha", text: "More" })],
      ["update-note", () => updateNote({ id: "id-Alpha", title: "Beta" })],
      ["delete-note", () => deleteNote({ id: "id-Alpha" })],
      ["search-note-mentions", () => searchMentions({ query: "" })],
      ["read-note", () => readMentionedNote({ uri: "quick-notes://note/id-Alpha" })],
    ];
    for (const [name, attempt] of attempts) {
      assert.match(
        await message(attempt()),
        /^Quick Notes can't read its notes file because .+\. Open View Notes to restore a backup\.$/,
        name,
      );
    }
  });

  test("nothing is written or moved", async () => {
    await message(createNote({ title: "Beta" }));
    await message(deleteNote({ id: "id-Alpha" }));

    assert.equal(notesFile(), "[{ not json");
    assert.deepEqual(files(), ["Alpha.md"]);
    assert.deepEqual(trashed, []);
  });

  test("a change to a note is still asked about, with what was passed: the file may be readable a moment later", async () => {
    assert.deepEqual(await confirmAppend({ id: "id-Alpha", text: "More" }), {
      message: "Add this text to the end of the note?",
      info: [
        { name: "Note", value: "id-Alpha" },
        { name: "Text to Add", value: "More" },
      ],
    });
    assert.deepEqual(await confirmUpdate({ id: "id-Alpha", body: "New" }), {
      style: "destructive",
      message: "Replace the text of this note? What it says now is overwritten.",
      info: [
        { name: "Note", value: "id-Alpha" },
        { name: "New Title", value: undefined },
        { name: "New Text", value: "New" },
      ],
    });
    assert.deepEqual(await confirmUpdate({ id: "id-Alpha", title: "Beta" }), {
      style: "regular",
      message: "Rename this note?",
      info: [
        { name: "Note", value: "id-Alpha" },
        { name: "New Title", value: "Beta" },
        { name: "New Text", value: undefined },
      ],
    });
    assert.equal(await confirmUpdate({ id: "id-Alpha", addTags: ["work"] }), undefined, "tags are never asked about");
    assert.deepEqual(await confirmDelete({ id: "id-Alpha" }), {
      style: "destructive",
      message: "Delete this note?",
      info: [{ name: "Note", value: "id-Alpha" }],
    });

    // The file is whole again before the answer is in: the tool runs, and it was asked about
    fs.writeFileSync(dataPaths().notes, JSON.stringify([note("Alpha")]));
    assert.equal((await deleteNote({ id: "id-Alpha" })).deleted.title, "Alpha");
  });
});
