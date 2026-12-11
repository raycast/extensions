// What the commands do when an action is taken: the change, the Markdown folder, and what
// the user is told. Raycast is replaced by the stand-in in mocks/, the data is real files.
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { NoteValues } from "../src/lib/edits";
import { serializeNoteToMarkdown } from "../src/lib/frontmatter";
import type { Note, Tag } from "../src/lib/types";
import { dataPaths } from "../src/services/config";
import {
  autosaveNoteForm,
  clearNoteSummary,
  copyNote,
  deleteAllNotes,
  deleteNote,
  duplicateNote,
  openNoteExternally,
  openNoteForm,
  submitNoteForm,
  summarizeNote,
  toggleNoteTag,
  togglePinNote,
} from "../src/services/notes";
import {
  backupKind,
  backups,
  recoverFromBackup,
  restoreFromBackup,
  restoreOverNotes,
  startWithNoNotes,
} from "../src/services/recovery";
import { catchUp, change, getStore, refreshStore, settle, subscribe } from "../src/services/store";
import { suggestTags, suggestTitle, toggleSuggestedTag } from "../src/services/suggestions";
import { runSync, syncFromList } from "../src/services/sync";
import { deleteAllTags, deleteTag, submitTagForm } from "../src/services/tags";
import { exportNotes, importNotes } from "../src/services/transfer";
import { FOLDER_AWAY } from "../src/storage/session";
import { readStore, readSyncState, transact } from "../src/storage/store";
import { colors } from "../src/utils/utils";
import {
  ai,
  alertAnswers,
  alerts,
  copied,
  environment,
  failures,
  LaunchType,
  navigation,
  opened,
  resetRaycast,
  subtitles,
  toasts,
  trashed,
  whileAsked,
} from "./mocks/raycast-api";
import { tempDir } from "./helpers/temp";

let support = "";
let folder = "";

