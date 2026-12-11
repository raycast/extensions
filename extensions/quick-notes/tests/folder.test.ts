// Folder sync against real folders: a temporary store, a temporary synced folder and a
// stand-in for the Trash.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { format } from "date-fns";
import slugify from "slugify";
import { importMarkdownFiles } from "../src/lib/edits";
import { serializeNoteToMarkdown } from "../src/lib/frontmatter";
import type { Note } from "../src/lib/types";
import {
  exportChanges,
  exportOnce,
  exportPending,
  findNoteFile,
  FolderUnavailableError,
  forgetNotes,
  syncFolder,
} from "../src/storage/folder";
import type { FolderEnv, FolderReport } from "../src/storage/folder";
import { readStore, readSyncState, StoreUnreadableError, transact } from "../src/storage/store";
import { notes as legacyNotes, syncScenarios } from "./fixtures/legacy-input";
import type { LegacyNote } from "./fixtures/legacy-input";
import { makeFolderEnv } from "./helpers/folder-env";
import type { TestFolder } from "./helpers/folder-env";
import { golden } from "./helpers/golden";
import { tempDir } from "./helpers/temp";

// The modification time given to files put in the folder, so that a rewrite shows
const OLD = new Date("2026-06-01T12:00:00.000Z");

const QUIET: FolderReport = {
  imported: 0,
  updated: 0,
  written: 0,
  removed: 0,
  conflicts: 0,
  noteCount: 0,
  problems: [],
};
const report = (expected: Partial<FolderReport>): FolderReport => ({ ...QUIET, ...expected });

const newFolder = (overrides: Partial<FolderEnv> = {}): TestFolder => makeFolderEnv(tempDir("folder"), overrides);

/** Runs tests/helpers/sync-runner.ts as a process of its own, like another Raycast command. */
const runAlongside = (...args: string[]): Promise<number | null> => {
  const script = path.join(process.cwd(), "tests", "helpers", "sync-runner.ts");
  const setup = path.join(process.cwd(), "tests", "setup.mjs");
  const child = spawn(process.execPath, ["--import", setup, script, ...args], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  return new Promise((resolve) => child.on("exit", resolve));
};

const put = (t: TestFolder, name: string, content: string, time = OLD) => {
  const filePath = path.join(t.folder, name);
  fs.writeFileSync(filePath, content);
  fs.utimesSync(filePath, time, time);
};
const read = (t: TestFolder, name: string): string => fs.readFileSync(path.join(t.folder, name), "utf8");
const names = (t: TestFolder): string[] => fs.readdirSync(t.folder).sort();
const contents = (t: TestFolder): Record<string, string> =>
  Object.fromEntries(names(t).map((name) => [name, read(t, name)]));

/** Every file with its bytes and modification time: equal snapshots mean nothing was written. */
const snapshot = (t: TestFolder): Record<string, { content: string; mtimeMs: number }> =>
  Object.fromEntries(
    names(t).map((name) => [name, { content: read(t, name), mtimeMs: fs.statSync(path.join(t.folder, name)).mtimeMs }]),
  );

const trashedContent = (t: TestFolder, index: number): string => {
  const name = fs.readdirSync(t.trashDir).sort()[index];
  return fs.readFileSync(path.join(t.trashDir, name), "utf8");
};

/** quick-notes.json and tags.json the way the published version writes them. */
const storeAsPublished = (t: TestFolder, notes: LegacyNote[], tags?: { name: string; color: string }[]) => {
  fs.writeFileSync(t.env.paths.notes, JSON.stringify(notes, null, 2));
  if (tags) {
    fs.writeFileSync(t.env.paths.tags, JSON.stringify(tags, null, 2));
  }
};
const usedTags = (notes: LegacyNote[]) =>
  [...new Set(notes.flatMap((note) => note.tags))].map((name) => ({ name, color: "red" }));

const notesOf = (t: TestFolder): Note[] => readStore(t.env.paths).notes;
const byTitle = (t: TestFolder, title: string): Note => {
  const found = notesOf(t).find((note) => note.title === title);
  assert.ok(found, `no note titled ${title}`);
  return found;
};

const simple = (title: string, body: string, extra: Partial<Note> = {}): Note => ({
  id: `id-${title}`,
  title,
  body,
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: "2026-05-08T01:02:03.000Z",
  ...extra,
});

const store = (t: TestFolder, notes: Note[]) =>
  transact(t.env.paths, (draft) => {
    draft.notes = notes.map((note) => ({ ...note }));
  });

// What the commands do when a note is created, edited or deleted in Raycast
const create = (t: TestFolder, note: Note) => {
  transact(t.env.paths, (draft) => {
    draft.notes.push({ ...note });
  });
  return exportChanges(t.env, { saved: new Map([[note.id, undefined]]) });
};
/** Import Notes on files that lie in the folder itself. */
const importFromFolder = (t: TestFolder, ...files: string[]) => {
  let count = 0;
  const imported = transact(t.env.paths, (draft) =>
    importMarkdownFiles(
      draft,
      files.map((name) => ({ name: path.basename(name, ".md"), content: read(t, name) })),
      { now: new Date("2026-06-02T12:00:00.000Z"), newId: () => `imported-${count++}`, tagColor: () => "red" },
    ),
  );
  return exportChanges(t.env, { saved: new Map(imported.map((note) => [note.id, undefined])) });
};
const change = (t: TestFolder, id: string, changes: Partial<Note>) =>
  transact(t.env.paths, (draft) => {
    const note = draft.notes.find((candidate) => candidate.id === id);
    assert.ok(note);
    const before = { ...note };
    Object.assign(note, changes);
    return before;
  });
const edit = (t: TestFolder, id: string, changes: Partial<Note>) => {
  const before = change(t, id, changes);
  return exportChanges(t.env, { saved: new Map([[id, before]]) });
};
const forget = (t: TestFolder, ids: string[]) =>
  transact(t.env.paths, (draft) => {
    const gone = draft.notes.filter((note) => ids.includes(note.id));
    draft.notes = draft.notes.filter((note) => !ids.includes(note.id));
    return forgetNotes(draft, t.env.folder, gone);
  });
const remove = (t: TestFolder, ids: string[]) => exportChanges(t.env, { deleted: forget(t, ids) });

/** Once a sync is done, the next one finds nothing to do and writes nothing, not even its own state. */
const expectSettled = async (t: TestFolder) => {
  const before = snapshot(t);
  const state = fs.readFileSync(t.env.paths.sync, "utf8");
  const notes = fs.readFileSync(t.env.paths.notes, "utf8");
  const trashed = t.trashed.length;
  const again = await syncFolder(t.env);
  assert.deepEqual({ ...again, noteCount: 0 }, QUIET);
  assert.deepEqual(snapshot(t), before);
  assert.equal(fs.readFileSync(t.env.paths.sync, "utf8"), state);
  assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), notes);
  assert.equal(t.trashed.length, trashed);
};

