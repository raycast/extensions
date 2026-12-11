import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  listBackups,
  normalizeNotes,
  readJson,
  readStore,
  readSyncState,
  restoreBackup,
  startOver,
  storePaths,
  StoreUnreadableError,
  transact,
} from "../src/storage/store";
import type { Note } from "../src/lib/types";
import { notes as legacyNotes } from "./fixtures/legacy-input";
import { tempDir } from "./helpers/temp";

const legacyJson = JSON.stringify(legacyNotes, null, 2);

const newStore = (notesText?: string, tagsText?: string) => {
  const paths = storePaths(tempDir("store"));
  if (notesText !== undefined) {
    fs.writeFileSync(paths.notes, notesText);
  }
  if (tagsText !== undefined) {
    fs.writeFileSync(paths.tags, tagsText);
  }
  return paths;
};

const note = (id: string, title = id): Note => ({
  id,
  title,
  body: `${title} body`,
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: "2026-05-07T17:00:00.000Z",
});

const withoutId = ({ id, ...rest }: Note) => {
  void id;
  return rest;
};

describe("reading", () => {
  test("a new install has no notes and nothing is written", () => {
    const paths = newStore();
    const store = readStore(paths);
    assert.equal(store.status, "ok");
    assert.deepEqual(store.notes, []);
    assert.deepEqual(store.tags, []);
    assert.deepEqual(fs.readdirSync(paths.dir), []);
  });

  test("notes saved by the published version load unchanged, each with a stable id", () => {
    const paths = newStore(legacyJson);
    const first = readStore(paths);
    const second = readStore(paths);
    assert.equal(first.status, "ok");
    assert.deepEqual(first.notes.map(withoutId), legacyNotes);
    assert.deepEqual(
      first.notes.map((n) => n.id),
      second.notes.map((n) => n.id),
    );
    assert.equal(new Set(first.notes.map((n) => n.id)).size, legacyNotes.length);
    // Reading never rewrites the file
    assert.equal(fs.readFileSync(paths.notes, "utf8"), legacyJson);
    assert.deepEqual(fs.readdirSync(paths.dir), ["quick-notes.json"]);
  });

  test("notes that share a creation date and title still get different ids", () => {
    const twin = { title: "Twin", body: "a", tags: [], is_draft: false, createdAt: "2026-01-01T00:00:00.000Z" };
    const notes = normalizeNotes([twin, { ...twin, body: "b" }, { ...twin, body: "c" }]);
    assert.equal(new Set(notes.map((n) => n.id)).size, 3);
    assert.deepEqual(
      notes.map((n) => n.id),
      normalizeNotes([twin, { ...twin, body: "b" }, { ...twin, body: "c" }]).map((n) => n.id),
    );
  });

  test("a repeated id is replaced, an existing id is kept", () => {
    const notes = normalizeNotes([note("same"), note("same", "Other"), note("unique")]);
    assert.equal(notes[0].id, "same");
    assert.notEqual(notes[1].id, "same");
    assert.equal(notes[2].id, "unique");
  });

  test("missing or odd fields are filled in without dropping what is there", () => {
    const [loaded] = normalizeNotes([
      { title: "Sparse", createdAt: "2026-01-01T00:00:00.000Z", icon: null, pinned: "yes", future: { kept: true } },
      null,
      "junk",
    ]);
    assert.equal(loaded.body, "");
    assert.deepEqual(loaded.tags, []);
    assert.equal(loaded.is_draft, false);
    assert.equal(loaded.updatedAt, "2026-01-01T00:00:00.000Z");
    assert.equal("icon" in loaded, false);
    assert.equal("pinned" in loaded, false);
    assert.deepEqual((loaded as unknown as { future: unknown }).future, { kept: true });
  });

  for (const [name, text, reason] of [
    ["invalid JSON", '[{"title": "cut off', "it is not valid JSON"],
    ["an empty file", "", "it is empty"],
    ["something other than a list", '{"notes": []}', "it does not contain a list of notes"],
  ]) {
    test(`${name} is reported, not treated as no notes`, () => {
      const paths = newStore(text);
      const store = readStore(paths);
      assert.equal(store.status, "unreadable");
      assert.equal(store.reason, reason);
      assert.throws(
        () => transact(paths, (draft) => void draft.notes.push(note("new"))),
        (error) => error instanceof StoreUnreadableError && error.reason === reason,
      );
      // The damaged file is left exactly as it was
      assert.equal(fs.readFileSync(paths.notes, "utf8"), text);
    });
  }

  test("a file with a byte order mark still loads", () => {
    const paths = newStore(`\uFEFF${JSON.stringify([note("a")])}`);
    assert.equal(readStore(paths).notes.length, 1);
  });

  // Another command can be in the middle of writing the file while this one reads it
  test("a file caught in the middle of being written is read once the write is through", () => {
    const whole = JSON.stringify([note("a")], null, 2);
    const caught: [string, () => void][] = [
      ["empty", () => fs.writeFileSync(paths.notes, "")],
      ["cut short", () => fs.writeFileSync(paths.notes, whole.slice(0, 20))],
      // Stands for a file that cannot be opened for a moment
      ["busy", () => fs.mkdirSync(paths.notes)],
    ];
    const paths = newStore();
    for (const [how, put] of caught) {
      fs.rmSync(paths.notes, { recursive: true, force: true });
      put();
      assert.equal(readJson(paths.notes, () => undefined).state, "unreadable", how);

      const waits: number[] = [];
      const read = readJson(paths.notes, (ms) => {
        waits.push(ms);
        // The other command finishes its write while this one waits
        fs.rmSync(paths.notes, { recursive: true, force: true });
        fs.writeFileSync(paths.notes, whole);
      });
      assert.deepEqual(read, { state: "ok", text: whole, value: JSON.parse(whole) }, how);
      assert.equal(waits.length, 1, how);
    }
  });

  test("a file that stays unreadable is given up on after a moment, and a missing one at once", () => {
    const paths = newStore("{ not json");
    const waits: number[] = [];
    const wait = (ms: number) => void waits.push(ms);

    assert.deepEqual(readJson(paths.notes, wait), { state: "unreadable", reason: "it is not valid JSON" });
    assert.equal(waits.length, 2);
    assert.ok(waits.every((ms) => ms > 0 && ms <= 50));

    assert.deepEqual(readJson(paths.tags, wait), { state: "missing" });
    fs.writeFileSync(paths.tags, "[]");
    assert.equal(readJson(paths.tags, wait).state, "ok");
    assert.equal(waits.length, 2, "nothing is waited for when the file reads at once or is not there");
  });
});