beforeEach(() => {
  const root = tempDir("services");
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

const values = (title: string, extra: Partial<NoteValues> = {}): NoteValues => ({
  title,
  icon: "Document",
  body: `Body of ${title}`,
  tags: [],
  ...extra,
});

/** Puts notes and tags in place the way another command would have left them. */
const seed = (notes: Note[], tags: Tag[] = []): void => {
  transact(dataPaths(), (draft) => {
    draft.notes = notes.map((item) => ({ ...item }));
    draft.tags = tags.map((tag) => ({ ...tag }));
  });
  refreshStore();
};

const useFolder = (use: boolean): void => {
  if (use) {
    process.env.QUICK_NOTES_TEST_FOLDER = folder;
  } else {
    delete process.env.QUICK_NOTES_TEST_FOLDER;
  }
};

const notes = (): Note[] => readStore(dataPaths()).notes;
const titles = (): string[] => notes().map((item) => item.title);
const stored = (title: string): Note => {
  const found = notes().find((item) => item.title === title);
  assert.ok(found, `no note titled ${title}`);
  return found;
};
const files = (): string[] => fs.readdirSync(folder).sort();
const file = (name: string): string => fs.readFileSync(path.join(folder, name), "utf8");
const shown = (): [string | undefined, string, string | undefined][] =>
  toasts.map((toast) => [toast.style, toast.title, toast.message]);
const notesFile = (): string => fs.readFileSync(dataPaths().notes, "utf8");

const waitFor = async (condition: () => boolean, what: string): Promise<void> => {
  for (let waited = 0; !condition(); waited += 20) {
    assert.ok(waited < 5000, `timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

describe("saving the note form", () => {
  test("a new note is saved, written to the folder and announced", async () => {
    const saved: Note[] = [];
    const outcome = await submitNoteForm({ values: values("Alpha"), onSaved: (item) => saved.push(item) });

    assert.equal(outcome, "saved");
    assert.deepEqual(notes(), saved);
    assert.equal(saved[0].is_draft, false);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(saved[0]));
    assert.deepEqual(shown(), [["success", "Note Saved", undefined]]);
  });

  test("the form of a note that exists changes that note instead of making another", async () => {
    seed([note("Alpha")]);
    const outcome = await submitNoteForm({
      original: stored("Alpha"),
      values: values("Alpha", { body: "more" }),
      onSaved: () => undefined,
    });

    assert.equal(outcome, "saved");
    assert.deepEqual(titles(), ["Alpha"]);
    assert.equal(stored("Alpha").body, "more");
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")));
  });

  test("a title another note has is refused without a toast", async () => {
    seed([note("Alpha")]);
    const before = notesFile();
    const outcome = await submitNoteForm({
      values: values("Alpha", { body: "another" }),
      onSaved: () => assert.fail("nothing was saved"),
    });
    assert.equal(outcome, "title-taken");
    assert.equal(notesFile(), before);
    assert.deepEqual(shown(), []);
  });

  test("changes made elsewhere to other parts of the note are kept without asking", async () => {
    seed([note("Alpha")]);
    const original = stored("Alpha");
    transact(dataPaths(), (draft) => {
      draft.notes[0].tags = ["added by a sync"];
    });

    const outcome = await submitNoteForm({
      original,
      values: values("Alpha", { body: "edited in the form" }),
      onSaved: () => undefined,
    });

    assert.equal(outcome, "saved");
    assert.deepEqual(alerts, []);
    assert.equal(stored("Alpha").body, "edited in the form");
    assert.deepEqual(stored("Alpha").tags, ["added by a sync"]);
  });

  test("when the same part changed elsewhere, the user chooses: overwrite", async () => {
    seed([note("Alpha")]);
    const original = stored("Alpha");
    transact(dataPaths(), (draft) => {
      draft.notes[0].body = "changed elsewhere";
    });
    alertAnswers.push(true);

    const outcome = await submitNoteForm({
      original,
      values: values("Alpha", { body: "changed in the form" }),
      onSaved: () => undefined,
    });

    assert.equal(outcome, "saved");
    assert.deepEqual(
      alerts.map((alert) => [alert.primaryAction?.title, alert.dismissAction?.title]),
      [["Overwrite", "Save as Copy"]],
    );
    assert.deepEqual(titles(), ["Alpha"]);
    assert.equal(stored("Alpha").body, "changed in the form");
    assert.deepEqual(shown(), [["success", "Note Saved", undefined]]);
  });

  test("...or keep both", async () => {
    seed([note("Alpha")]);
    const original = stored("Alpha");
    transact(dataPaths(), (draft) => {
      draft.notes[0].body = "changed elsewhere";
    });
    const saved: Note[] = [];

    const outcome = await submitNoteForm({
      original,
      values: values("Alpha", { body: "changed in the form" }),
      onSaved: (item) => saved.push(item),
    });

    assert.equal(outcome, "saved");
    assert.deepEqual(titles(), ["Alpha", "Alpha (1)"]);
    assert.equal(stored("Alpha").body, "changed elsewhere");
    assert.equal(stored("Alpha (1)").body, "changed in the form");
    assert.equal(saved[0].title, "Alpha (1)", "the form goes on as the copy");
    assert.deepEqual(shown(), [["success", "Note Saved as a Copy", "Alpha (1)"]]);
    assert.deepEqual(files(), ["Alpha-(1).md"]);
  });

  test("when the folder is away the note is saved and the toast says so", async () => {
    fs.rmSync(folder, { recursive: true });
    const outcome = await submitNoteForm({ values: values("Alpha"), onSaved: () => undefined });
    assert.equal(outcome, "saved");
    assert.deepEqual(titles(), ["Alpha"]);
    assert.deepEqual(shown(), [["success", "Note Saved", FOLDER_AWAY]]);
  });

  test("notes that cannot be read are not written over, and the user is told", async () => {
    seed([note("Alpha")]);
    fs.writeFileSync(dataPaths().notes, "{ not json");
    const outcome = await submitNoteForm({
      values: values("Beta"),
      onSaved: () => assert.fail("nothing was saved"),
    });
    assert.equal(outcome, "failed");
    assert.equal(notesFile(), "{ not json");
    assert.equal(toasts.length, 1);
    assert.deepEqual([toasts[0].style, toasts[0].title], ["failure", "Note Not Saved"]);
    assert.match(toasts[0].message ?? "", /can't read its notes file/);
  });
});

describe("closing the note form without saving", () => {
  test("a new note with a title is kept as a draft, and gets its file", async () => {
    autosaveNoteForm({ values: values("Alpha"), asDraft: true });
    assert.equal(stored("Alpha").is_draft, true);
    await settle();
    assert.deepEqual(files(), ["Alpha.md"]);
    assert.deepEqual(shown(), []);
  });

  test("a note that was only looked at is not touched", async () => {
    seed([note("Alpha", { icon: undefined })]);
    await catchUp();
    const before = { notes: notesFile(), mtime: fs.statSync(path.join(folder, "Alpha.md")).mtimeMs };

    autosaveNoteForm({ original: stored("Alpha"), values: values("Alpha"), asDraft: false });
    await settle();

    assert.equal(notesFile(), before.notes);
    assert.equal(fs.statSync(path.join(folder, "Alpha.md")).mtimeMs, before.mtime);
  });

  test("what was typed into an existing note is kept", async () => {
    seed([note("Alpha")]);
    autosaveNoteForm({ original: stored("Alpha"), values: values("Alpha", { body: "typed" }), asDraft: false });
    assert.equal(stored("Alpha").body, "typed");
    assert.equal(stored("Alpha").is_draft, false);
  });

  test("it never throws, even when nothing can be saved", () => {
    seed([note("Alpha")]);
    fs.writeFileSync(dataPaths().notes, "{ not json");
    const logged = console.error;
    console.error = () => undefined;
    try {
      autosaveNoteForm({ values: values("Beta"), asDraft: true });
    } finally {
      console.error = logged;
    }
    assert.equal(notesFile(), "{ not json");
  });
});

// The form's screen cannot be run outside Raycast; what it does with a note from the moment
// it opens until it closes is in `openNoteForm`, and gone through here the way a user would.
describe("a note form from when it opens until it closes", () => {
  const listed = (): [string, string, boolean][] => notes().map((item) => [item.title, item.body, item.is_draft]);

  test("a form that is closed as it was opened changes nothing", async () => {
    seed([note("Alpha")]);
    const before = notesFile();

    openNoteForm().close(values("", { body: "" }), true);
    openNoteForm(stored("Alpha")).close(values("Alpha"), false);
    // Create Note can be started with a title and a text
    const given = values("From the command", { body: "given with it" });
    openNoteForm(undefined, given).close(given, true);

    assert.equal(notesFile(), before);
    assert.deepEqual(readStore(dataPaths()).notes.length, 1);
  });

  test("Create Note closed without saving: what was typed is kept as a draft, and gets its file", async () => {
    const given = values("From the command", { body: "given with it" });
    openNoteForm(undefined, given).close({ ...given, body: "given with it, and more" }, true);
    openNoteForm().close(values("Typed from nothing"), true);
    await settle();

    assert.deepEqual(listed(), [
      ["From the command", "given with it, and more", true],
      ["Typed from nothing", "Body of Typed from nothing", true],
    ]);
    assert.deepEqual(files(), ["From-the-command.md", "Typed-from-nothing.md"]);
    assert.deepEqual(shown(), []);
  });

  test("New Note: saved and closed, there is the one note", async () => {
    const form = openNoteForm();
    assert.equal(await form.save(values("Alpha")), "saved");
    const before = notesFile();

    form.close(values("Alpha"), true);

    assert.equal(notesFile(), before);
    assert.deepEqual(listed(), [["Alpha", "Body of Alpha", false]]);
  });

  test("Create Note stays open after saving: another note typed into it is saved as another note", async () => {
    const form = openNoteForm();
    await form.save(values("Groceries", { body: "milk" }));
    assert.equal(form.note, undefined, "the form is still one for a new note");

    assert.equal(await form.save(values("Call plumber", { body: "tuesday" })), "saved");
    form.close(values("Call plumber", { body: "tuesday" }), true);
    await settle();

    assert.deepEqual(listed(), [
      ["Groceries", "milk", false],
      ["Call plumber", "tuesday", false],
    ]);
    assert.deepEqual(files(), ["Call-plumber.md", "Groceries.md"]);
  });

  test("...and saving it again under the title it just saved is refused, as it always was", async () => {
    const form = openNoteForm();
    await form.save(values("Groceries", { body: "milk" }));
    const before = notesFile();

    assert.equal(await form.save(values("Groceries", { body: "something else" })), "title-taken");

    assert.equal(notesFile(), before);
  });

  test("...and what is typed after saving is kept as a draft of its own when the form is closed", async () => {
    const form = openNoteForm();
    await form.save(values("Groceries", { body: "milk" }));
    form.close(values("Call plumber", { body: "tuesday" }), true);

    const again = openNoteForm();
    await again.save(values("Todo", { body: "one" }));
    again.close(values("Todo", { body: "one, two" }), true);

    assert.deepEqual(listed(), [
      ["Groceries", "milk", false],
      ["Call plumber", "tuesday", true],
      ["Todo", "one", false],
      ["Todo (1)", "one, two", true],
    ]);
  });

  test("...but tags alone are not kept, as when any form is closed", async () => {
    const form = openNoteForm();
    await form.save(values("Alpha"));
    const before = notesFile();
    form.close(values("Alpha", { tags: ["picked later"] }), true);
    assert.equal(notesFile(), before);
  });

  test("Edit Note: closing after a save does not undo what the save kept from elsewhere", async () => {
    seed([note("Alpha", { body: "A" }), note("Beta", { tags: ["a"] })]);
    await catchUp();

    // More text comes in from a sync while the form is open; the form changes only the title
    const alpha = openNoteForm(stored("Alpha"));
    transact(dataPaths(), (draft) => {
      draft.notes[0].body = "A, and what a sync brought in";
    });
    assert.equal(await alpha.save(values("Alpha renamed", { body: "A" })), "saved");
    alpha.close(values("Alpha renamed", { body: "A" }), false);

    // Tags come in while the form is open; the form changes only the text
    const beta = openNoteForm(stored("Beta"));
    transact(dataPaths(), (draft) => {
      draft.notes[1].tags = ["a", "from a file"];
    });
    assert.equal(await beta.save(values("Beta", { body: "edited", tags: ["a"] })), "saved");
    beta.close(values("Beta", { body: "edited", tags: ["a"] }), false);
    await settle();

    assert.equal(stored("Alpha renamed").body, "A, and what a sync brought in");
    assert.equal(file("Alpha-renamed.md"), serializeNoteToMarkdown(stored("Alpha renamed")));
    assert.deepEqual(stored("Beta").tags, ["a", "from a file"]);
    assert.equal(stored("Beta").body, "edited");
    assert.equal(file("Beta.md"), serializeNoteToMarkdown(stored("Beta")));
    assert.deepEqual(titles(), ["Alpha renamed", "Beta"]);
    assert.deepEqual(alerts, []);
  });

  test("Edit Note: what is typed after saving goes into the same note when the form is closed", async () => {
    seed([note("Alpha")]);
    const form = openNoteForm(stored("Alpha"));
    await form.save(values("Alpha", { body: "first" }));
    assert.equal(form.note?.id, "id-Alpha");

    form.close(values("Alpha", { body: "first, second" }), false);

    assert.deepEqual(listed(), [["Alpha", "first, second", false]]);
  });

  test("Edit Note: after Save as Copy the form is about the copy", async () => {
    seed([note("Alpha")]);
    const form = openNoteForm(stored("Alpha"));
    transact(dataPaths(), (draft) => {
      draft.notes[0].body = "changed elsewhere";
    });
    await form.save(values("Alpha", { body: "changed in the form" }));
    assert.deepEqual(titles(), ["Alpha", "Alpha (1)"]);
    assert.equal(form.note?.id, stored("Alpha (1)").id);

    const before = notesFile();
    form.close(values("Alpha", { body: "changed in the form" }), false);
    assert.equal(notesFile(), before, "closing does not make a third note");

    form.close(values("Alpha", { body: "changed in the form, and more" }), false);
    assert.deepEqual(listed(), [
      ["Alpha", "changed elsewhere", false],
      ["Alpha (1)", "changed in the form, and more", false],
    ]);
  });

  test("a field that hands its text back in another shape does not make closing save it again", async () => {
    // What a text field submits can differ from what the form was told while typing
    const shown = values("Alpha", { body: "one\r\ntwo" });
    const form = openNoteForm();
    await form.save(values("Alpha", { body: "one\ntwo" }), { shown });
    const before = notesFile();

    form.close(shown, true);

    assert.equal(notesFile(), before);
  });

  test("the form hears that the note is saved before the user does, and only when it is", async () => {
    const form = openNoteForm();
    const toastsShownWhenTold: number[] = [];
    const onSaved = () => toastsShownWhenTold.push(toasts.length);

    await form.save(values("Alpha"), { onSaved });
    assert.deepEqual(toastsShownWhenTold, [0]);
    assert.deepEqual(shown(), [["success", "Note Saved", undefined]]);

    assert.equal(await form.save(values("Alpha"), { onSaved }), "title-taken");
    assert.deepEqual(toastsShownWhenTold, [0]);
  });
});

describe("deleting notes", () => {
  test("nothing is deleted unless the alert is confirmed", async () => {
    seed([note("Alpha"), note("Beta")]);
    await deleteNote(stored("Alpha"));
    assert.deepEqual(
      alerts.map((alert) => [alert.title, alert.message, alert.primaryAction?.title]),
      [["Are you sure?", "Deleting your note cannot be undone.", "Confirm"]],
    );
    assert.deepEqual(titles(), ["Alpha", "Beta"]);
    assert.deepEqual(shown(), []);
  });

  test("a confirmed delete removes the note and moves its file to the Trash", async () => {
    seed([note("Alpha"), note("Beta")]);
    await catchUp();
    alertAnswers.push(true);

    await deleteNote(stored("Alpha"));

    assert.deepEqual(titles(), ["Beta"]);
    assert.deepEqual(files(), ["Beta.md"]);
    assert.deepEqual(trashed, [path.join(folder, "Alpha.md")]);
    assert.deepEqual(shown(), [["success", "Deleted Note", undefined]]);
  });

  test("delete all asks with the number of notes, keeps a copy aside and clears the folder", async () => {
    seed([note("Alpha"), note("Beta"), note("Gamma")]);
    await catchUp();
    alertAnswers.push(true);

    await deleteAllNotes();

    assert.deepEqual(
      alerts.map((alert) => [alert.title, alert.message, alert.primaryAction?.title]),
      [
        [
          "Delete all notes?",
          "This will delete all 3 notes. A backup is saved first; use Restore Backup to bring them back.",
          "Delete All",
        ],
      ],
    );
    assert.deepEqual(titles(), []);
    assert.deepEqual(files(), []);
    assert.equal(trashed.length, 3);
    assert.deepEqual(shown(), [["success", "Deleted All Notes", undefined]]);
    const kept = backups().find((backup) => backup.name.endsWith("before-delete-all"));
    assert.equal(kept?.noteCount, 3);
  });

  test("delete all deletes nothing when the backup it promises cannot be saved", async () => {
    seed([note("Alpha"), note("Beta")]);
    await catchUp();
    fs.writeFileSync(dataPaths().backups, "a file where the backups folder should be");
    alertAnswers.push(true);

    await deleteAllNotes();
    await settle();

    assert.deepEqual(titles(), ["Alpha", "Beta"]);
    assert.deepEqual(files(), ["Alpha.md", "Beta.md"]);
    assert.deepEqual(trashed, []);
    assert.deepEqual([toasts[0].style, toasts[0].title], ["failure", "Notes Not Deleted"]);
    assert.match(toasts[0].message ?? "", /A backup could not be saved first, so nothing was changed/);
  });

  test("delete all does not even ask when there are no notes", async () => {
    await deleteAllNotes();
    assert.deepEqual(alerts, []);
    assert.deepEqual(shown(), []);
  });
});

describe("small note actions", () => {
  test("a tag is applied, then removed, and the file follows", async () => {
    seed([note("Alpha")], [{ name: "work", color: "red" }]);
    await toggleNoteTag(stored("Alpha"), "work");
    assert.deepEqual(stored("Alpha").tags, ["work"]);
    assert.match(file("Alpha.md"), /tags: \["work"\]/);
    assert.equal(stored("Alpha").updatedAt, note("Alpha").updatedAt, "tagging is not an edit of the note");

    await toggleNoteTag(stored("Alpha"), "work");
    assert.deepEqual(stored("Alpha").tags, []);
    assert.deepEqual(shown(), []);
  });

  test("a note with nothing in it can be tagged, and only that note is", async () => {
    seed([note("Empty", { body: "" }), note("Other", { body: "" })]);
    await toggleNoteTag(stored("Other"), "work");
    assert.deepEqual(stored("Empty").tags, []);
    assert.deepEqual(stored("Other").tags, ["work"]);
  });

  test("copying puts the text on the clipboard", async () => {
    await copyNote(note("Alpha"));
    assert.deepEqual(copied, ["Body of Alpha"]);
    assert.deepEqual(shown(), [["success", "Note Copied", undefined]]);
  });

  test("when the clipboard cannot be used, copying says so", async () => {
    failures.copy = true;
    const logged = console.error;
    console.error = () => undefined;
    try {
      await copyNote(note("Alpha"));
    } finally {
      console.error = logged;
    }
    assert.deepEqual(copied, []);
    assert.deepEqual(shown(), [["failure", "Note Not Copied", "The clipboard is not available"]]);
  });

  test("the AI summary is saved while it comes in, and once more when it is complete", async () => {
    seed([note("Alpha")]);
    await catchUp();
    const fileTime = fs.statSync(path.join(folder, "Alpha.md")).mtimeMs;
    ai.chunks.push("One", " two", " three");
    const seen: (string | undefined)[] = [];
    ai.onChunk = () => seen.push(stored("Alpha").summary);

    await summarizeNote(stored("Alpha"));

    assert.deepEqual(seen, ["One", "One", "One"], "the first words show at once, the rest not on every word");
    assert.equal(stored("Alpha").summary, "One two three");
    assert.match(ai.prompts[0], /^Summarize the note here: Body of Alpha\. Be concise and informative\./);
    assert.deepEqual(shown(), [["success", "AI summary generated", ""]]);
    assert.equal(fs.statSync(path.join(folder, "Alpha.md")).mtimeMs, fileTime, "a summary is not in the file");
  });

  test("a note with no text is not summarized: there is nothing to ask the AI", async () => {
    seed([note("Empty", { body: " \n" })]);
    await summarizeNote(stored("Empty"));
    assert.deepEqual(ai.prompts, []);
    assert.equal("summary" in stored("Empty"), false);
    assert.deepEqual(shown(), [["failure", "Nothing to Summarize", "Write something in the note first"]]);
  });

  test("a summary that fails says so and leaves the note as it was", async () => {
    seed([note("Alpha", { summary: "earlier" })]);
    ai.fails = true;
    await summarizeNote(stored("Alpha"));
    assert.equal(stored("Alpha").summary, "earlier");
    assert.deepEqual(shown(), [["failure", "Failed to generate AI summary", "Please try again"]]);
  });

  test("clearing the summary removes it", async () => {
    seed([note("Alpha", { summary: "short" })]);
    await clearNoteSummary(stored("Alpha"));
    assert.equal("summary" in stored("Alpha"), false);
  });
});

describe("pinning and copying", () => {
  test("a pin is set and taken off without a word, and the file is left alone", async () => {
    seed([note("Alpha"), note("Beta")]);
    await catchUp();
    const fileTime = fs.statSync(path.join(folder, "Alpha.md")).mtimeMs;

    await togglePinNote(stored("Alpha"));
    await settle();
    assert.equal(stored("Alpha").pinned, true);
    assert.equal(stored("Alpha").updatedAt, note("Alpha").updatedAt, "pinning is not an edit of the note");
    assert.equal("pinned" in stored("Beta"), false);

    await togglePinNote(stored("Alpha"));
    await settle();
    assert.deepEqual(notes(), [note("Alpha"), note("Beta")], "without the pin the note is stored as it was");
    assert.equal(fs.statSync(path.join(folder, "Alpha.md")).mtimeMs, fileTime, "a pin is not in the file");
    assert.deepEqual(trashed, []);
    assert.deepEqual(shown(), []);
  });

  test("a copy is made under a title of its own, and gets its file", async () => {
    seed([note("Alpha", { tags: ["work"], icon: "Star", pinned: true })], [{ name: "work", color: "red" }]);

    await duplicateNote(stored("Alpha"));
    await settle();

    assert.deepEqual(titles(), ["Alpha", "Alpha (1)"]);
    const copy = stored("Alpha (1)");
    assert.notEqual(copy.id, stored("Alpha").id);
    assert.deepEqual([copy.body, copy.tags, copy.icon, copy.pinned], ["Body of Alpha", ["work"], "Star", undefined]);
    assert.deepEqual(files(), ["Alpha-(1).md", "Alpha.md"]);
    assert.equal(file("Alpha-(1).md"), serializeNoteToMarkdown(copy));
    assert.deepEqual(shown(), [["success", "Note Duplicated", "Alpha (1)"]]);

    resetRaycast();
    await duplicateNote(stored("Alpha"));
    assert.deepEqual(titles(), ["Alpha", "Alpha (1)", "Alpha (2)"]);
  });

  test("when the folder is away the copy is made and the toast says so", async () => {
    seed([note("Alpha")]);
    fs.rmSync(folder, { recursive: true });
    await duplicateNote(stored("Alpha"));
    assert.deepEqual(titles(), ["Alpha", "Alpha (1)"]);
    assert.deepEqual(shown(), [["success", "Note Duplicated", FOLDER_AWAY]]);
  });

  test("a note that was deleted meanwhile is neither copied nor pinned", async () => {
    seed([note("Alpha")]);
    await duplicateNote(note("Gone"));
    await togglePinNote(note("Gone"));
    assert.deepEqual(notes(), [note("Alpha")]);
    assert.deepEqual(shown(), [["failure", "Note Not Found", "It was deleted meanwhile"]]);
  });

  test("notes that cannot be read are not written over, and the user is told", async () => {
    seed([note("Alpha")]);
    fs.writeFileSync(dataPaths().notes, "{ not json");
    await togglePinNote(note("Alpha"));
    await duplicateNote(note("Alpha"));
    assert.equal(notesFile(), "{ not json");
    assert.deepEqual(
      toasts.map((toast) => [toast.style, toast.title]),
      [
        ["failure", "Note Not Pinned"],
        ["failure", "Note Not Duplicated"],
      ],
    );
  });
});

describe("AI suggestions for a note", () => {
  const visible = () =>
    toasts.filter((toast) => !toast.hidden).map((toast) => [toast.style, toast.title, toast.message]);
  const answer = (...chunks: string[]) => {
    ai.chunks.length = 0;
    ai.chunks.push(...chunks);
  };

  test("tags are asked for with the tags that exist, and the ones the note lacks come back", async () => {
    seed(
      [note("Alpha", { tags: ["home"] })],
      [
        { name: "Work", color: "red" },
        { name: "home", color: "blue" },
      ],
    );
    answer("- work\n- home\n", "- planning\n");

    assert.deepEqual(await suggestTags("id-Alpha"), ["Work", "planning"]);

    assert.match(ai.prompts[0], /These tags exist already\..*: Work, home\./);
    assert.match(ai.prompts[0], /leave them out: home\./);
    assert.match(ai.prompts[0], /\nTitle: Alpha\n\nBody of Alpha$/);
    assert.deepEqual(notes(), [note("Alpha", { tags: ["home"] })], "asking applies nothing");
    assert.deepEqual(shown(), []);
  });

  test("a note with no text, or one that is gone, is not asked about", async () => {
    seed([note("Empty", { body: " \n" })]);
    await assert.rejects(suggestTags("id-Empty"), /Write something in the note first/);
    await assert.rejects(suggestTags("id-Gone"), /deleted meanwhile/);
    assert.deepEqual(ai.prompts, []);
  });

  test("when the AI fails, whoever asked hears about it", async () => {
    seed([note("Alpha")]);
    ai.fails = true;
    await assert.rejects(suggestTags("id-Alpha"), /The AI is not available/);
  });

  test("a suggested tag is put on the note, joins the tag list if it is new, and can be taken off again", async () => {
    seed([note("Alpha")], [{ name: "work", color: "red" }]);

    await toggleSuggestedTag(stored("Alpha"), "planning");
    await toggleSuggestedTag(stored("Alpha"), "work");

    assert.deepEqual(stored("Alpha").tags, ["planning", "work"]);
    const tagList = readStore(dataPaths()).tags;
    assert.deepEqual(
      tagList.map((tag) => tag.name),
      ["work", "planning"],
    );
    assert.equal(tagList[0].color, "red");
    assert.ok(colors.some((color) => color.name === tagList[1].color));
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")));

    await toggleSuggestedTag(stored("Alpha"), "planning");
    assert.deepEqual(stored("Alpha").tags, ["work"]);
    assert.equal(readStore(dataPaths()).tags.length, 2, "the tag stays in the tag list");
    assert.equal(stored("Alpha").updatedAt, note("Alpha").updatedAt, "tagging is not an edit of the note");
    assert.deepEqual(shown(), []);
  });

  test("a title is proposed, and the note is renamed only when the user agrees", async () => {
    seed([note("Untitled", { body: "Milk and eggs" })]);
    await catchUp();
    answer('"Weekend ', 'groceries"\n');

    await suggestTitle(stored("Untitled"));

    assert.deepEqual(
      alerts.map((alert) => [alert.title, alert.message, alert.primaryAction?.title]),
      [["Rename this note?", '"Untitled" would become "Weekend groceries".', "Rename"]],
    );
    assert.match(ai.prompts[0], /\nCurrent title: Untitled\n\nMilk and eggs$/);
    assert.deepEqual(notes(), [note("Untitled", { body: "Milk and eggs" })], "not confirmed, so nothing happened");
    assert.deepEqual(visible(), []);

    alertAnswers.push(true);
    await suggestTitle(stored("Untitled"));
    await settle();

    assert.deepEqual(titles(), ["Weekend groceries"]);
    const renamed = stored("Weekend groceries");
    assert.equal(renamed.id, "id-Untitled");
    assert.equal(renamed.body, "Milk and eggs");
    assert.notEqual(renamed.updatedAt, note("Untitled").updatedAt);
    assert.deepEqual(files(), ["Weekend-groceries.md"]);
    assert.equal(file("Weekend-groceries.md"), serializeNoteToMarkdown(renamed));
    assert.deepEqual(trashed, [path.join(folder, "Untitled.md")]);
    assert.deepEqual(visible(), [["success", "Note Renamed", "Weekend groceries"]]);
  });

  test("there is no question when there is nothing to propose", async () => {
    seed([note("Empty", { body: "" }), note("Alpha"), note("Beta")]);

    await suggestTitle(stored("Empty"));
    answer("Alpha");
    await suggestTitle(stored("Alpha"));
    answer("\n");
    await suggestTitle(stored("Alpha"));
    answer("Beta");
    await suggestTitle(stored("Alpha"));
    ai.fails = true;
    await suggestTitle(stored("Alpha"));

    await suggestTitle(note("Gone"));

    assert.deepEqual(alerts, []);
    assert.deepEqual(shown(), [
      ["failure", "Nothing to Go By", "Write something in the note first"],
      ["failure", "No New Title Suggested", "The AI would keep the title as it is"],
      ["failure", "No New Title Suggested", undefined],
      ["failure", "Title Already Used", 'Another note is called "Beta"'],
      ["failure", "Failed to Suggest a Title", "Please try again"],
      ["failure", "Note Not Found", "It was deleted meanwhile"],
    ]);
    assert.equal(ai.prompts.length, 4, "a note that is gone or has no text is not asked about");
    assert.deepEqual(notes(), [note("Empty", { body: "" }), note("Alpha"), note("Beta")]);
  });

  test("what happened to the notes while the question was open is respected", async () => {
    seed([note("Alpha"), note("Beta")]);
    answer("Gamma");
    alertAnswers.push(true, true);

    // Another note takes the title
    whileAsked.run = () =>
      transact(dataPaths(), (draft) => {
        draft.notes[1].title = "Gamma";
      });
    await suggestTitle(stored("Alpha"));
    assert.deepEqual(titles(), ["Alpha", "Gamma"]);

    // The note is deleted
    answer("Delta");
    whileAsked.run = () =>
      transact(dataPaths(), (draft) => {
        draft.notes.shift();
      });
    await suggestTitle(note("Alpha"));
    assert.deepEqual(titles(), ["Gamma"]);

    assert.deepEqual(visible(), [
      ["failure", "Title Already Used", 'Another note is called "Gamma"'],
      ["failure", "Note Not Found", "It was deleted meanwhile"],
    ]);
  });

  test("notes that cannot be read are not renamed", async () => {
    seed([note("Alpha")]);
    answer("Gamma");
    alertAnswers.push(true);
    whileAsked.run = () => fs.writeFileSync(dataPaths().notes, "{ not json");
    await suggestTitle(note("Alpha"));
    assert.equal(notesFile(), "{ not json");
    assert.deepEqual(
      toasts.filter((toast) => !toast.hidden).map((toast) => [toast.style, toast.title]),
      [["failure", "Note Not Renamed"]],
    );
  });
});

describe("opening a note's file", () => {
  test("without an Auto Save Location the user is sent to the settings", async () => {
    seed([note("Alpha")]);
    useFolder(false);
    await openNoteExternally(stored("Alpha"));
    assert.deepEqual(shown(), [["failure", "No Auto Save Location Set", "Set a folder in the extension settings"]]);
    assert.equal(toasts[0].primaryAction?.title, "Open Extension Settings");
    toasts[0].primaryAction?.onAction();
    assert.equal(navigation.preferencesOpened, 1);
    assert.deepEqual(opened, []);
  });

  test("a folder that is gone is named as the problem", async () => {
    seed([note("Alpha")]);
    fs.rmSync(folder, { recursive: true });
    await openNoteExternally(stored("Alpha"));
    assert.deepEqual(shown(), [
      ["failure", "Auto Save Location Not Found", "The folder no longer exists — update it in the extension settings"],
    ]);
  });

  test("a note that has no file yet gets one, and that is opened", async () => {
    seed([note("Alpha"), note("日本語のメモ")]);
    await openNoteExternally(stored("日本語のメモ"));
    assert.deepEqual(opened, [path.join(folder, "日本語のメモ.md")]);
    assert.equal(file("日本語のメモ.md"), serializeNoteToMarkdown(stored("日本語のメモ")));
    assert.deepEqual(shown(), []);
  });

  test("the file is brought up to date before it is opened", async () => {
    seed([note("Alpha")]);
    await catchUp();
    // Saved while the folder could not be reached
    const away = `${folder}-away`;
    fs.renameSync(folder, away);
    await change((draft) => {
      draft.notes[0].body = "newer than the file";
    }).folder;
    await settle();
    fs.renameSync(away, folder);

    await openNoteExternally(stored("Alpha"));

    assert.deepEqual(opened, [path.join(folder, "Alpha.md")]);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")));
  });

  test("a note without a file is reported", async () => {
    await openNoteExternally(note("Never saved"));
    assert.deepEqual(shown(), [
      ["failure", "Note File Not Found", "Save the note or run Sync with Folder to export it first"],
    ]);
  });

  test("a file no app opens is reported with its path", async () => {
    seed([note("Alpha")]);
    failures.open = true;
    await openNoteExternally(stored("Alpha"));
    assert.deepEqual(shown(), [["failure", "Failed to Open Note", path.join(folder, "Alpha.md")]]);
  });
});

describe("tags", () => {
  const work: Tag = { name: "work", color: "red" };

  test("a new tag is saved; the same name in other capitals is refused", async () => {
    assert.equal(await submitTagForm(undefined, work), "saved");
    assert.equal(await submitTagForm(undefined, { name: "Work", color: "blue" }), "taken");
    assert.deepEqual(readStore(dataPaths()).tags, [work]);
    assert.deepEqual(shown(), [["success", "Tag Saved", undefined]]);
  });

  test("the tag form hears that the tag is saved before the user does, and only when it is", async () => {
    const toastsShownWhenTold: number[] = [];
    const onSaved = () => toastsShownWhenTold.push(toasts.length);

    assert.equal(await submitTagForm(undefined, work, onSaved), "saved");
    assert.deepEqual(toastsShownWhenTold, [0]);
    assert.equal(toasts.length, 1);

    assert.equal(await submitTagForm(undefined, work, onSaved), "taken");
    assert.equal(await submitTagForm(work, { name: "job", color: "blue" }, onSaved), "saved");
    assert.deepEqual(toastsShownWhenTold, [0, 1]);
  });

  test("renaming a tag renames it on every note and in every file", async () => {
    seed([note("Alpha", { tags: ["work", "home"] }), note("Beta", { tags: ["work"] }), note("Gamma")], [work]);
    await catchUp();
    const gamma = fs.statSync(path.join(folder, "Gamma.md")).mtimeMs;

    assert.equal(await submitTagForm(work, { name: "job", color: "blue" }), "saved");

    assert.deepEqual(readStore(dataPaths()).tags, [{ name: "job", color: "blue" }]);
    assert.deepEqual(
      notes().map((item) => item.tags),
      [["job", "home"], ["job"], []],
    );
    assert.match(file("Alpha.md"), /tags: \["job", "home"\]/);
    assert.match(file("Beta.md"), /tags: \["job"\]/);
    assert.equal(fs.statSync(path.join(folder, "Gamma.md")).mtimeMs, gamma, "a note without the tag is left alone");
    assert.deepEqual(shown(), [["success", "Tag Updated", undefined]]);
  });

  test("a tag that was deleted while its form was open is saved as a new one", async () => {
    assert.equal(await submitTagForm(work, { name: "work", color: "blue" }), "saved");
    assert.deepEqual(readStore(dataPaths()).tags, [{ name: "work", color: "blue" }]);
  });

  test("deleting a tag asks first and takes it off every note", async () => {
    seed([note("Alpha", { tags: ["work", "home"] })], [work, { name: "home", color: "blue" }]);

    await deleteTag("work");
    assert.deepEqual(
      alerts.map((alert) => [alert.title, alert.message, alert.primaryAction?.title]),
      [['Delete tag "work"?', "This tag will be removed from all notes.", "Delete"]],
    );
    assert.deepEqual(stored("Alpha").tags, ["work", "home"], "not confirmed, so nothing happened");

    alertAnswers.push(true);
    await deleteTag("work");
    assert.deepEqual(stored("Alpha").tags, ["home"]);
    assert.deepEqual(readStore(dataPaths()).tags, [{ name: "home", color: "blue" }]);
    assert.deepEqual(shown(), [["success", "Tag Deleted", undefined]]);
    assert.match(file("Alpha.md"), /tags: \["home"\]/);
  });

  test("deleting all tags asks with their number", async () => {
    seed([note("Alpha", { tags: ["work", "home"] })], [work, { name: "home", color: "blue" }]);
    alertAnswers.push(true);
    await deleteAllTags();
    assert.equal(alerts[0].message, "This will delete all 2 tags and remove them from all notes.");
    assert.deepEqual(readStore(dataPaths()).tags, []);
    assert.deepEqual(stored("Alpha").tags, []);
    assert.deepEqual(shown(), [["success", "Deleted All Tags", undefined]]);
  });

  test("with no tags there is nothing to ask", async () => {
    await deleteAllTags();
    assert.deepEqual(alerts, []);
  });
});

describe("importing Markdown files", () => {
  const source = (name: string, content: string): string => {
    const dir = path.join(path.dirname(folder), "to-import");
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, name);
    fs.writeFileSync(filePath, content);
    return filePath;
  };

  test("files become notes; what was skipped is said", async () => {
    seed([note("Recipe")]);
    const recipe = source("Recipe.md", '---\ntags: ["food"]\n---\n\nSalt\n');
    const plain = source("Plain.MD", "just text");
    const picture = source("picture.png", "");
    const unreadable = path.join(path.dirname(recipe), "broken.md");
    fs.mkdirSync(unreadable);

    await importNotes([recipe, plain, picture, unreadable]);

    assert.deepEqual(titles(), ["Recipe", "Recipe (1)", "Plain.MD"]);
    assert.equal(stored("Recipe (1)").body, "Salt");
    assert.deepEqual(stored("Recipe (1)").tags, ["food"]);
    const [food] = readStore(dataPaths()).tags;
    assert.equal(food.name, "food");
    assert.ok(colors.some((color) => color.name === food.color));
    assert.deepEqual(shown(), [
      ["success", "2 Notes Imported", "1 non-markdown file skipped, 1 file could not be read"],
    ]);
    assert.equal(navigation.poppedToRoot, 1);
    assert.deepEqual(files(), ["Plain.MD.md", "Recipe-(1).md"], "only the new notes were given a file just now");
  });

  test("nothing but other files is refused", async () => {
    await importNotes([source("picture.png", "")]);
    assert.deepEqual(shown(), [["failure", "No Markdown Files", "Only .md files can be imported"]]);
    assert.equal(navigation.poppedToRoot, 0);
  });

  test("files that cannot be read are named", async () => {
    const unreadable = path.join(path.dirname(folder), "broken.md");
    fs.mkdirSync(unreadable);
    const before = fs.existsSync(dataPaths().notes);
    await importNotes([unreadable]);
    assert.deepEqual(shown(), [["failure", "Import Failed", "Could not read broken.md"]]);
    assert.equal(fs.existsSync(dataPaths().notes), before, "nothing was saved");
    assert.equal(navigation.poppedToRoot, 1);
  });
});

describe("exporting once", () => {
  const exportFolder = (): string => {
    const dir = path.join(path.dirname(folder), "export");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };

  test("without notes there is nothing to export", async () => {
    await exportNotes(exportFolder());
    assert.deepEqual(shown(), [["failure", "No Notes to Export", "Create a note before exporting"]]);
  });

  test("a folder has to be chosen", async () => {
    seed([note("Alpha")]);
    await exportNotes(undefined);
    await exportNotes(path.join(folder, "missing"));
    assert.deepEqual(shown(), [
      ["failure", "No Folder Chosen", "Choose a folder to export your notes to"],
      ["failure", "No Folder Chosen", "Choose a folder to export your notes to"],
    ]);
  });

  test("every note is written to the chosen folder, and nothing else changes", async () => {
    seed([note("Alpha"), note("Beta")]);
    await catchUp();
    const state = fs.readFileSync(dataPaths().sync, "utf8");
    const target = exportFolder();

    await exportNotes(target);

    assert.deepEqual(fs.readdirSync(target).sort(), ["Alpha.md", "Beta.md"]);
    assert.equal(fs.readFileSync(path.join(target, "Alpha.md"), "utf8"), serializeNoteToMarkdown(stored("Alpha")));
    assert.deepEqual(shown(), [["success", "Notes Exported", undefined]]);
    assert.equal(navigation.poppedToRoot, 1);
    assert.equal(fs.readFileSync(dataPaths().sync, "utf8"), state);
  });

  test("exporting to the Auto Save folder leaves a file with changes of its own for a sync", async () => {
    seed([note("Alpha"), note("Beta")]);
    await catchUp();
    fs.rmSync(path.join(folder, "Beta.md"));
    fs.writeFileSync(path.join(folder, "Alpha.md"), "edited outside Raycast\n");

    await exportNotes(folder);

    assert.equal(file("Alpha.md"), "edited outside Raycast\n");
    assert.equal(file("Beta.md"), serializeNoteToMarkdown(stored("Beta")));
    assert.deepEqual(trashed, []);
    assert.deepEqual(shown(), [["success", "Notes Exported", undefined]]);
  });
});

describe("the Sync with Folder command", () => {
  test("without an Auto Save Location it says so, but only when the user ran it", async () => {
    useFolder(false);
    await runSync();
    assert.deepEqual(shown(), [["failure", "No Auto Save Location Set", "Set a folder in the extension preferences"]]);
    assert.equal(toasts[0].primaryAction?.title, "Open Extension Preferences");

    resetRaycast();
    environment.launchType = LaunchType.Background;
    await runSync();
    assert.deepEqual(shown(), []);
    assert.deepEqual(subtitles, ["No Auto Save Location set"]);
  });

  test("a run by the user says what it did", async () => {
    seed([note("Alpha")]);
    fs.writeFileSync(path.join(folder, "From-disk.md"), "---\ntitle: From disk\n---\n\nwritten outside\n");

    await runSync();

    assert.deepEqual(titles().sort(), ["Alpha", "From disk"]);
    assert.deepEqual(shown(), [["success", "Notes Synced", "1 note imported, 1 file written"]]);
    assert.equal(subtitles.length, 1);
    assert.match(subtitles[0] ?? "", /^Synced \d\d:\d\d · 2 notes$/);

    resetRaycast();
    await runSync();
    assert.deepEqual(shown(), [["success", "Notes Synced", "Everything is up to date"]]);
  });

  test("a run in the background is silent and leaves its result on the command", async () => {
    seed([note("Alpha")]);
    environment.launchType = LaunchType.Background;
    await runSync();
    assert.deepEqual(shown(), []);
    assert.match(subtitles[0] ?? "", /^Synced \d\d:\d\d · 1 note$/);
    assert.deepEqual(files(), ["Alpha.md"]);
  });

  test("a folder that is gone is named, as before", async () => {
    seed([note("Alpha")]);
    fs.rmSync(folder, { recursive: true });
    await runSync();
    assert.deepEqual(shown(), [["failure", `Invalid Folder: ${folder}`, undefined]]);
    assert.deepEqual(subtitles, ["Auto Save folder not found"]);
  });

  test("notes that cannot be read stop the sync before it touches anything", async () => {
    seed([note("Alpha")]);
    fs.writeFileSync(dataPaths().notes, "{ not json");
    fs.writeFileSync(path.join(folder, "From disk.md"), "written outside\n");

    await runSync();

    assert.deepEqual([toasts[0].style, toasts[0].title], ["failure", "Error Syncing Notes"]);
    assert.equal(notesFile(), "{ not json");
    assert.equal(file("From disk.md"), "written outside\n");
    assert.deepEqual(subtitles, ["Sync failed"]);
  });
});

describe("Sync Now in View Notes", () => {
  test("it syncs and says what it did, and leaves the Sync with Folder command alone", async () => {
    seed([note("Alpha")]);
    fs.writeFileSync(path.join(folder, "From-disk.md"), "---\ntitle: From disk\n---\n\nwritten outside\n");

    await syncFromList();

    assert.deepEqual(titles().sort(), ["Alpha", "From disk"]);
    assert.deepEqual(shown(), [["success", "Notes Synced", "1 note imported, 1 file written"]]);
    assert.deepEqual(subtitles, [], "the subtitle belongs to the command that syncs on its own");
    assert.deepEqual(
      getStore()
        .notes.map((item) => item.title)
        .sort(),
      ["Alpha", "From disk"],
      "the list that asked for the sync shows what came in",
    );

    resetRaycast();
    await syncFromList();
    assert.deepEqual(shown(), [["success", "Notes Synced", "Everything is up to date"]]);
  });

  test("without an Auto Save Location it says so", async () => {
    useFolder(false);
    await syncFromList();
    assert.deepEqual(shown(), [["failure", "No Auto Save Location Set", "Set a folder in the extension preferences"]]);
    assert.equal(toasts[0].primaryAction?.title, "Open Extension Preferences");
    assert.deepEqual(subtitles, []);
  });

  test("a folder that is gone is named", async () => {
    seed([note("Alpha")]);
    fs.rmSync(folder, { recursive: true });
    await syncFromList();
    assert.deepEqual(shown(), [["failure", `Invalid Folder: ${folder}`, undefined]]);
    assert.deepEqual(subtitles, []);
  });

  test("notes that cannot be read stop the sync before it touches anything", async () => {
    seed([note("Alpha")]);
    fs.writeFileSync(dataPaths().notes, "{ not json");
    fs.writeFileSync(path.join(folder, "From disk.md"), "written outside\n");

    await syncFromList();

    assert.deepEqual([toasts[0].style, toasts[0].title], ["failure", "Error Syncing Notes"]);
    assert.equal(notesFile(), "{ not json");
    assert.equal(file("From disk.md"), "written outside\n");
  });
});

describe("Restore Backup in View Notes", () => {
  // Today's backup holds Alpha as it was first. Since then Alpha was edited and Beta was added.
  const editedSinceTheBackup = async () => {
    seed([note("Alpha")]);
    await catchUp();
    await change((draft) => {
      draft.notes[0].body = "Edited since the backup";
      draft.notes.push(note("Beta"));
    }).folder;
    await settle();
    assert.match(file("Alpha.md"), /Edited since the backup/);
  };

  test("it asks first, and does nothing unless that is confirmed", async () => {
    await editedSinceTheBackup();
    const [backup] = backups();

    assert.equal(await restoreOverNotes(backup), false);

    assert.deepEqual(
      alerts.map((alert) => [alert.title, alert.message, alert.primaryAction?.title]),
      [
        [
          "Restore this backup?",
          "Your notes and tags are replaced with what this backup holds: 1 note. " +
            "What you have now is backed up first, so you can go back.",
          "Restore",
        ],
      ],
    );
    assert.deepEqual(titles(), ["Alpha", "Beta"]);
    assert.equal(backups().length, 1);
    assert.deepEqual(shown(), []);
  });

  test("a confirmed restore puts the notes back, keeps what they replace, and the files follow", async () => {
    await editedSinceTheBackup();
    const [backup] = backups();
    assert.equal(backupKind(backup), "Daily backup");
    alertAnswers.push(true);

    assert.equal(await restoreOverNotes(backup), true);
    await settle();

    assert.deepEqual(notes(), [note("Alpha")]);
    assert.deepEqual(shown(), [["success", "Backup Restored", "1 note"]]);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")), "the file says what the note says again");
    // What was replaced is in a backup of its own, so the restore can be undone
    const [latest] = backups();
    assert.equal(backupKind(latest), "Before a restore");
    assert.equal(latest.noteCount, 2);
    // No file is removed by a restore: the file of a note the backup does not hold stays
    assert.deepEqual(files(), ["Alpha.md", "Beta.md"]);
    assert.deepEqual(trashed, []);

    resetRaycast();
    alertAnswers.push(true);
    assert.equal(await restoreOverNotes(latest), true);
    assert.deepEqual(titles(), ["Alpha", "Beta"]);
    assert.equal(stored("Alpha").body, "Edited since the backup");
  });

  test("the backup from before Delete All Notes brings the notes and their files back", async () => {
    seed([note("Alpha"), note("Beta")], [{ name: "work", color: "red" }]);
    await catchUp();
    alertAnswers.push(true);
    await deleteAllNotes();
    await settle();
    assert.deepEqual(files(), []);
    const backup = backups().find((candidate) => candidate.label === "before-delete-all");
    assert.ok(backup);
    assert.equal(backupKind(backup), "Before Delete All Notes");

    resetRaycast();
    alertAnswers.push(true);
    assert.equal(await restoreOverNotes(backup), true);
    await settle();

    assert.deepEqual(notes(), [note("Alpha"), note("Beta")]);
    assert.deepEqual(files(), ["Alpha.md", "Beta.md"]);
    assert.equal(file("Alpha.md"), serializeNoteToMarkdown(stored("Alpha")));
    assert.deepEqual(readStore(dataPaths()).tags, [{ name: "work", color: "red" }]);
    assert.deepEqual(trashed, []);
  });

  test("a restore that fails says so, and is not taken for one that worked", async () => {
    await editedSinceTheBackup();
    const [backup] = backups();
    fs.rmSync(path.join(dataPaths().backups, backup.name), { recursive: true });
    alertAnswers.push(true);

    assert.equal(await restoreOverNotes(backup), false);

    assert.deepEqual(titles(), ["Alpha", "Beta"]);
    assert.deepEqual([toasts[0].style, toasts[0].title], ["failure", "Backup Not Restored"]);
  });

  test("each kind of backup is named for what it was taken for", () => {
    const kind = (label?: string) =>
      backupKind({ name: "x", takenAt: new Date(), noteCount: 1, ...(label === undefined ? {} : { label }) });
    assert.deepEqual([undefined, "pre-upgrade", "before-delete-all", "before-restore", "something-else"].map(kind), [
      "Daily backup",
      "Before the update",
      "Before Delete All Notes",
      "Before a restore",
      "Backup",
    ]);
  });

  test("after a restore over notes that could not be read, a file with newer text is not written over", async () => {
    await editedSinceTheBackup();
    fs.writeFileSync(dataPaths().notes, "{ not json");
    assert.equal(refreshStore().status, "unreadable");

    await restoreFromBackup(backups()[0]);
    await settle();

    assert.equal(stored("Alpha").body, "Body of Alpha", "the backup is from before the edit");
    assert.match(file("Alpha.md"), /Edited since the backup/, "the file is the only copy of the edit left");
    assert.deepEqual(files(), ["Alpha.md", "Beta.md"]);
    assert.deepEqual(trashed, []);

    // Saving something else leaves that file alone too
    await change((draft) => {
      draft.notes.push(note("Gamma"));
    }).folder;
    await settle();
    assert.match(file("Alpha.md"), /Edited since the backup/);

    // A sync then takes what the files say, and what that replaces goes to the Trash
    resetRaycast();
    await runSync();
    assert.equal(stored("Alpha").body, "Edited since the backup");
    assert.deepEqual(titles().sort(), ["Alpha", "Beta", "Gamma"]);
    assert.match(file("Alpha.md"), /Edited since the backup/);
    assert.equal(trashed.length, 1);
    assert.match(path.basename(trashed[0]), /Alpha/);
  });
});

describe("when the notes file cannot be read", () => {
  const breakNotes = () => {
    seed([note("Alpha"), note("Beta")]);
    // The first change of a day keeps a copy of what was there before it
    change((draft) => {
      draft.notes.push(note("Gamma"));
    });
    fs.writeFileSync(dataPaths().notes, "{ not json");
    assert.equal(refreshStore().status, "unreadable");
  };
  const setAside = (): string[] => fs.readdirSync(support).filter((name) => name.includes("unreadable"));

  test("the views are told, and nothing is listed as if there were no notes", () => {
    breakNotes();
    assert.equal(getStore().status, "unreadable");
    assert.equal(getStore().reason, "it is not valid JSON");
  });

  test("a backup can be put back; the unreadable file is kept", async () => {
    breakNotes();
    const [latest] = backups();
    assert.equal(latest.noteCount, 2);

    assert.equal(await recoverFromBackup(latest), true);

    assert.equal(getStore().status, "ok");
    assert.deepEqual(titles(), ["Alpha", "Beta"]);
    assert.deepEqual(shown(), [["success", "Backup Restored", "2 notes"]]);
    assert.equal(setAside().length, 1);
    assert.equal(fs.readFileSync(path.join(support, setAside()[0]), "utf8"), "{ not json");
  });

  test("starting over asks first, and sets the unreadable file aside instead of deleting it", async () => {
    breakNotes();
    await startWithNoNotes();
    assert.equal(getStore().status, "unreadable", "not confirmed, so nothing happened");

    alertAnswers.push(true);
    await startWithNoNotes();
    assert.equal(getStore().status, "ok");
    assert.deepEqual(titles(), []);
    assert.equal(fs.readFileSync(path.join(support, setAside()[0]), "utf8"), "{ not json");
    assert.deepEqual(shown(), [["success", "Started with No Notes", undefined]]);
  });

  test("when the file was only busy and reads again, nothing is restored over it or set aside", async () => {
    breakNotes();
    const [latest] = backups();
    // The other command finishes its write: the notes are whole again, and newer than the backup
    const whole = JSON.stringify([note("Alpha"), note("Beta"), note("Gamma")], null, 2);
    fs.writeFileSync(dataPaths().notes, whole);
    assert.equal(getStore().status, "unreadable", "the recovery screen is still up");
    const backupsBefore = fs.readdirSync(dataPaths().backups);
    const again = ["success", "Your Notes Can Be Read Again", "Nothing was restored or changed"];

    assert.equal(await recoverFromBackup(latest), false);
    assert.equal(getStore().status, "ok", "the views are told, so the screen goes away");
    assert.deepEqual(shown(), [again]);

    alertAnswers.push(true);
    await startWithNoNotes();
    assert.deepEqual(shown(), [again, again]);

    assert.equal(notesFile(), whole);
    assert.deepEqual(titles(), ["Alpha", "Beta", "Gamma"]);
    assert.deepEqual(fs.readdirSync(dataPaths().backups), backupsBefore);
    assert.deepEqual(setAside(), []);
  });
});

describe("what the views are shown", () => {
  test("the same snapshot is handed out until something changes", () => {
    seed([note("Alpha")]);
    const first = getStore();
    assert.equal(getStore(), first);
    assert.equal(refreshStore(), first);
    change((draft) => {
      draft.notes[0].body = "changed";
    });
    assert.notEqual(getStore(), first);
    assert.equal(getStore().notes[0].body, "changed");
  });

  test("a view hears about its own changes at once, and about those of other commands shortly after", async () => {
    seed([note("Alpha")]);
    let heard = 0;
    const unsubscribe = subscribe(() => heard++);
    try {
      change((draft) => {
        draft.notes.push(note("Beta"));
      });
      assert.equal(heard, 1);

      // Another command (a sync, an AI tool) writes the same files
      transact(dataPaths(), (draft) => {
        draft.notes.push(note("Gamma"));
      });
      await waitFor(() => heard === 2, "the change made by another command");
      assert.deepEqual(
        getStore().notes.map((item) => item.title),
        ["Alpha", "Beta", "Gamma"],
      );
    } finally {
      unsubscribe();
    }
    const before = heard;
    transact(dataPaths(), (draft) => {
      draft.notes.push(note("Delta"));
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(heard, before, "nobody is told once the view is closed");
  });

  test("nothing is remembered about the folder when no folder is set", async () => {
    useFolder(false);
    await submitNoteForm({ values: values("Alpha"), onSaved: () => undefined });
    await settle();
    assert.deepEqual(readSyncState(dataPaths()).records, {});
    assert.deepEqual(files(), []);
  });
});