describe("updating from the published version", () => {
  // Notes whose file the published version could name
  const working = legacyNotes.filter((note) => slugify(note.title) !== "");
  const putExported = (t: TestFolder, skip: string[] = []) => {
    for (const [name, content] of Object.entries(golden.exported)) {
      if (!skip.includes(name)) {
        put(t, name, content);
      }
    }
  };

  for (const [label, run] of [
    ["the first sync", syncFolder],
    ["the first save", exportPending],
  ] as const) {
    test(`${label} leaves notes and files that are in step exactly as they are`, async () => {
      const t = newFolder();
      storeAsPublished(t, working, usedTags(working));
      putExported(t, [".md"]);
      const before = snapshot(t);
      const notesFile = fs.readFileSync(t.env.paths.notes, "utf8");
      const tagsFile = fs.readFileSync(t.env.paths.tags, "utf8");

      assert.deepEqual(await run(t.env), report({ noteCount: working.length }));

      assert.deepEqual(snapshot(t), before);
      assert.deepEqual(t.trashed, []);
      assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), notesFile);
      assert.equal(fs.readFileSync(t.env.paths.tags, "utf8"), tagsFile);
      // All that was written is what the sync remembers: one record per note
      assert.deepEqual(fs.readdirSync(t.support).sort(), ["quick-notes.json", "sync-state.json", "tags.json"]);
      const state = readSyncState(t.env.paths);
      assert.deepEqual(
        Object.values(state.records)
          .map((record) => record.file)
          .sort(),
        Object.keys(before).sort(),
      );
      assert.equal(
        Object.values(state.records).some((record) => record.pending),
        false,
      );
      assert.deepEqual(state.removals, []);
      await expectSettled(t);
    });
  }

  test("editing a note right after the update rewrites that note's file and no other", async () => {
    const t = newFolder();
    storeAsPublished(t, working, usedTags(working));
    putExported(t, [".md"]);
    const before = snapshot(t);
    const inode = fs.statSync(path.join(t.folder, "Shopping-List.md")).ino;

    const first = await edit(t, byTitle(t, "Shopping List").id, { body: "- milk\n- eggs\n- bread" });

    assert.deepEqual(first, report({ written: 1, noteCount: working.length }));
    const after = snapshot(t);
    assert.deepEqual(Object.keys(after), Object.keys(before));
    for (const name of Object.keys(before)) {
      if (name !== "Shopping-List.md") {
        assert.deepEqual(after[name], before[name], name);
      }
    }
    assert.equal(after["Shopping-List.md"].content, serializeNoteToMarkdown(byTitle(t, "Shopping List")));
    // Written in place: the same file, not a new one under the old name
    assert.equal(fs.statSync(path.join(t.folder, "Shopping-List.md")).ino, inode);
    assert.deepEqual(t.trashed, []);

    // The rest of the folder is then looked at in the background, again without writing
    assert.deepEqual(await exportPending(t.env), report({ noteCount: working.length }));
    assert.deepEqual(snapshot(t), after);
    await expectSettled(t);
  });

  test("a note the published version could only write to a file called .md gets a file of its own", async () => {
    const t = newFolder();
    storeAsPublished(t, legacyNotes, usedTags(legacyNotes));
    putExported(t);
    const before = snapshot(t);

    assert.deepEqual(await syncFolder(t.env), report({ written: 1, removed: 1, noteCount: legacyNotes.length }));

    assert.deepEqual(t.trashed, [".md"]);
    const after = snapshot(t);
    assert.equal(after["日本語のメモ.md"].content, golden.exported[".md"]);
    delete after["日本語のメモ.md"];
    delete before[".md"];
    assert.deepEqual(after, before);
    assert.equal(byTitle(t, "日本語のメモ").body, "本文");
    await expectSettled(t);
  });

  // The published version wrote notes whose titles make the same file name to one file, which
  // holds whichever of them was saved last
  const sharedFile = (t: TestFolder) => {
    const at = (second: number) => `2026-05-07T17:00:0${second}.000Z`;
    const shared = { tags: [], is_draft: false, updatedAt: "2026-05-08T01:02:03.000Z" };
    storeAsPublished(t, [
      { ...shared, title: "Résumé", body: "text of the accented note", createdAt: at(0) },
      { ...shared, title: "Resume", body: "text of the plain note", createdAt: at(1) },
    ]);
    put(t, "Resume.md", serializeNoteToMarkdown(byTitle(t, "Resume")));
  };

  test("a note deleted right after the update takes the file that says it is that note's with it", async () => {
    const t = newFolder();
    sharedFile(t);

    assert.deepEqual(await remove(t, [byTitle(t, "Resume").id]), report({ removed: 1, noteCount: 1 }));

    assert.deepEqual(t.trashed, ["Resume.md"]);
    // The note that shared the name is written from what it says in Raycast
    assert.deepEqual(await exportPending(t.env), report({ written: 1, noteCount: 1 }));
    assert.deepEqual(await syncFolder(t.env), report({ noteCount: 1 }));
    assert.equal(byTitle(t, "Résumé").body, "text of the accented note");
    assert.equal(read(t, "Resume.md"), serializeNoteToMarkdown(byTitle(t, "Résumé")));
    await expectSettled(t);

    // Deleting the other of the two leaves the file with the note it says it is
    const u = newFolder();
    sharedFile(u);
    assert.deepEqual(await remove(u, [byTitle(u, "Résumé").id]), report({ noteCount: 1 }));
    assert.deepEqual(u.trashed, []);
    assert.deepEqual(await syncFolder(u.env), report({ noteCount: 1 }));
    assert.equal(byTitle(u, "Resume").body, "text of the plain note");
    assert.deepEqual(names(u), ["Resume.md"]);
  });

  test("...and renamed right after the update, it takes that file along", async () => {
    const t = newFolder();
    sharedFile(t);

    const renamed = await edit(t, byTitle(t, "Resume").id, { title: "CV" });

    assert.deepEqual(renamed, report({ written: 1, removed: 1, noteCount: 2 }));
    assert.deepEqual(t.trashed, ["Resume.md"]);
    assert.deepEqual(await exportPending(t.env), report({ written: 1, noteCount: 2 }));
    assert.deepEqual(await syncFolder(t.env), report({ noteCount: 2 }));
    assert.deepEqual(
      notesOf(t).map((note) => [note.title, note.body]),
      [
        ["Résumé", "text of the accented note"],
        ["CV", "text of the plain note"],
      ],
    );
    assert.deepEqual(names(t), ["CV.md", "Resume.md"]);
    await expectSettled(t);
  });

  test("a note renamed right after the update leaves a file of the user's own under its new name alone", async () => {
    const t = newFolder();
    storeAsPublished(t, working, usedTags(working));
    putExported(t, [".md"]);
    put(t, "Errands.md", "my own file, never a note\n");
    const before = snapshot(t);

    const renamed = await edit(t, byTitle(t, "Shopping List").id, { title: "Errands" });

    assert.deepEqual(renamed, report({ written: 1, removed: 1, noteCount: working.length }));
    assert.deepEqual(t.trashed, ["Shopping-List.md"]);
    assert.deepEqual(snapshot(t)["Errands.md"], before["Errands.md"]);
    assert.equal(read(t, "Errands-2.md"), serializeNoteToMarkdown(byTitle(t, "Errands")));
  });

  test("every note keeps the id it is given, whichever command loads the file first", async () => {
    const t = newFolder();
    storeAsPublished(t, legacyNotes);
    const ids = notesOf(t).map((note) => note.id);
    assert.equal(new Set(ids).size, legacyNotes.length);
    await syncFolder(t.env);
    assert.deepEqual(
      notesOf(t).map((note) => note.id),
      ids,
    );
    assert.deepEqual(Object.keys(readSyncState(t.env.paths).records).sort(), [...ids].sort());
  });
});