describe("saving", () => {
  test("the file keeps the format the published version writes", () => {
    const paths = newStore();
    transact(paths, (draft) => void draft.notes.push(note("a"), note("b")));
    assert.equal(fs.readFileSync(paths.notes, "utf8"), JSON.stringify([note("a"), note("b")], null, 2));
  });

  test("changing one note keeps every other note as it was and saves the ids", () => {
    const paths = newStore(legacyJson);
    const ids = readStore(paths).notes.map((n) => n.id);
    transact(paths, (draft) => {
      draft.notes[0].body = "edited";
    });
    const saved: Note[] = JSON.parse(fs.readFileSync(paths.notes, "utf8"));
    assert.deepEqual(
      saved.map((n) => n.id),
      ids,
    );
    assert.equal(saved[0].body, "edited");
    assert.deepEqual(saved.slice(1).map(withoutId), legacyNotes.slice(1));
  });

  test("a change is applied to what is on disk now, not to an older copy", () => {
    const paths = newStore();
    transact(paths, (draft) => void draft.notes.push(note("a")));
    const stale = readStore(paths).notes;
    transact(paths, (draft) => void draft.notes.push(note("b")));
    transact(paths, (draft) => {
      // An edit prepared while looking at the stale copy
      const target = draft.notes.find((n) => n.id === stale[0].id);
      assert.ok(target);
      target.title = "renamed";
    });
    assert.deepEqual(
      readStore(paths).notes.map((n) => n.title),
      ["renamed", "b"],
    );
  });

  test("a transaction that changes nothing writes nothing", () => {
    const paths = newStore(legacyJson);
    const before = fs.statSync(paths.notes).mtimeMs;
    transact(paths, (draft) => draft.notes.length);
    assert.equal(fs.statSync(paths.notes).mtimeMs, before);
    assert.deepEqual(fs.readdirSync(paths.dir), ["quick-notes.json"]);
  });

  test("an error inside a transaction saves nothing and releases the lock", () => {
    const paths = newStore(legacyJson);
    assert.throws(() =>
      transact(paths, (draft) => {
        draft.notes.length = 0;
        throw new Error("boom");
      }),
    );
    assert.equal(fs.readFileSync(paths.notes, "utf8"), legacyJson);
    assert.equal(fs.existsSync(paths.lock), false);
  });

  test("a note added without an id gets one", () => {
    const paths = newStore();
    transact(paths, (draft) => void draft.notes.push({ ...note(""), title: "No id" }));
    assert.match(readStore(paths).notes[0].id, /^[0-9a-f-]{36}$/);
  });

  test("tags and notes are saved together", () => {
    const paths = newStore(
      JSON.stringify([{ ...note("a"), tags: ["old"] }]),
      JSON.stringify([{ name: "old", color: "red" }]),
    );
    transact(paths, (draft) => {
      draft.tags[0].name = "new";
      draft.notes[0].tags = ["new"];
    });
    const store = readStore(paths);
    assert.deepEqual(store.tags, [{ name: "new", color: "red" }]);
    assert.deepEqual(store.notes[0].tags, ["new"]);
  });

  test("an unreadable tags file is set aside instead of overwritten", () => {
    const paths = newStore(undefined, "{broken");
    assert.deepEqual(readStore(paths).tags, []);
    transact(paths, (draft) => void draft.tags.push({ name: "t", color: "red" }), {
      now: new Date(2026, 11, 7, 9, 30, 5),
    });
    assert.deepEqual(readStore(paths).tags, [{ name: "t", color: "red" }]);
    assert.equal(fs.readFileSync(path.join(paths.dir, "tags.unreadable-2026-12-07T09-30-05.json"), "utf8"), "{broken");
  });

  test("no temporary or lock files are left behind", () => {
    const paths = newStore();
    transact(paths, (draft) => void draft.notes.push(note("a")));
    transact(paths, (draft) => void draft.tags.push({ name: "t", color: "red" }));
    assert.deepEqual(fs.readdirSync(paths.dir).sort(), ["backups", "quick-notes.json", "tags.json"]);
  });

  test("a lock left by a command that was closed mid-save is taken over", () => {
    // Long ago, or dated ahead of the clock: neither is a save in progress
    for (const offset of [-60_000, 60_000]) {
      const paths = newStore();
      fs.writeFileSync(paths.lock, "someone-else");
      const date = new Date(Date.now() + offset);
      fs.utimesSync(paths.lock, date, date);
      const started = Date.now();
      transact(paths, (draft) => void draft.notes.push(note("a")));
      assert.ok(Date.now() - started < 500);
      assert.equal(readStore(paths).notes.length, 1);
      assert.equal(fs.existsSync(paths.lock), false);
    }
  });

  test("a lock that is not released is waited for until it is too old to be a save, then taken over", () => {
    const paths = newStore();
    fs.writeFileSync(paths.lock, "someone-else");
    const started = Date.now();
    transact(paths, (draft) => void draft.notes.push(note("a")));
    const waited = Date.now() - started;
    assert.ok(waited > 1500 && waited < 2900, `waited ${waited} ms`);
    assert.equal(readStore(paths).notes.length, 1);
    // Taken over and released, so the saves that follow do not wait or go without a lock
    assert.equal(fs.existsSync(paths.lock), false);
    assert.deepEqual(fs.readdirSync(paths.dir), ["quick-notes.json"]);
  });

  test("a data file that is a link stays one, and the file it points to gets the save", () => {
    const paths = newStore();
    const shared = tempDir("shared");
    const target = path.join(shared, "notes.json");
    fs.writeFileSync(target, JSON.stringify([note("a")], null, 2));
    fs.symlinkSync(target, paths.notes);
    // A link to a file that is not there yet, as after the shared folder was emptied
    fs.symlinkSync(path.join(shared, "tags.json"), paths.tags);

    transact(paths, (draft) => {
      draft.notes.push(note("b"));
      draft.tags.push({ name: "t", color: "red" });
    });

    assert.equal(fs.lstatSync(paths.notes).isSymbolicLink(), true);
    assert.equal(fs.lstatSync(paths.tags).isSymbolicLink(), true);
    assert.deepEqual(
      (JSON.parse(fs.readFileSync(target, "utf8")) as Note[]).map((n) => n.id),
      ["a", "b"],
    );
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(shared, "tags.json"), "utf8")), [
      { name: "t", color: "red" },
    ]);
    assert.deepEqual(fs.readdirSync(shared).sort(), ["notes.json", "tags.json"]);
    assert.deepEqual(
      readStore(paths).notes.map((n) => n.id),
      ["a", "b"],
    );
  });

  test("a file that cannot be replaced is written into, also when the temporary file cannot be removed", (t) => {
    const paths = newStore(JSON.stringify([note("a")]));
    const busy = (call: string) =>
      Object.assign(new Error(`EBUSY: resource busy or locked, ${call}`), { code: "EBUSY" });
    const { renameSync, rmSync } = fs;
    // What a virus scanner on Windows does: it holds both the notes file and the new copy of it
    t.mock.method(fs, "renameSync", (from: fs.PathLike, to: fs.PathLike) => {
      if (path.basename(String(to)) === "quick-notes.json") {
        throw busy("rename");
      }
      renameSync(from, to);
    });
    t.mock.method(fs, "rmSync", (target: fs.PathLike, options?: fs.RmOptions) => {
      if (String(target).endsWith(".tmp")) {
        throw busy("unlink");
      }
      rmSync(target, options);
    });

    transact(paths, (draft) => void draft.notes.push(note("b")));

    assert.deepEqual(
      readStore(paths).notes.map((n) => n.id),
      ["a", "b"],
    );
  });
});

