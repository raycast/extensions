// A change to the notes, and what it means for the Markdown folder.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { deleteNotes, setSummary, toggleTag, updateTag } from "../src/lib/edits";
import { serializeNoteToMarkdown } from "../src/lib/frontmatter";
import type { Note } from "../src/lib/types";
import { commit, exportCommitted } from "../src/storage/changes";
import type { Workspace } from "../src/storage/changes";
import { exportPending, FolderUnavailableError, syncFolder } from "../src/storage/folder";
import { readStore, readSyncState, transact } from "../src/storage/store";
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

const setUp = (notes: Note[]): { t: TestFolder; withFolder: Workspace; withoutFolder: Workspace } => {
  const t = makeFolderEnv(tempDir("changes"));
  transact(t.env.paths, (draft) => {
    draft.notes = notes.map((item) => ({ ...item }));
    draft.tags = [{ name: "work", color: "red" }];
  });
  return { t, withFolder: { paths: t.env.paths, folder: t.env }, withoutFolder: { paths: t.env.paths } };
};

const names = (t: TestFolder): string[] => fs.readdirSync(t.folder).sort();
const read = (t: TestFolder, name: string): string => fs.readFileSync(path.join(t.folder, name), "utf8");
const stored = (t: TestFolder, title: string): Note => {
  const found = readStore(t.env.paths).notes.find((item) => item.title === title);
  assert.ok(found, `no note titled ${title}`);
  return found;
};

describe("what a change is found to have touched", () => {
  test("a new note, an edited one and a deleted one are each reported", () => {
    const { t, withoutFolder } = setUp([note("Alpha"), note("Beta"), note("Gamma")]);
    const committed = commit(withoutFolder, (draft) => {
      draft.notes.push(note("Delta"));
      draft.notes[0].body = "edited";
      deleteNotes(draft, ["id-Gamma"]);
      return "done";
    });
    assert.equal(committed.result, "done");
    assert.deepEqual(
      [...committed.saved],
      [
        ["id-Alpha", note("Alpha")],
        ["id-Delta", undefined],
      ],
    );
    assert.deepEqual(committed.deleted, [{ title: "Gamma" }]);
    assert.deepEqual(
      readStore(t.env.paths).notes.map((item) => item.title),
      ["Alpha", "Beta", "Delta"],
    );
  });

  test("a change to something that is not in the file is saved without bothering the folder", () => {
    const { t, withFolder } = setUp([note("Alpha")]);
    const committed = commit(withFolder, (draft) => {
      setSummary(draft, "id-Alpha", "short");
      draft.notes[0].pinned = true;
      draft.notes[0].updatedAt = "2026-12-01T00:00:00.000Z";
    });
    assert.equal(committed.saved.size, 0);
    assert.deepEqual(committed.deleted, []);
    assert.equal(stored(t, "Alpha").summary, "short");
  });

  test("a change that changes nothing reports nothing", () => {
    const { t, withFolder } = setUp([note("Alpha")]);
    const before = fs.readFileSync(t.env.paths.notes, "utf8");
    const committed = commit(withFolder, () => undefined);
    assert.equal(committed.saved.size, 0);
    assert.equal(fs.readFileSync(t.env.paths.notes, "utf8"), before);
  });

  test("a note added without an id is given one and reported under it", () => {
    const { t, withoutFolder } = setUp([]);
    const committed = commit(withoutFolder, (draft) => {
      draft.notes.push({ ...note("Alpha"), id: "" });
    });
    const [id] = [...committed.saved.keys()];
    assert.ok(id);
    assert.equal(stored(t, "Alpha").id, id);
  });
});