describe("what the published sync did with the same folder", () => {
  // Where this version deliberately does something else:
  // - a file that already has the frontmatter header is left as its author wrote it
  //   (the published version rewrote every file on every sync)
  // - a note that takes an edit from its file also takes the file's modification time
  // - the Raycast version that a file replaces is kept in the Trash
  const differences: Record<string, { leftAsWritten?: Record<string, string>; pulled?: string[] }> = {
    "external edits to existing notes": {
      leftAsWritten: { "Alpha.md": "Alpha.md", "Beta-Note.md": "Beta-Note.md" },
      pulled: ["Alpha", "Beta Note", "Gamma"],
    },
    "new files in the folder": { leftAsWritten: { "Imported-Title.md": "with-frontmatter.md" } },
    "file matched by frontmatter title": { pulled: ["Renamed In Raycast"] },
    "frontmatter title differs from the note that owns the file": {
      leftAsWritten: { "Owner.md": "Owner.md" },
      pulled: ["Owner"],
    },
    "empty folder keeps every note": {},
  };

  for (const [index, scenario] of syncScenarios.entries()) {
    test(scenario.name, async () => {
      const published = golden.sync[index];
      assert.equal(published.name, scenario.name);
      const { leftAsWritten = {}, pulled = [] } = differences[scenario.name];

      const t = newFolder();
      storeAsPublished(t, scenario.notes);
      const birthtimes = new Map<string, Date>();
      for (const [name, content] of Object.entries(scenario.files)) {
        put(t, name, content);
        birthtimes.set(name, fs.statSync(path.join(t.folder, name)).birthtime);
      }

      const result = await syncFolder(t.env);
      assert.deepEqual(result.problems, []);

      // The notes are what the published version ends up with
      const actual = notesOf(t)
        .map((note) => {
          const { id, ...rest } = note;
          assert.equal(typeof id, "string");
          return rest;
        })
        .sort((a, b) => a.title.localeCompare(b.title, "en"));
      const expected = published.notes.map((note) => ({
        ...note,
        createdAt:
          note.createdAt === "<file birthtime>"
            ? (birthtimes.get(`${String(note.title)}.md`) as Date).toISOString()
            : note.createdAt,
        updatedAt: pulled.includes(String(note.title)) ? OLD.toISOString() : note.updatedAt,
      }));
      assert.deepEqual(actual, expected);

      // ...and so are the files, apart from those that are left alone
      const expectedFiles: Record<string, string> = {};
      for (const [name, content] of Object.entries(published.folderAfter)) {
        // A file without a date is dated by when it was created, which the folder decides
        const original = birthtimes.get(name) ?? birthtimes.get(name.replace(/-/g, " "));
        expectedFiles[name] =
          name in leftAsWritten
            ? scenario.files[leftAsWritten[name]]
            : original
              ? content.replace(/^date: .*$/m, (line) =>
                  line === "date: 2026-06-01 05:00:00" ? `date: ${format(original, "yyyy-MM-dd HH:mm:ss")}` : line,
                )
              : content;
      }
      assert.deepEqual(contents(t), expectedFiles);

      // The files the published version removes go to the Trash, and so does the Raycast
      // version of every note that a file replaced
      const copies = t.trashed.filter((name) => name.includes("(Raycast version "));
      assert.deepEqual(t.trashed.filter((name) => !copies.includes(name)).sort(), published.staleFiles);
      assert.equal(copies.length, pulled.length);
      assert.equal(result.conflicts, pulled.length);

      await expectSettled(t);
    });
  }
});

