// A running command's link between saving and the Markdown folder.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { deleteNotes, setSummary } from "../src/lib/edits";
import { serializeNoteToMarkdown } from "../src/lib/frontmatter";
import type { Note } from "../src/lib/types";
import { createSession, FOLDER_AWAY } from "../src/storage/session";
import type { Session } from "../src/storage/session";
import { readStore, StoreUnreadableError, transact } from "../src/storage/store";
import { makeFolderEnv } from "./helpers/folder-env";
import type { TestFolder } from "./helpers/folder-env";
import { tempDir } from "./helpers/temp";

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

interface Setup {
  t: TestFolder;
  session: Session;
  /** How often the session said the notes may have changed. */
  changes: () => number;
  /** Takes the folder out of the preferences, or puts it back. */
  useFolder: (use: boolean) => void;
}

const setUp = (notes: Note[] = [], catchUpDelay = 20): Setup => {
  const t = makeFolderEnv(tempDir("session"));
  transact(t.env.paths, (draft) => {
    draft.notes = notes.map((item) => ({ ...item }));
  });
  let changes = 0;
  let withFolder = true;
  const session = createSession({
    workspace: () => ({ paths: t.env.paths, folder: withFolder ? t.env : undefined }),
    onChange: () => changes++,
    catchUpDelay,
  });
  return { t, session, changes: () => changes, useFolder: (use) => (withFolder = use) };
};

const names = (t: TestFolder): string[] => fs.readdirSync(t.folder).sort();
const read = (t: TestFolder, name: string): string => fs.readFileSync(path.join(t.folder, name), "utf8");
const titles = (t: TestFolder): string[] => readStore(t.env.paths).notes.map((item) => item.title);
const stored = (t: TestFolder, title: string): Note => {
  const found = readStore(t.env.paths).notes.find((item) => item.title === title);
  assert.ok(found, `no note titled ${title}`);
  return found;
};

describe("changing notes", () => {
  test("a change is saved before anything is waited for, and its file follows", async () => {
    const { t, session, changes } = setUp();
    const { result, folder } = session.change((draft) => {
      draft.notes.push(note("Alpha"));
      return "added";
    });
    assert.equal(result, "added");
    assert.deepEqual(titles(t), ["Alpha"]);
    assert.equal(changes(), 1);
    assert.deepEqual(names(t), [], "the file is not written yet");

    assert.equal(await folder, undefined);
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(stored(t, "Alpha")));
    await session.settle();
  });

  test("changes made one after another reach the folder in order", async () => {
    const { t, session } = setUp();
    const first = session.change((draft) => {
      draft.notes.push(note("Alpha"));
    });
    const second = session.change((draft) => {
      draft.notes[0].body = "second";
    });
    const third = session.change((draft) => {
      draft.notes[0].title = "Renamed";
      draft.notes[0].body = "third";
    });
    assert.deepEqual(await Promise.all([first.folder, second.folder, third.folder]), [undefined, undefined, undefined]);
    assert.deepEqual(names(t), ["Renamed.md"]);
    assert.equal(read(t, "Renamed.md"), serializeNoteToMarkdown(stored(t, "Renamed")));
    await session.settle();
  });

  test("a deleted note's file goes to the Trash", async () => {
    const { t, session } = setUp([note("Alpha"), note("Beta")]);
    await session.catchUp();
    assert.deepEqual(names(t), ["Alpha.md", "Beta.md"]);

    await session.change((draft) => deleteNotes(draft, ["id-Alpha"])).folder;
    assert.deepEqual(names(t), ["Beta.md"]);
    assert.deepEqual(t.trashed, ["Alpha.md"]);
    await session.settle();
  });

  test("a change the files do not show leaves the folder alone", async () => {
    const { t, session } = setUp([note("Alpha")]);
    const { folder } = session.change((draft) => setSummary(draft, "id-Alpha", "short"));
    assert.equal(await folder, undefined);
    await session.settle();
    assert.deepEqual(names(t), [], "nothing was asked of the folder, not even a catch-up");
    assert.equal(stored(t, "Alpha").summary, "short");
  });

  test("without a folder a change is only saved", async () => {
    const { t, session, useFolder } = setUp();
    useFolder(false);
    const { folder } = session.change((draft) => {
      draft.notes.push(note("Alpha"));
    });
    assert.equal(await folder, undefined);
    assert.equal(await session.catchUp(), undefined);
    assert.equal(await session.sync(), undefined);
    await session.settle();
    assert.deepEqual(titles(t), ["Alpha"]);
    assert.deepEqual(names(t), []);
  });

  test("notes that cannot be read are never written over", () => {
    const { t, session, changes } = setUp([note("Alpha")]);
    fs.writeFileSync(t.env.paths.notes, "{ not json");
    assert.throws(
      () =>
        session.change((draft) => {
          draft.notes.push(note("Beta"));
        }),
      StoreUnreadableError,
    );
    assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), "{ not json");
    assert.equal(changes(), 0);
  });
});