describe("backups", () => {
  const day = (d: number, h = 9) => new Date(2026, 11, d, h, 0, 0);

  test("the files are copied before the first change of each day", () => {
    const paths = newStore(
      JSON.stringify([note("a")], null, 2),
      JSON.stringify([{ name: "t", color: "red" }], null, 2),
    );
    transact(paths, (draft) => void draft.notes.push(note("b")), { now: day(7) });
    transact(paths, (draft) => void draft.notes.push(note("c")), { now: day(7, 15) });
    transact(paths, (draft) => void draft.notes.push(note("d")), { now: day(8) });
    assert.deepEqual(fs.readdirSync(paths.backups).sort(), ["2026-12-07", "2026-12-08"]);
    const titles = (name: string) =>
      (JSON.parse(fs.readFileSync(path.join(paths.backups, name, "quick-notes.json"), "utf8")) as Note[]).map(
        (n) => n.id,
      );
    assert.deepEqual(titles("2026-12-07"), ["a"]);
    assert.deepEqual(titles("2026-12-08"), ["a", "b", "c"]);
    assert.equal(
      fs.readFileSync(path.join(paths.backups, "2026-12-07", "tags.json"), "utf8"),
      JSON.stringify([{ name: "t", color: "red" }], null, 2),
    );
  });

  test("notes written by the published version are copied once before their first change", () => {
    const paths = newStore(legacyJson);
    transact(paths, (draft) => void draft.notes.pop(), { now: day(7) });
    transact(paths, (draft) => void draft.notes.pop(), { now: day(8) });
    assert.equal(fs.readFileSync(path.join(paths.backups, "pre-upgrade", "quick-notes.json"), "utf8"), legacyJson);
  });

  test("a new install has nothing to back up", () => {
    const paths = newStore();
    transact(paths, (draft) => void draft.notes.push(note("a")), { now: day(7) });
    assert.equal(fs.existsSync(paths.backups), false);
  });

  test("a labelled backup is taken on request", () => {
    const paths = newStore(JSON.stringify([note("a")]));
    transact(paths, () => undefined, { now: day(7), backupLabel: "unused" });
    assert.equal(fs.existsSync(paths.backups), false, "nothing changed, so nothing was copied");
    transact(paths, (draft) => void (draft.notes.length = 0), { now: day(7, 10), backupLabel: "before-delete-all" });
    assert.deepEqual(fs.readdirSync(paths.backups).sort(), ["2026-12-07", "2026-12-07T10-00-00-before-delete-all"]);
  });

  test("a change that counts on its backup is not saved when the backup cannot be written", () => {
    const paths = newStore(JSON.stringify([note("a")]));
    const before = fs.readFileSync(paths.notes, "utf8");
    fs.writeFileSync(paths.backups, "a file where the backups folder should be");

    assert.throws(
      () =>
        transact(paths, (draft) => void (draft.notes.length = 0), {
          now: day(7),
          backupLabel: "before-delete-all",
          backupRequired: true,
        }),
      /A backup could not be saved first, so nothing was changed/,
    );
    assert.equal(fs.readFileSync(paths.notes, "utf8"), before);

    // Once it can be written, the change goes through and the backup is there, once
    fs.rmSync(paths.backups);
    transact(paths, (draft) => void (draft.notes.length = 0), {
      now: day(7),
      backupLabel: "before-delete-all",
      backupRequired: true,
    });
    assert.deepEqual(readStore(paths).notes, []);
    assert.deepEqual(fs.readdirSync(paths.backups).sort(), ["2026-12-07", "2026-12-07T09-00-00-before-delete-all"]);
    assert.equal(listBackups(paths).find((backup) => backup.label === "before-delete-all")?.noteCount, 1);
  });

  test("only the newest seven daily backups are kept", () => {
    const paths = newStore(JSON.stringify([note("a")]));
    for (let d = 1; d <= 10; d++) {
      transact(paths, (draft) => void draft.notes.push(note(`n${d}`)), { now: day(d) });
    }
    assert.deepEqual(
      fs.readdirSync(paths.backups).sort(),
      ["04", "05", "06", "07", "08", "09", "10"].map((d) => `2026-12-${d}`),
    );
  });

  test("a failed backup does not block the save", () => {
    const paths = newStore(JSON.stringify([note("a")]));
    fs.writeFileSync(paths.backups, "a file where the backups folder should be");
    transact(paths, (draft) => void draft.notes.push(note("b")), { now: day(7) });
    assert.equal(readStore(paths).notes.length, 2);
  });

  test("a backup that was cut short before anything was copied is taken again", () => {
    const paths = newStore(legacyJson);
    // What is left when a command ends between making the folder and writing into it
    fs.mkdirSync(path.join(paths.backups, "pre-upgrade"), { recursive: true });
    fs.mkdirSync(path.join(paths.backups, "2026-12-07"));

    transact(paths, (draft) => void draft.notes.pop(), { now: day(7) });

    for (const name of ["pre-upgrade", "2026-12-07"]) {
      assert.equal(fs.readFileSync(path.join(paths.backups, name, "quick-notes.json"), "utf8"), legacyJson, name);
      assert.deepEqual(fs.readdirSync(path.join(paths.backups, name)), ["quick-notes.json"], name);
    }
  });

  test("only folders with a readable notes file are listed as backups", () => {
    const paths = newStore(JSON.stringify([note("a")]));
    transact(paths, (draft) => void draft.notes.push(note("b")), { now: day(7) });
    // What a file manager leaves behind, an empty folder, and a backup that was damaged
    fs.writeFileSync(path.join(paths.backups, ".DS_Store"), "junk");
    fs.mkdirSync(path.join(paths.backups, "2026-12-01"));
    fs.mkdirSync(path.join(paths.backups, "2026-12-02"));
    fs.writeFileSync(path.join(paths.backups, "2026-12-02", "quick-notes.json"), "{damaged");

    assert.deepEqual(
      listBackups(paths).map((backup) => backup.name),
      ["2026-12-07"],
    );
  });

  test("a backup can be restored over an unreadable file, which is kept", () => {
    const paths = newStore(JSON.stringify([note("a")]), JSON.stringify([{ name: "t", color: "red" }]));
    transact(paths, (draft) => void draft.notes.push(note("b")), { now: day(7) });
    fs.writeFileSync(paths.notes, "{damaged");
    assert.equal(readStore(paths).status, "unreadable");

    const [latest] = listBackups(paths);
    assert.equal(latest.name, "2026-12-07");
    assert.equal(latest.noteCount, 1);
    restoreBackup(paths, latest.name, new Date(2026, 11, 9, 8, 0, 0));

    const store = readStore(paths);
    assert.equal(store.status, "ok");
    assert.deepEqual(
      store.notes.map((n) => n.id),
      ["a"],
    );
    assert.equal(
      fs.readFileSync(path.join(paths.dir, "quick-notes.unreadable-2026-12-09T08-00-00.json"), "utf8"),
      "{damaged",
    );
  });

  test("restoring over readable notes backs them up first", () => {
    const paths = newStore(JSON.stringify([note("a")]));
    transact(paths, (draft) => void draft.notes.push(note("b")), { now: day(7) });
    restoreBackup(paths, "2026-12-07", new Date(2026, 11, 9, 8, 0, 0));
    assert.deepEqual(
      readStore(paths).notes.map((n) => n.id),
      ["a"],
    );
    const kept = JSON.parse(
      fs.readFileSync(path.join(paths.backups, "2026-12-09T08-00-00-before-restore", "quick-notes.json"), "utf8"),
    ) as Note[];
    assert.deepEqual(
      kept.map((n) => n.id),
      ["a", "b"],
    );
  });

  test("a backup says what it was taken for", () => {
    const paths = newStore(legacyJson);
    transact(paths, (draft) => void draft.notes.push(note("a")), { now: day(7) });
    transact(paths, (draft) => void (draft.notes.length = 0), { now: day(8), backupLabel: "before-delete-all" });
    restoreBackup(paths, "2026-12-07", day(9, 8));

    assert.deepEqual(Object.fromEntries(listBackups(paths).map((backup) => [backup.name, backup.label])), {
      "pre-upgrade": "pre-upgrade",
      "2026-12-07": undefined,
      "2026-12-08": undefined,
      "2026-12-08T09-00-00-before-delete-all": "before-delete-all",
      "2026-12-09T08-00-00-before-restore": "before-restore",
    });
    assert.equal(
      listBackups(paths).some((backup) => "label" in backup && backup.label === undefined),
      false,
      "a daily backup has no label at all",
    );
  });

  describe("what the sync remembers about the files", () => {
    const record = { file: "a.md", fileHash: "f", fileSem: "s", noteHash: "n" };
    const removal = { file: "old.md", fileHash: "o" };
    // Two notes, a daily backup of the first, and a sync that has seen the folder
    const synced = () => {
      const paths = newStore(JSON.stringify([note("a")]));
      transact(
        paths,
        (draft) => {
          draft.notes.push(note("b"));
          draft.sync = { version: 1, folder: "/notes", records: { a: record, b: record }, removals: [removal] };
        },
        { now: day(7) },
      );
      return paths;
    };

    test("it is forgotten when a backup takes the place of notes that cannot be read", () => {
      for (const damaged of ["{damaged", "", "{}", "null"]) {
        const paths = synced();
        fs.writeFileSync(paths.notes, damaged);
        assert.equal(readStore(paths).status, "unreadable", damaged);

        restoreBackup(paths, "2026-12-07", day(9, 8));

        assert.equal(readStore(paths).status, "ok", damaged);
        // Which files are still to go to the Trash is kept: that was decided before
        assert.deepEqual(readSyncState(paths), { version: 1, folder: "/notes", records: {}, removals: [removal] });
        assert.equal(
          fs.readFileSync(path.join(paths.dir, "quick-notes.unreadable-2026-12-09T08-00-00.json"), "utf8"),
          damaged,
          "the file that could not be read is kept",
        );
      }
    });

    test("...or of a notes file that is gone", () => {
      const paths = synced();
      fs.rmSync(paths.notes);
      restoreBackup(paths, "2026-12-07", day(9, 8));
      assert.deepEqual(readSyncState(paths).records, {});
      assert.equal(readStore(paths).notes.length, 1);
    });

    test("it is kept when the notes that are replaced could be read: they are in a backup", () => {
      const paths = synced();
      restoreBackup(paths, "2026-12-07", day(9, 8));
      assert.deepEqual(readSyncState(paths).records, { a: record, b: record });
      assert.equal(listBackups(paths)[0].label, "before-restore");
      assert.equal(listBackups(paths)[0].noteCount, 2);
    });

    test("it is forgotten when starting over, and nothing is written where nothing was remembered", () => {
      const paths = synced();
      fs.writeFileSync(paths.notes, "{damaged");
      startOver(paths, day(9, 8));
      assert.deepEqual(readSyncState(paths), { version: 1, folder: "/notes", records: {}, removals: [removal] });

      const fresh = newStore("{damaged");
      startOver(fresh, day(9, 8));
      assert.equal(fs.existsSync(fresh.sync), false);
    });
  });

  test("starting over works for a file that holds something other than a list of notes", () => {
    for (const content of ["{}", "null", '"text"', "7"]) {
      const paths = newStore(content);
      assert.equal(readStore(paths).status, "unreadable", content);
      startOver(paths, new Date(2026, 11, 9, 8, 0, 0));
      assert.equal(readStore(paths).status, "ok", content);
      assert.deepEqual(readStore(paths).notes, []);
      assert.equal(
        fs.readFileSync(path.join(paths.dir, "quick-notes.unreadable-2026-12-09T08-00-00.json"), "utf8"),
        content,
      );
    }
  });

  test("starting over sets the unreadable file aside", () => {
    const paths = newStore("{damaged");
    startOver(paths, new Date(2026, 11, 9, 8, 0, 0));
    assert.deepEqual(readStore(paths).notes, []);
    assert.equal(
      fs.readFileSync(path.join(paths.dir, "quick-notes.unreadable-2026-12-09T08-00-00.json"), "utf8"),
      "{damaged",
    );
  });

  test("starting over does nothing to a readable file", () => {
    const paths = newStore(legacyJson);
    startOver(paths);
    assert.equal(fs.readFileSync(paths.notes, "utf8"), legacyJson);
  });
});

