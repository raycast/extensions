import assert from "node:assert/strict";
import fsSync from "node:fs";
import fs, { mkdtemp, rm } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { readZenBookmarks } from "../src/utils/zenBookmarks.ts";

test("reads Zen folders and bookmarks before and after a WAL checkpoint", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "zen-profile-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "places.sqlite");
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA locking_mode = EXCLUSIVE;
      PRAGMA journal_mode = WAL;
      PRAGMA wal_autocheckpoint = 0;
      CREATE TABLE moz_bookmarks (id, parent, title, guid, type, fk);
      CREATE TABLE moz_places (id, url);
      PRAGMA wal_checkpoint(TRUNCATE);
      INSERT INTO moz_bookmarks VALUES (2, 1, 'Work', 'work', 2, NULL), (3, 2, 'First', 'first', 1, 10);
      INSERT INTO moz_places VALUES (10, 'https://example.org/first');
    `);

    const { folders, bookmarks } = await readZenBookmarks(path);
    assert.equal(folders[0].title, "Work");
    assert.equal(bookmarks[0].parentId, folders[0].id);
    assert.equal(bookmarks[0].urlString, "https://example.org/first");

    await t.test("retries when Zen checkpoints between the database and WAL copies", async (t) => {
      const { copyFile } = fs;
      const copy = t.mock.method(fs, "copyFile", async (source, destination) => {
        await copyFile(source, destination);
        if (source === path && copy.mock.callCount() === 1) db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      });
      syncBuiltinESMExports();
      try {
        const { folders, bookmarks } = await readZenBookmarks(path);
        assert.equal(folders[0]?.title, "Work");
        assert.equal(bookmarks[0]?.title, "First");
        assert.equal(copy.mock.callCount(), 4);
      } finally {
        copy.mock.restore();
        syncBuiltinESMExports();
      }
    });

    db.exec(`
      PRAGMA wal_checkpoint(TRUNCATE);
      INSERT INTO moz_bookmarks VALUES (4, 2, 'Second', 'second', 1, 11);
      INSERT INTO moz_places VALUES (11, 'https://example.org/second');
    `);
    assert.deepEqual((await readZenBookmarks(path)).bookmarks.map((b) => b.title).sort(), ["First", "Second"]);

    for (const mode of ["PASSIVE", "RESTART"]) {
      await t.test(`retries when a ${mode} checkpoint resets the WAL without changing its size or mtime`, async (t) => {
        db.exec(`UPDATE moz_bookmarks SET title = '${mode}' WHERE id = 3`);
        const { statSync } = fsSync;
        const { copyFile } = fs;
        const stat = t.mock.method(fsSync, "statSync", (...args) => ({ ...statSync(...args), mtimeNs: 0n }));
        const copy = t.mock.method(fs, "copyFile", async (source, destination) => {
          await copyFile(source, destination);
          if (source !== path || copy.mock.callCount() !== 1) return;
          const size = statSync(path + "-wal").size;
          db.exec(
            `PRAGMA wal_checkpoint(${mode}); UPDATE moz_places SET url = 'https://example.org/${mode}' WHERE id = 10`,
          );
          assert.equal(statSync(path + "-wal").size, size);
        });
        syncBuiltinESMExports();
        try {
          const { bookmarks } = await readZenBookmarks(path);
          assert.equal(bookmarks.find((bookmark) => bookmark.id === 10)?.title, mode);
          assert.equal(copy.mock.callCount(), 4);
        } finally {
          stat.mock.restore();
          copy.mock.restore();
          syncBuiltinESMExports();
        }
      });
    }
  } finally {
    db.close();
  }

  assert.equal((await readZenBookmarks(path)).bookmarks.length, 2);
});