describe("bringing the folder up to date", () => {
  const apply = async <T>(workspace: Workspace, change: Parameters<typeof commit<T>>[1]) => {
    const committed = commit(workspace, change);
    return { committed, report: await exportCommitted(workspace, committed) };
  };

  test("each kind of change reaches the folder", async () => {
    const { t, withFolder } = setUp([]);

    let { report } = await apply(withFolder, (draft) => {
      draft.notes.push(note("Alpha"), note("Beta", { tags: ["work"] }));
    });
    assert.equal(report?.written, 2);
    assert.deepEqual(names(t), ["Alpha.md", "Beta.md"]);

    ({ report } = await apply(withFolder, (draft) => {
      draft.notes[0].body = "edited";
    }));
    assert.equal(report?.written, 1);
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(stored(t, "Alpha")));

    ({ report } = await apply(withFolder, (draft) => {
      draft.notes[0].title = "Alpha renamed";
    }));
    assert.deepEqual(names(t), ["Alpha-renamed.md", "Beta.md"]);
    assert.deepEqual(t.trashed, ["Alpha.md"]);

    ({ report } = await apply(withFolder, (draft) => toggleTag(draft, "id-Alpha", "work")));
    assert.match(read(t, "Alpha-renamed.md"), /tags: \["work"\]/);

    // One change to the tag list rewrites the file of every note that has the tag
    ({ report } = await apply(withFolder, (draft) => updateTag(draft, "work", { name: "job", color: "red" })));
    assert.equal(report?.written, 2);
    assert.match(read(t, "Alpha-renamed.md"), /tags: \["job"\]/);
    assert.match(read(t, "Beta.md"), /tags: \["job"\]/);

    ({ report } = await apply(withFolder, (draft) => deleteNotes(draft, ["id-Beta"])));
    assert.equal(report?.removed, 1);
    assert.deepEqual(names(t), ["Alpha-renamed.md"]);
    assert.deepEqual(t.trashed, ["Alpha.md", "Beta.md"]);

    // Nothing is left for a sync to do
    assert.deepEqual(
      { ...(await syncFolder(t.env)), noteCount: 0 },
      {
        imported: 0,
        updated: 0,
        written: 0,
        removed: 0,
        conflicts: 0,
        noteCount: 0,
        problems: [],
      },
    );
  });

  test("without a folder, or with nothing to tell it, the folder is not looked at", async () => {
    const { t, withFolder, withoutFolder } = setUp([note("Alpha")]);
    const edited = commit(withoutFolder, (draft) => {
      draft.notes[0].body = "edited";
    });
    assert.equal(await exportCommitted(withoutFolder, edited), undefined);
    assert.deepEqual(names(t), []);

    fs.rmSync(t.folder, { recursive: true });
    const summarized = commit(withFolder, (draft) => setSummary(draft, "id-Alpha", "short"));
    assert.equal(await exportCommitted(withFolder, summarized), undefined);
  });

  test("when the folder is away the change is saved all the same, and the file follows later", async () => {
    const { t, withFolder } = setUp([note("Alpha")]);
    await syncFolder(t.env);
    const away = `${t.folder}-away`;
    fs.renameSync(t.folder, away);

    const committed = commit(withFolder, (draft) => {
      draft.notes[0].body = "edited while the folder was away";
      draft.notes.push(note("Beta"));
    });
    await assert.rejects(exportCommitted(withFolder, committed), FolderUnavailableError);
    assert.equal(stored(t, "Alpha").body, "edited while the folder was away");

    fs.renameSync(away, t.folder);
    const later = await exportPending(t.env);
    assert.equal(later.written, 2);
    assert.equal(read(t, "Alpha.md"), serializeNoteToMarkdown(stored(t, "Alpha")));
    assert.equal(read(t, "Beta.md"), serializeNoteToMarkdown(stored(t, "Beta")));
  });

  test("a note deleted while the folder was away takes its file with it once the folder is back", async () => {
    const { t, withFolder } = setUp([note("Alpha"), note("Beta")]);
    await syncFolder(t.env);
    const away = `${t.folder}-away`;
    fs.renameSync(t.folder, away);

    const committed = commit(withFolder, (draft) => deleteNotes(draft, ["id-Alpha"]));
    assert.deepEqual(committed.deleted, [{ title: "Alpha", file: "Alpha.md" }]);
    await assert.rejects(exportCommitted(withFolder, committed), FolderUnavailableError);
    assert.equal(readSyncState(t.env.paths).removals.length, 1);

    fs.renameSync(away, t.folder);
    assert.equal((await syncFolder(t.env)).removed, 1);
    assert.deepEqual(names(t), ["Beta.md"]);
    assert.deepEqual(
      readStore(t.env.paths).notes.map((item) => item.title),
      ["Beta"],
    );
  });
});