describe("syncing", () => {
  test("an edit made in the folder comes into Raycast and the file is not written again", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one", { tags: ["keep"] })]);
    assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 1 }));
    put(t, "Alpha.md", read(t, "Alpha.md").replace("one", "two").replace('["keep"]', '["keep", "added"]'));
    const before = snapshot(t);

    assert.deepEqual(await syncFolder(t.env), report({ updated: 1, noteCount: 1 }));

    const alpha = byTitle(t, "Alpha");
    assert.equal(alpha.body, "two");
    assert.deepEqual(alpha.tags, ["keep", "added"]);
    assert.equal(alpha.updatedAt, OLD.toISOString());
    assert.deepEqual(snapshot(t), before);
    assert.deepEqual(t.trashed, []);
    // A tag that came in with a file can be picked in Raycast
    assert.deepEqual(
      readStore(t.env.paths).tags.map((tag) => tag.name),
      ["keep", "added"],
    );
    await expectSettled(t);
  });

  test("an edit made in Raycast while the folder was away is written, not reverted", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    await syncFolder(t.env);
    const before = snapshot(t);
    const inode = fs.statSync(path.join(t.folder, "Alpha.md")).ino;
    // Saved without the folder: nothing was exported
    change(t, "id-Alpha", { body: "edited in Raycast" });

    assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 2 }));

    assert.equal(byTitle(t, "Alpha").body, "edited in Raycast");
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(byTitle(t, "Alpha")));
    assert.equal(fs.statSync(path.join(t.folder, "Alpha.md")).ino, inode);
    assert.deepEqual(snapshot(t)["Beta.md"], before["Beta.md"]);
    assert.deepEqual(t.trashed, []);
    await expectSettled(t);
  });

  test("changed on both sides: the file wins and the Raycast version is in the Trash", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    change(t, "id-Alpha", { body: "edited in Raycast" });
    const raycastVersion = serializeNoteToMarkdown(byTitle(t, "Alpha"));
    put(t, "Alpha.md", read(t, "Alpha.md").replace("one", "edited in the folder"));
    const before = snapshot(t);

    assert.deepEqual(await syncFolder(t.env), report({ updated: 1, conflicts: 1, noteCount: 1 }));

    assert.equal(byTitle(t, "Alpha").body, "edited in the folder");
    assert.deepEqual(snapshot(t), before);
    assert.equal(t.trashed.length, 1);
    assert.match(t.trashed[0], /^Alpha \(Raycast version \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\)\.md$/);
    assert.equal(trashedContent(t, 0), raycastVersion);
    assert.deepEqual(fs.readdirSync(path.join(t.support, "conflicts")), []);
    await expectSettled(t);
  });

  test("without a Trash the Raycast version is kept with the extension's data instead", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    change(t, "id-Alpha", { body: "edited in Raycast" });
    const raycastVersion = serializeNoteToMarkdown(byTitle(t, "Alpha"));
    put(t, "Alpha.md", read(t, "Alpha.md").replace("one", "edited in the folder"));
    t.breakTrash(true);

    const result = await syncFolder(t.env);

    assert.equal(result.updated, 1);
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0], /^The Raycast version of "Alpha" could not be moved to the Trash/);
    assert.equal(byTitle(t, "Alpha").body, "edited in the folder");
    const kept = fs.readdirSync(path.join(t.support, "conflicts"));
    assert.equal(kept.length, 1);
    assert.equal(fs.readFileSync(path.join(t.support, "conflicts", kept[0]), "utf8"), raycastVersion);
  });

  test("a new file becomes a note", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    const idea =
      '---\ntitle: "Idea"\ndate: 2026-03-04 05:06:07\naliases: [thought]\ntags: ["new"]\n---\n\n# Idea\n\nfrom the folder\n';
    put(t, "Idea.md", idea);
    const before = snapshot(t);

    assert.deepEqual(await syncFolder(t.env), report({ imported: 1, noteCount: 2 }));

    const imported = byTitle(t, "Idea");
    assert.equal(imported.body, "from the folder");
    assert.deepEqual(imported.tags, ["new"]);
    assert.equal(imported.is_draft, false);
    assert.equal(imported.createdAt, new Date("2026-03-04 05:06:07").toISOString());
    assert.equal(imported.updatedAt, OLD.toISOString());
    assert.deepEqual(snapshot(t), before);
    assert.deepEqual(
      readStore(t.env.paths).tags.map((tag) => tag.name),
      ["new"],
    );
    await expectSettled(t);

    // A change made in Raycast afterwards keeps what Quick Notes does not manage
    await edit(t, imported.id, { body: "edited in Raycast" });
    assert.equal(read(t, "Idea.md"), idea.replace("from the folder", "edited in Raycast"));
    await expectSettled(t);
  });

  test("a deleted file never deletes the note: it is written again", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two", { is_draft: true })]);
    await syncFolder(t.env);
    fs.rmSync(path.join(t.folder, "Alpha.md"));
    fs.rmSync(path.join(t.folder, "Beta.md"));

    assert.deepEqual(await syncFolder(t.env), report({ written: 2, noteCount: 2 }));

    assert.deepEqual(names(t), ["Alpha.md", "Beta.md"]);
    assert.equal(notesOf(t).length, 2);
    await expectSettled(t);
  });

  test("a note whose file is gone takes another file that has its title, and what it said is kept", async () => {
    const t = newFolder();
    store(t, [simple("Plan", "the plan written in Raycast")]);
    await syncFolder(t.env);
    fs.rmSync(path.join(t.folder, "Plan.md"));
    put(t, "Plan - template.md", '---\ntitle: "Plan"\n---\n\nan empty template\n');

    assert.deepEqual(
      await syncFolder(t.env),
      report({ updated: 1, written: 1, removed: 1, conflicts: 1, noteCount: 1 }),
    );

    assert.equal(byTitle(t, "Plan").body, "an empty template");
    assert.deepEqual(names(t), ["Plan.md"]);
    assert.match(trashedContent(t, 0), /the plan written in Raycast/);
    await expectSettled(t);
  });

  test("a file that is not UTF-8 text is left exactly as it is and never becomes a note", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    // A new file in an older encoding, and the note's own file saved as UTF-16 by another editor
    const latin1 = Buffer.from("Caf\xe9 cr\xe8me\n", "latin1");
    const edited = read(t, "Alpha.md").replace("one", "two");
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(edited, "utf16le")]);
    fs.writeFileSync(path.join(t.folder, "Cafe.md"), latin1);
    fs.writeFileSync(path.join(t.folder, "Alpha.md"), utf16);

    const result = await syncFolder(t.env);

    assert.deepEqual(
      { ...result, problems: [...result.problems].sort() },
      report({
        noteCount: 1,
        problems: [
          '"Alpha.md" is not UTF-8 text, so it was left as it is',
          '"Cafe.md" is not UTF-8 text, so it was left as it is',
        ],
      }),
    );
    assert.ok(fs.readFileSync(path.join(t.folder, "Cafe.md")).equals(latin1));
    assert.ok(fs.readFileSync(path.join(t.folder, "Alpha.md")).equals(utf16));
    assert.deepEqual(
      notesOf(t).map((note) => [note.title, note.body]),
      [["Alpha", "one"]],
    );
    assert.deepEqual(t.trashed, []);

    // Saved as UTF-8, both are read like any other file
    fs.writeFileSync(path.join(t.folder, "Cafe.md"), latin1.toString("latin1"));
    fs.writeFileSync(path.join(t.folder, "Alpha.md"), edited);
    assert.deepEqual(await syncFolder(t.env), report({ imported: 1, updated: 1, written: 1, noteCount: 2 }));
    assert.equal(byTitle(t, "Cafe").body, "Café crème");
    assert.equal(byTitle(t, "Alpha").body, "two");
    await expectSettled(t);
  });

  test("two notes whose titles give the same file name each have a file", async () => {
    const t = newFolder();
    store(t, [
      simple("What?", "first", { createdAt: "2026-01-01T00:00:00.000Z" }),
      simple("What", "second", { createdAt: "2026-02-01T00:00:00.000Z" }),
      simple("ideas", "lower"),
      simple("Ideas", "upper", { createdAt: "2026-06-01T00:00:00.000Z" }),
    ]);

    assert.deepEqual(await syncFolder(t.env), report({ written: 4, noteCount: 4 }));

    assert.deepEqual(names(t), ["Ideas-2.md", "What-2.md", "What.md", "ideas.md"]);
    assert.match(read(t, "What.md"), /first/);
    assert.match(read(t, "What-2.md"), /second/);
    await expectSettled(t);

    // Each edit lands in its own file, and the names stay put
    await edit(t, "id-What", { body: "second, edited" });
    put(t, "What.md", read(t, "What.md").replace("first", "first, edited in the folder"));
    await syncFolder(t.env);
    assert.equal(byTitle(t, "What?").body, "first, edited in the folder");
    assert.equal(byTitle(t, "What").body, "second, edited");
    assert.deepEqual(names(t), ["Ideas-2.md", "What-2.md", "What.md", "ideas.md"]);
    await expectSettled(t);
  });

  test("titles in other scripts get readable file names", async () => {
    const t = newFolder();
    store(t, [simple("日本語のメモ", "本文"), simple("עברית", "גוף"), simple("🎉", "party")]);
    await syncFolder(t.env);
    assert.deepEqual(names(t), ["עברית.md", "日本語のメモ.md", "🎉.md"].sort());
    await expectSettled(t);
  });

  test("on Windows a title it cannot store as a file name still gets a file", async () => {
    const t = newFolder({ platform: "win32" });
    store(t, [simple('Notes: "Q3"', "one"), simple("CON", "two"), simple("a/b", "three")]);
    const result = await syncFolder(t.env);
    assert.deepEqual(result.problems, []);
    assert.deepEqual(names(t), ["CON_.md", "Notes-Q3.md", "ab.md"]);
    await expectSettled(t);
  });

  test(
    "a file that cannot be read is left alone and never imported",
    { skip: process.platform === "win32" },
    async () => {
      const t = newFolder();
      store(t, [simple("Alpha", "one")]);
      put(t, "Alpha.md", "not readable");
      put(t, "Stranger.md", "not readable either");
      fs.chmodSync(path.join(t.folder, "Alpha.md"), 0o000);
      fs.chmodSync(path.join(t.folder, "Stranger.md"), 0o000);
      try {
        const result = await syncFolder(t.env);
        assert.equal(result.imported + result.updated + result.written + result.removed, 0);
        assert.equal(notesOf(t).length, 1);
        assert.equal(byTitle(t, "Alpha").body, "one");
      } finally {
        fs.chmodSync(path.join(t.folder, "Alpha.md"), 0o644);
        fs.chmodSync(path.join(t.folder, "Stranger.md"), 0o644);
      }
      assert.equal(read(t, "Alpha.md"), "not readable");
      assert.equal(read(t, "Stranger.md"), "not readable either");
    },
  );

  test(
    "a file that cannot be written is reported and the note is kept",
    { skip: process.platform === "win32" },
    async () => {
      const t = newFolder();
      store(t, [simple("Alpha", "one")]);
      await syncFolder(t.env);
      change(t, "id-Alpha", { body: "edited in Raycast" });
      const before = read(t, "Alpha.md");
      fs.chmodSync(path.join(t.folder, "Alpha.md"), 0o444);
      try {
        const result = await syncFolder(t.env);
        assert.deepEqual(result.problems, ['"Alpha.md" could not be written (EACCES)']);
        assert.equal(result.written, 0);
      } finally {
        fs.chmodSync(path.join(t.folder, "Alpha.md"), 0o644);
      }
      assert.equal(read(t, "Alpha.md"), before);
      assert.equal(byTitle(t, "Alpha").body, "edited in Raycast");
      // Once it can be written, it is
      assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 1 }));
      assert.match(read(t, "Alpha.md"), /edited in Raycast/);
      await expectSettled(t);
    },
  );

  test("a link to a file is written through, not replaced", { skip: process.platform === "win32" }, async () => {
    const t = newFolder();
    const elsewhere = path.join(tempDir("linked"), "real.md");
    store(t, [simple("Alpha", "one")]);
    fs.writeFileSync(elsewhere, serializeNoteToMarkdown(byTitle(t, "Alpha")));
    fs.symlinkSync(elsewhere, path.join(t.folder, "Alpha.md"));
    await syncFolder(t.env);
    change(t, "id-Alpha", { body: "edited in Raycast" });

    assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 1 }));

    assert.equal(fs.lstatSync(path.join(t.folder, "Alpha.md")).isSymbolicLink(), true);
    assert.match(fs.readFileSync(elsewhere, "utf8"), /edited in Raycast/);
  });

  test("only files ending in .md are looked at", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    put(t, "notes.txt", "text");
    put(t, "UPPER.MD", "upper");
    fs.mkdirSync(path.join(t.folder, "Folder.md"));
    fs.mkdirSync(path.join(t.folder, "attachments"));
    await syncFolder(t.env);
    assert.deepEqual(
      notesOf(t).map((note) => note.title),
      ["Alpha"],
    );
    assert.deepEqual(names(t), ["Alpha.md", "Folder.md", "UPPER.MD", "attachments", "notes.txt"]);
  });

  test("hundreds of notes sync, and stay in sync", async () => {
    const t = newFolder();
    const many = Array.from({ length: 400 }, (_, i) =>
      simple(`Note ${i}`, `body ${i}\n\nmore text`, { tags: [`tag${i % 7}`] }),
    );
    store(t, many);
    assert.deepEqual(await syncFolder(t.env), report({ written: 400, noteCount: 400 }));
    await expectSettled(t);
    await edit(t, "id-Note 123", { body: "edited" });
    await expectSettled(t);
  });
});