describe("several commands saving at once", () => {
  test("no change is lost and the file is always valid", async () => {
    const paths = newStore();
    const writers = 6;
    const perWriter = 40;
    const script = path.join(process.cwd(), "tests", "helpers", "stress-writer.ts");
    const setup = path.join(process.cwd(), "tests", "setup.mjs");

    let reads = 0;
    const reader = setInterval(() => {
      // A view re-reading while others write must never see a half-written file
      assert.equal(readStore(paths).status, "ok");
      reads++;
    }, 2);

    const exits = await Promise.all(
      Array.from({ length: writers }, (_, index) => {
        const child = spawn(process.execPath, ["--import", setup, script, paths.dir, `w${index}`, String(perWriter)], {
          stdio: ["ignore", "ignore", "inherit"],
        });
        return new Promise<number | null>((resolve) => child.on("exit", resolve));
      }),
    );
    clearInterval(reader);

    assert.deepEqual(exits, Array(writers).fill(0));
    assert.ok(reads > 0);
    const notes = readStore(paths).notes;
    assert.equal(notes.length, writers * perWriter);
    assert.equal(new Set(notes.map((n) => n.id)).size, writers * perWriter);
    assert.deepEqual(fs.readdirSync(paths.dir).sort(), ["backups", "quick-notes.json"]);
  });
});