describe("when the folder cannot follow", () => {
  test("the change is saved, the user is told, and the files follow once the folder is back", async () => {
    const { t, session } = setUp([note("Alpha")]);
    await session.catchUp();
    const away = `${t.folder}-away`;
    fs.renameSync(t.folder, away);

    const { result, folder } = session.change((draft) => {
      draft.notes[0].body = "edited while the folder was away";
      draft.notes.push(note("Beta"));
      return draft.notes.length;
    });
    assert.equal(result, 2);
    assert.equal(await folder, FOLDER_AWAY);
    await session.settle();
    assert.equal(stored(t, "Alpha").body, "edited while the folder was away");

    fs.renameSync(away, t.folder);
    const unrelated = session.change((draft) => {
      draft.notes.push(note("Gamma"));
    });
    assert.equal(await unrelated.folder, undefined);
    await session.settle();
    assert.deepEqual(names(t), ["Alpha.md", "Beta.md", "Gamma.md"]);
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(stored(t, "Alpha")));
  });

  test("what could not be done in the folder is passed on in words", async () => {
    const { t, session } = setUp([note("Alpha")]);
    await session.catchUp();
    // The note's file was changed outside Raycast, and there is no Trash to keep that version in
    fs.writeFileSync(path.join(t.folder, "Alpha.md"), "changed outside Raycast\n");
    t.breakTrash(true);

    const { folder } = session.change((draft) => {
      draft.notes[0].body = "changed in Raycast";
    });
    const problem = await folder;
    await session.settle();

    assert.match(problem ?? "", /Alpha/);
    assert.equal(stored(t, "Alpha").body, "changed in Raycast");
    assert.equal(read(t, "Alpha.md"), "changed outside Raycast\n", "the file is not written over");
  });
});

describe("catching up and syncing", () => {
  test("files that were missing for other reasons follow shortly after a save", async () => {
    const { t, session } = setUp([note("Alpha"), note("Beta")]);
    await session.change((draft) => {
      draft.notes.push(note("Gamma"));
    }).folder;
    assert.deepEqual(names(t), ["Gamma.md"], "the save itself only writes its own file");
    await session.settle();
    assert.deepEqual(names(t), ["Alpha.md", "Beta.md", "Gamma.md"]);
  });

  test("settling waits for work that is asked for while it waits", async () => {
    const { t, session } = setUp([note("Alpha")], 5);
    session.change((draft) => {
      draft.notes.push(note("Beta"));
    });
    const settled = session.settle().then(() => names(t));
    session.change((draft) => {
      draft.notes.push(note("Gamma"));
    });
    assert.deepEqual(await settled, ["Alpha.md", "Beta.md", "Gamma.md"]);
  });

  test("a sync brings changes in from the folder and says the notes changed", async () => {
    const { t, session, changes } = setUp([note("Alpha")]);
    await session.catchUp();
    fs.writeFileSync(path.join(t.folder, "From disk.md"), "written outside Raycast\n");
    const before = changes();

    const report = await session.sync();
    assert.equal(report?.imported, 1);
    assert.equal(changes(), before + 1);
    assert.deepEqual(titles(t).sort(), ["Alpha", "From disk"]);
  });

  test("a sync that fails still says the notes may have changed, and passes the failure on", async () => {
    const { t, session, changes } = setUp([note("Alpha")]);
    fs.rmSync(t.folder, { recursive: true });
    await assert.rejects(session.sync(), /Invalid Folder/);
    assert.equal(changes(), 1);
    // The next piece of work is not held up by the failure
    assert.equal(await session.change((draft) => setSummary(draft, "id-Alpha", "x")).folder, undefined);
  });
});