describe("saving in Raycast", () => {
  test("a new note, an edit, a new title and a deletion each reach the folder", async () => {
    const t = newFolder();

    assert.deepEqual(await create(t, simple("Alpha", "one")), report({ written: 1, noteCount: 1 }));
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(byTitle(t, "Alpha")));
    const inode = fs.statSync(path.join(t.folder, "Alpha.md")).ino;

    assert.deepEqual(await edit(t, "id-Alpha", { body: "two", icon: "Star" }), report({ written: 1, noteCount: 1 }));
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(byTitle(t, "Alpha")));
    assert.equal(fs.statSync(path.join(t.folder, "Alpha.md")).ino, inode);

    assert.deepEqual(await edit(t, "id-Alpha", { title: "Beta" }), report({ written: 1, removed: 1, noteCount: 1 }));
    assert.deepEqual(names(t), ["Beta.md"]);
    assert.equal(read(t, "Beta.md"), serializeNoteToMarkdown(byTitle(t, "Beta")));
    assert.deepEqual(t.trashed, ["Alpha.md"]);

    assert.deepEqual(await remove(t, ["id-Alpha"]), report({ removed: 1 }));
    assert.deepEqual(names(t), []);
    assert.deepEqual(t.trashed, ["Alpha.md", "Beta.md"]);
    assert.deepEqual(readSyncState(t.env.paths), { version: 1, folder: t.folder, records: {}, removals: [] });
    await expectSettled(t);
  });

  test("a file renamed in the folder is found again by a save, and does not come back as a second note", async () => {
    const t = newFolder();
    store(t, [simple("Plan", "the plan"), simple("Other", "other text")]);
    await syncFolder(t.env);
    fs.renameSync(path.join(t.folder, "Plan.md"), path.join(t.folder, "Archive - Plan.md"));

    await edit(t, "id-Other", { body: "edited in Raycast" });
    assert.deepEqual(await exportPending(t.env), report({ written: 1, removed: 1, noteCount: 2 }));

    assert.deepEqual(names(t), ["Other.md", "Plan.md"]);
    assert.deepEqual(t.trashed, ["Archive - Plan.md"]);
    assert.deepEqual(await syncFolder(t.env), report({ noteCount: 2 }));
    await expectSettled(t);
  });

  test("...and when it was edited as well, the edit waits for a sync, which keeps the Raycast version too", async () => {
    const t = newFolder();
    store(t, [simple("Plan", "the plan"), simple("Other", "other text")]);
    await syncFolder(t.env);
    fs.renameSync(path.join(t.folder, "Plan.md"), path.join(t.folder, "Plan v2.md"));
    fs.appendFileSync(path.join(t.folder, "Plan v2.md"), "\nadded outside\n");

    await edit(t, "id-Other", { body: "edited in Raycast" });
    assert.deepEqual(await exportPending(t.env), report({ noteCount: 2 }));
    assert.deepEqual(names(t), ["Other.md", "Plan v2.md"]);

    assert.deepEqual(
      await syncFolder(t.env),
      report({ updated: 1, written: 1, removed: 1, conflicts: 1, noteCount: 2 }),
    );
    assert.equal(byTitle(t, "Plan").body, "the plan\n\nadded outside");
    assert.deepEqual(names(t), ["Other.md", "Plan.md"]);
    assert.equal(t.trashed.length, 2);
    assert.match(trashedContent(t, 0), /the plan\n$/);
    assert.equal(t.trashed[1], "Plan v2.md");
    await expectSettled(t);
  });

  test("a new note is not written under a name that another note's record still holds", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "the first note")]);
    await syncFolder(t.env);
    // The file is deleted outside, and the note renamed without the folder following
    fs.rmSync(path.join(t.folder, "Alpha.md"));
    change(t, "id-Alpha", { title: "Alpha (old)" });

    await create(t, simple("Alpha", "a brand new note", { id: "id-new" }));
    assert.deepEqual(names(t), ["Alpha-2.md"]);
    await exportPending(t.env);
    await syncFolder(t.env);

    assert.deepEqual(names(t), ["Alpha-(old).md", "Alpha-2.md"]);
    assert.deepEqual(
      notesOf(t).map((note) => [note.title, note.body]),
      [
        ["Alpha (old)", "the first note"],
        ["Alpha", "a brand new note"],
      ],
    );
    assert.deepEqual(t.trashed, []);
    await expectSettled(t);
  });

  test("a file in the folder that is brought in with Import Notes becomes the note's own file", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    put(t, "Ideas.md", "some ideas, written in another editor\n");
    put(t, "Tagged.md", "---\ntags: [work]\naliases: [t]\n---\n\ntagged text\n");
    const before = snapshot(t);

    assert.deepEqual(await importFromFolder(t, "Ideas.md", "Tagged.md"), report({ noteCount: 3 }));

    // Nothing is written next to them, and nothing is rewritten yet
    assert.deepEqual(snapshot(t), before);
    assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 3 }));
    assert.deepEqual(names(t), ["Alpha.md", "Ideas.md", "Tagged.md"]);
    assert.deepEqual(
      notesOf(t).map((note) => [note.title, note.body, note.tags]),
      [
        ["Alpha", "one", []],
        ["Ideas", "some ideas, written in another editor", []],
        ["Tagged", "tagged text", ["work"]],
      ],
    );
    assert.match(read(t, "Ideas.md"), /^---\ntitle: "Ideas"\n/);
    assert.match(read(t, "Tagged.md"), /aliases: \[t\]/);
    assert.deepEqual(t.trashed, []);
    await expectSettled(t);
  });

  test("...also when it begins with its own heading, which Import Notes keeps in the note", async () => {
    const t = newFolder();
    store(t, []);
    put(t, "Ideas.md", "# Ideas\n\nsome ideas\n");

    assert.deepEqual(await importFromFolder(t, "Ideas.md"), report({ noteCount: 1 }));
    assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 1 }));

    assert.deepEqual(names(t), ["Ideas.md"]);
    assert.equal(byTitle(t, "Ideas").body, "# Ideas\n\nsome ideas");
    assert.match(read(t, "Ideas.md"), /^---\ntitle: "Ideas"\n[^]*---\n\n# Ideas\n\nsome ideas\n$/);
    assert.deepEqual(t.trashed, []);
    await expectSettled(t);
  });

  test("a new note leaves a file at its name alone when the file says something else", async () => {
    const t = newFolder();
    store(t, []);
    put(t, "Ideas.md", "my own file, not a note\n");
    const before = snapshot(t);

    assert.deepEqual(await create(t, simple("Ideas", "typed in Raycast")), report({ written: 1, noteCount: 1 }));

    assert.deepEqual(names(t), ["Ideas-2.md", "Ideas.md"]);
    assert.deepEqual(snapshot(t)["Ideas.md"], before["Ideas.md"]);
    assert.deepEqual(t.trashed, []);
  });

  test("saving does not look at other notes' files", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    await syncFolder(t.env);
    put(t, "Beta.md", read(t, "Beta.md").replace("two", "edited in the folder"));
    const before = snapshot(t);

    await edit(t, "id-Alpha", { body: "edited in Raycast" });
    await exportPending(t.env);

    assert.deepEqual(snapshot(t)["Beta.md"], before["Beta.md"]);
    assert.equal(byTitle(t, "Beta").body, "two");
    // ...until a sync brings the edit in
    await syncFolder(t.env);
    assert.equal(byTitle(t, "Beta").body, "edited in the folder");
    await expectSettled(t);
  });

  test("a file with changes Raycast never saw goes to the Trash before the note is written", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    const edited = read(t, "Alpha.md").replace("one", "edited in the folder");
    put(t, "Alpha.md", edited);

    assert.deepEqual(
      await edit(t, "id-Alpha", { body: "edited in Raycast" }),
      report({ written: 1, removed: 1, noteCount: 1 }),
    );

    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(byTitle(t, "Alpha")));
    assert.deepEqual(t.trashed, ["Alpha.md"]);
    assert.equal(trashedContent(t, 0), edited);
    await expectSettled(t);
  });

  test("...and stays where it is when there is no Trash", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    const edited = read(t, "Alpha.md").replace("one", "edited in the folder");
    put(t, "Alpha.md", edited);
    t.breakTrash(true);

    const result = await edit(t, "id-Alpha", { body: "edited in Raycast" });

    assert.equal(result.written, 0);
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0], /^"Alpha.md" has changes that are not in Raycast/);
    assert.equal(read(t, "Alpha.md"), edited);
    assert.equal(byTitle(t, "Alpha").body, "edited in Raycast");
    assert.equal(readSyncState(t.env.paths).records["id-Alpha"].pending, undefined);
  });

  test("a note deleted while the folder was away does not come back", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    await syncFolder(t.env);
    // Deleted without the folder: the file is still there
    forget(t, ["id-Alpha"]);
    assert.deepEqual(names(t), ["Alpha.md", "Beta.md"]);

    assert.deepEqual(await syncFolder(t.env), report({ removed: 1, noteCount: 1 }));

    assert.deepEqual(names(t), ["Beta.md"]);
    assert.deepEqual(t.trashed, ["Alpha.md"]);
    assert.deepEqual(
      notesOf(t).map((note) => note.title),
      ["Beta"],
    );
    assert.deepEqual(readSyncState(t.env.paths).removals, []);
    await expectSettled(t);
  });

  test("...unless its file was changed afterwards: then it is a new note, not rubbish", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    forget(t, ["id-Alpha"]);
    put(t, "Alpha.md", read(t, "Alpha.md").replace("one", "written after the note was deleted"));

    assert.deepEqual(await syncFolder(t.env), report({ imported: 1, noteCount: 1 }));

    assert.deepEqual(t.trashed, []);
    assert.equal(byTitle(t, "Alpha").body, "written after the note was deleted");
    assert.notEqual(byTitle(t, "Alpha").id, "id-Alpha");
    await expectSettled(t);
  });

  test("a file that cannot be moved to the Trash is left in the folder and not imported again", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    await syncFolder(t.env);
    t.breakTrash(true);

    const result = await remove(t, ["id-Alpha"]);

    assert.deepEqual(result.problems, ['"Alpha.md" could not be moved to the Trash and was left in the folder']);
    assert.deepEqual(names(t), ["Alpha.md", "Beta.md"]);
    const again = await syncFolder(t.env);
    assert.equal(again.imported, 0);
    assert.deepEqual(
      notesOf(t).map((note) => note.title),
      ["Beta"],
    );
    // Once the Trash works, the file goes
    t.breakTrash(false);
    assert.deepEqual(await syncFolder(t.env), report({ removed: 1, noteCount: 1 }));
    assert.deepEqual(names(t), ["Beta.md"]);
    await expectSettled(t);
  });

  test("deleting every note moves all the files in one go", async () => {
    let calls = 0;
    const t = newFolder();
    const trash = t.env.trash;
    t.env.trash = (filePaths) => {
      calls++;
      return trash(filePaths);
    };
    const many = Array.from({ length: 60 }, (_, i) => simple(`Note ${i}`, `body ${i}`));
    store(t, many);
    await syncFolder(t.env);
    put(t, "Mine.md", "---\ntitle: Mine\n---\n\nnot a note yet\n");

    const result = await remove(
      t,
      many.map((note) => note.id),
    );

    assert.deepEqual(result, report({ removed: 60 }));
    assert.equal(calls, 1);
    assert.deepEqual(names(t), ["Mine.md"]);
    assert.deepEqual(readSyncState(t.env.paths).removals, []);
  });

  test("a note from before the update is deleted together with the file the published version wrote", async () => {
    const t = newFolder();
    storeAsPublished(t, [legacyNotes[0], legacyNotes[2]]);
    put(t, "Shopping-List.md", golden.exported["Shopping-List.md"]);
    put(t, "No-Tags.md", golden.exported["No-Tags.md"]);

    await remove(t, [byTitle(t, "Shopping List").id]);

    assert.deepEqual(names(t), ["No-Tags.md"]);
    assert.deepEqual(t.trashed, ["Shopping-List.md"]);
  });
});

describe("when something is in the way", () => {
  test("a folder that is not there is reported and nothing is changed", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    const notes = fs.readFileSync(t.env.paths.notes, "utf8");
    fs.rmSync(t.folder, { recursive: true });
    await assert.rejects(syncFolder(t.env), FolderUnavailableError);
    await assert.rejects(exportPending(t.env), FolderUnavailableError);
    fs.writeFileSync(t.folder, "a file, not a folder");
    await assert.rejects(syncFolder(t.env), (error: Error) => error.message === `Invalid Folder: ${t.folder}`);
    assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), notes);
  });

  test("a notes file that cannot be read stops the sync before it touches the folder", async () => {
    const t = newFolder();
    fs.writeFileSync(t.env.paths.notes, '[{"title": "Alpha", "body": "cut off');
    put(t, "Idea.md", "from the folder\n");
    const before = snapshot(t);
    await assert.rejects(syncFolder(t.env), StoreUnreadableError);
    await assert.rejects(exportPending(t.env), StoreUnreadableError);
    assert.deepEqual(snapshot(t), before);
    assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), '[{"title": "Alpha", "body": "cut off');
  });

  test("pointing the extension at another folder starts over there and leaves the old one alone", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    const other = path.join(tempDir("other"), "notes");
    fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, "Alpha.md"), "---\ntitle: Alpha\n---\n\nsomeone else's Alpha\n");
    const elsewhere = { ...t.env, folder: other };

    const result = await syncFolder(elsewhere);

    // As on a first sync: the file wins, the Raycast version is kept
    assert.equal(result.updated, 1);
    assert.equal(result.conflicts, 1);
    assert.equal(byTitle(t, "Alpha").body, "someone else's Alpha");
    assert.equal(readSyncState(t.env.paths).folder, other);
    assert.match(read(t, "Alpha.md"), /one/);
  });

  test("a save by another command while the sync was deciding makes it decide again", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    put(t, "Idea.md", "---\ntitle: Idea\n---\n\nfrom the folder\n");
    let decisions = 0;
    t.env.newId = () => {
      if (decisions++ === 0) {
        // Another command saves a note between the sync looking and the sync acting
        transact(t.env.paths, (draft) => {
          draft.notes.push(simple("Other", "made in Raycast at the same moment"));
        });
      }
      return `imported-${decisions}`;
    };

    const result = await syncFolder(t.env);

    assert.equal(decisions, 2);
    assert.deepEqual(result, report({ imported: 1, written: 2, noteCount: 3 }));
    assert.deepEqual(
      notesOf(t).map((note) => note.title),
      ["Alpha", "Other", "Idea"],
    );
    assert.equal(byTitle(t, "Other").body, "made in Raycast at the same moment");
    assert.equal(byTitle(t, "Idea").body, "from the folder");
    assert.deepEqual(names(t), ["Alpha.md", "Idea.md", "Other.md"]);
    await expectSettled(t);
  });

  test("two commands syncing at the same time import each file once", async () => {
    const root = tempDir("race");
    const t = makeFolderEnv(root);
    const count = 40;
    store(t, [simple("Alpha", "one")]);
    for (let i = 0; i < count; i++) {
      put(t, `file ${i}.md`, `content ${i}\n`);
    }

    const exits = await Promise.all(Array.from({ length: 4 }, () => runAlongside("sync", root, "3")));

    assert.deepEqual(exits, [0, 0, 0, 0]);
    const notes = notesOf(t);
    assert.deepEqual(
      notes.map((note) => note.title).sort(),
      ["Alpha", ...Array.from({ length: count }, (_, i) => `file ${i}`)].sort(),
    );
    assert.equal(new Set(notes.map((note) => note.id)).size, count + 1);
    assert.deepEqual(names(t), notes.map((note) => `${slugify(note.title)}.md`).sort());
    for (const note of notes) {
      assert.equal(read(t, `${slugify(note.title)}.md`), serializeNoteToMarkdown(note));
    }
    // Nothing was lost on the way: every original is in the Trash exactly once
    assert.deepEqual(
      fs
        .readdirSync(t.trashDir)
        .map((name) => name.slice(name.indexOf(" ") + 1))
        .sort(),
      Array.from({ length: count }, (_, i) => `file ${i}.md`).sort(),
    );
    await expectSettled(t);
  });

  test("commands syncing and saving all at once lose nothing and double nothing", async () => {
    const root = tempDir("busy");
    const t = makeFolderEnv(root);
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    await syncFolder(t.env);
    // Three kinds of new file: one that stays as it is, one that gets the header, one that moves
    const shapes = 12;
    for (let i = 0; i < shapes; i++) {
      put(t, `Kept-${i}.md`, `---\ntitle: Kept ${i}\ncustom: ${i}\n---\n\nkept ${i}\n`);
      put(t, `Plain-${i}.md`, `plain ${i}\n`);
      put(t, `Moved ${i}.md`, `moved ${i}\n`);
    }

    const exits = await Promise.all([
      runAlongside("sync", root, "4"),
      runAlongside("save", root, "Ann"),
      runAlongside("sync", root, "4"),
      runAlongside("save", root, "Bob"),
      runAlongside("sync", root, "4"),
    ]);
    assert.deepEqual(exits, [0, 0, 0, 0, 0]);
    // Whatever a command had to leave for later is done by the next sync
    const last = await syncFolder(t.env);
    assert.deepEqual(last.problems, []);

    const notes = notesOf(t);
    const expected: Record<string, string> = { Alpha: "one", Beta: "two" };
    for (let i = 0; i < shapes; i++) {
      expected[`Kept ${i}`] = `kept ${i}`;
      expected[`Plain-${i}`] = `plain ${i}`;
      expected[`Moved ${i}`] = `moved ${i}`;
    }
    for (const name of ["Ann", "Bob"]) {
      for (let i = 0; i < 8; i++) {
        expected[`${name} note ${i}`] = "third";
      }
    }
    assert.deepEqual(Object.fromEntries(notes.map((note) => [note.title, note.body])), expected);
    assert.equal(notes.length, Object.keys(expected).length);
    assert.equal(new Set(notes.map((note) => note.id)).size, notes.length);
    // One file per note, saying what the note says
    assert.deepEqual(names(t), notes.map((note) => `${slugify(note.title)}.md`).sort());
    for (const note of notes) {
      const text = read(t, `${slugify(note.title)}.md`);
      if (note.title.startsWith("Kept ")) {
        assert.match(text, /\ncustom: \d+\n/);
      } else {
        assert.equal(text, serializeNoteToMarkdown(note), note.title);
      }
    }
    // Nothing went to the Trash but the files that moved to another name, each once, and
    // at most an earlier version of a note that two commands wrote at the same moment
    const trashedNames = fs.readdirSync(t.trashDir).map((name) => name.slice(name.indexOf(" ") + 1));
    const moved = Array.from({ length: shapes }, (_, i) => `Moved ${i}.md`);
    assert.deepEqual(trashedNames.filter((name) => moved.includes(name)).sort(), [...moved].sort());
    for (const name of trashedNames.filter((candidate) => !moved.includes(candidate))) {
      assert.match(name, /^(Ann|Bob)-note-\d\.md$/);
    }
    await expectSettled(t);
  });

  test("a file edited in the very moment its note is being written is not written over", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await syncFolder(t.env);
    // Edited in Raycast while the folder was away, so the sync is going to write the file
    change(t, "id-Alpha", { body: "edited in Raycast" });
    put(t, "Idea.md", "---\ntitle: Idea\ntags: [fresh]\n---\n\nfrom the folder\n");
    const edited = read(t, "Alpha.md").replace("one", "edited in the folder at that very moment");
    let asked = 0;
    t.env.tagColor = () => {
      if (asked++ === 0) {
        // Asked for after the sync has decided what to do and before it writes anything
        put(t, "Alpha.md", edited);
      }
      return "blue";
    };

    const result = await syncFolder(t.env);

    // It looked again: now both sides have changed, so the file wins and Raycast's text is kept
    assert.deepEqual(result, report({ imported: 1, updated: 1, conflicts: 1, noteCount: 2 }));
    assert.equal(read(t, "Alpha.md"), edited);
    assert.equal(byTitle(t, "Alpha").body, "edited in the folder at that very moment");
    assert.equal(t.trashed.length, 1);
    assert.match(trashedContent(t, 0), /edited in Raycast/);
    await expectSettled(t);
  });

  // A sync that is killed after it wrote a note's file under its new name and before the
  // old file went to the Trash
  const interruptedMove = async (): Promise<TestFolder> => {
    const root = tempDir("crash");
    const t = makeFolderEnv(root);
    storeAsPublished(t, [legacyNotes[8]]);
    assert.equal(legacyNotes[8].title, "日本語のメモ");
    put(t, ".md", golden.exported[".md"]);
    assert.equal(await runAlongside("crash", root), 7);
    // The new file is written, the old one is still there, and the state says so
    assert.deepEqual(names(t), [".md", "日本語のメモ.md"]);
    const interrupted = readSyncState(t.env.paths);
    assert.deepEqual(
      Object.values(interrupted.records).map((record) => [record.file, record.pending]),
      [["日本語のメモ.md", true]],
    );
    assert.deepEqual(
      interrupted.removals.map((removal) => [removal.file, removal.note]),
      [[".md", notesOf(t)[0].id]],
    );
    return t;
  };

  test("a sync that dies half way through a move is finished by the next one", async () => {
    const t = await interruptedMove();

    assert.deepEqual(await syncFolder(t.env), report({ removed: 1, noteCount: 1 }));

    assert.deepEqual(names(t), ["日本語のメモ.md"]);
    assert.equal(read(t, "日本語のメモ.md"), golden.exported[".md"]);
    assert.deepEqual(t.trashed, [".md"]);
    assert.deepEqual(
      notesOf(t).map((note) => note.title),
      ["日本語のメモ"],
    );
    await expectSettled(t);
  });

  test("...and so is one that died before the new file was written", async () => {
    const t = await interruptedMove();
    fs.rmSync(path.join(t.folder, "日本語のメモ.md"));

    assert.deepEqual(await syncFolder(t.env), report({ written: 1, removed: 1, noteCount: 1 }));

    assert.deepEqual(names(t), ["日本語のメモ.md"]);
    assert.equal(read(t, "日本語のメモ.md"), golden.exported[".md"]);
    assert.deepEqual(t.trashed, [".md"]);
    assert.equal(notesOf(t).length, 1);
    await expectSettled(t);
  });

  test("...and one that died while writing: the cut-off file is never read as an edit", async () => {
    const t = await interruptedMove();
    put(t, "日本語のメモ.md", golden.exported[".md"].slice(0, 50));

    assert.deepEqual(await syncFolder(t.env), report({ written: 1, removed: 2, noteCount: 1 }));

    assert.deepEqual(names(t), ["日本語のメモ.md"]);
    assert.equal(read(t, "日本語のメモ.md"), golden.exported[".md"]);
    assert.deepEqual([...t.trashed].sort(), [".md", "日本語のメモ.md"]);
    assert.equal(notesOf(t)[0].body, legacyNotes[8].body);
    await expectSettled(t);
  });

  for (const [when, deleteNote] of [
    ["with the folder at hand", (t: TestFolder, id: string) => remove(t, [id])],
    [
      "while the folder was away",
      (t: TestFolder, id: string) => {
        forget(t, [id]);
        return syncFolder(t.env);
      },
    ],
  ] as const) {
    test(`...and a note deleted ${when} before that takes both of its files with it`, async () => {
      const t = await interruptedMove();

      assert.deepEqual(await deleteNote(t, notesOf(t)[0].id), report({ removed: 2 }));

      assert.deepEqual(names(t), []);
      assert.deepEqual([...t.trashed].sort(), [".md", "日本語のメモ.md"]);
      assert.deepEqual(await syncFolder(t.env), report({}));
      assert.deepEqual(notesOf(t), []);
      assert.deepEqual(readSyncState(t.env.paths).removals, []);
    });
  }
});

describe("things in the folder that are not files", () => {
  test("a folder with the name a note's file would get is left alone, and the note gets the next name", async () => {
    const t = newFolder();
    fs.mkdirSync(path.join(t.folder, "Alpha.md"));
    fs.writeFileSync(path.join(t.folder, "Alpha.md", "inside.md"), "not a note\n");
    store(t, [simple("Alpha", "one")]);

    assert.deepEqual(await syncFolder(t.env), report({ written: 1, noteCount: 1 }));

    assert.deepEqual(names(t), ["Alpha-2.md", "Alpha.md"]);
    assert.equal(read(t, "Alpha-2.md"), serializeNoteToMarkdown(byTitle(t, "Alpha")));
    assert.deepEqual(fs.readdirSync(path.join(t.folder, "Alpha.md")), ["inside.md"]);
    assert.deepEqual(notesOf(t).length, 1, "nothing is imported from it");
    assert.deepEqual(t.trashed, []);
    assert.deepEqual(await syncFolder(t.env), report({ noteCount: 1 }));
  });
});

describe("exporting once to a folder of one's choosing", () => {
  const exportTo = (t: TestFolder, folder: string) => exportOnce({ ...t.env, folder });
  const otherFolder = (t: TestFolder): string => {
    const folder = path.join(t.support, "..", "export");
    fs.mkdirSync(folder);
    return folder;
  };
  const filesIn = (folder: string): string[] => fs.readdirSync(folder).sort();

  test("every note is written, under the names a sync would use", async () => {
    const t = newFolder();
    store(t, [
      simple("Alpha", "one"),
      simple("What?", "first", { createdAt: "2026-01-01T00:00:00.000Z" }),
      simple("What", "second"),
      simple("日本語のメモ", "本文"),
    ]);
    const folder = otherFolder(t);

    assert.deepEqual(await exportTo(t, folder), report({ written: 4, noteCount: 4 }));

    assert.deepEqual(filesIn(folder), ["Alpha.md", "What-2.md", "What.md", "日本語のメモ.md"]);
    assert.equal(fs.readFileSync(path.join(folder, "Alpha.md"), "utf8"), serializeNoteToMarkdown(byTitle(t, "Alpha")));
    assert.equal(fs.readFileSync(path.join(folder, "What.md"), "utf8"), serializeNoteToMarkdown(byTitle(t, "What?")));
    // Exporting again finds everything in place
    assert.deepEqual(await exportTo(t, folder), report({ noteCount: 4 }));
  });

  test("a file that already says what its note says is left alone; one that differs goes to the Trash first", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    const folder = otherFolder(t);
    const alpha = path.join(folder, "Alpha.md");
    const beta = path.join(folder, "Beta.md");
    fs.writeFileSync(alpha, serializeNoteToMarkdown(byTitle(t, "Alpha")));
    fs.utimesSync(alpha, OLD, OLD);
    fs.writeFileSync(beta, "something else that was in the way\n");

    assert.deepEqual(await exportTo(t, folder), report({ written: 1, removed: 1, noteCount: 2 }));

    assert.equal(fs.statSync(alpha).mtimeMs, OLD.getTime());
    assert.equal(fs.readFileSync(beta, "utf8"), serializeNoteToMarkdown(byTitle(t, "Beta")));
    assert.deepEqual(t.trashed, ["Beta.md"]);
    assert.equal(trashedContent(t, 0), "something else that was in the way\n");
  });

  test("...and stays as it is when there is no Trash", async () => {
    const t = newFolder();
    store(t, [simple("Beta", "two")]);
    const folder = otherFolder(t);
    fs.writeFileSync(path.join(folder, "Beta.md"), "something else that was in the way\n");
    t.breakTrash(true);

    const result = await exportTo(t, folder);

    assert.equal(result.written, 0);
    assert.equal(result.problems.length, 1);
    assert.equal(fs.readFileSync(path.join(folder, "Beta.md"), "utf8"), "something else that was in the way\n");
  });

  test("files that are not a note's are not touched, whatever they say about themselves", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    const folder = otherFolder(t);
    const others: Record<string, string> = {
      "Renamed copy.md": serializeNoteToMarkdown(byTitle(t, "Alpha")),
      // Earlier exports kept under names that begin like the note's own
      "Alpha (keep).md": serializeNoteToMarkdown(byTitle(t, "Alpha")),
      "Alpha v1.md": serializeNoteToMarkdown({ ...byTitle(t, "Alpha"), body: "an older text" }),
      "Journal.md": "---\ntitle: Journal\n---\n\nmine\n",
      "notes.txt": "not Markdown",
    };
    for (const [name, content] of Object.entries(others)) {
      fs.writeFileSync(path.join(folder, name), content);
    }

    assert.deepEqual(await exportTo(t, folder), report({ written: 1, noteCount: 1 }));

    assert.deepEqual(filesIn(folder), [
      "Alpha (keep).md",
      "Alpha v1.md",
      "Alpha.md",
      "Journal.md",
      "Renamed copy.md",
      "notes.txt",
    ]);
    for (const [name, content] of Object.entries(others)) {
      assert.equal(fs.readFileSync(path.join(folder, name), "utf8"), content);
    }
    assert.deepEqual(t.trashed, []);
    assert.equal(notesOf(t).length, 1);
  });

  test("what is remembered about the Auto Save folder is not disturbed", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one"), simple("Beta", "two")]);
    await syncFolder(t.env);
    // A deletion that is still waiting for the folder
    forget(t, ["id-Beta"]);
    const state = fs.readFileSync(t.env.paths.sync, "utf8");
    const notes = fs.readFileSync(t.env.paths.notes, "utf8");
    const before = snapshot(t);

    await exportTo(t, otherFolder(t));

    assert.equal(fs.readFileSync(t.env.paths.sync, "utf8"), state);
    assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), notes);
    assert.deepEqual(snapshot(t), before);
    assert.deepEqual(await syncFolder(t.env), report({ removed: 1, noteCount: 1 }));
  });

  test("a folder that is not there is reported", async () => {
    const t = newFolder();
    store(t, [simple("Alpha", "one")]);
    await assert.rejects(exportTo(t, path.join(t.folder, "missing")), FolderUnavailableError);
  });
});

describe("finding a note's file", () => {
  test("the file a note was synced with, or the one the published version wrote", async () => {
    const t = newFolder();
    store(t, [simple("What?", "first", { createdAt: "2026-01-01T00:00:00.000Z" }), simple("What", "second")]);
    const [first, second] = notesOf(t);
    assert.equal(findNoteFile(t.env.paths, t.folder, first), undefined);

    put(t, "What.md", serializeNoteToMarkdown(first));
    assert.equal(findNoteFile(t.env.paths, t.folder, first), path.join(t.folder, "What.md"));

    await syncFolder(t.env);
    assert.equal(findNoteFile(t.env.paths, t.folder, first), path.join(t.folder, "What.md"));
    assert.equal(findNoteFile(t.env.paths, t.folder, second), path.join(t.folder, "What-2.md"));
    assert.equal(findNoteFile(t.env.paths, path.join(t.folder, "missing"), first), undefined);
  });
});
