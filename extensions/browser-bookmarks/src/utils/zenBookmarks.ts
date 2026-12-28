import { closeSync, openSync, readSync, statSync } from "node:fs";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Folder = {
  id: number;
  parentId: number;
  title: string;
  guid: string;
};

type Bookmark = {
  id: number;
  parentId: number;
  title: string;
  urlString: string;
};

const FOLDERS_QUERY = `
  SELECT moz_bookmarks.id AS id,
    moz_bookmarks.parent AS parentId,
    moz_bookmarks.title AS title,
    moz_bookmarks.guid AS guid
  FROM moz_bookmarks
  WHERE moz_bookmarks.type = 2
    AND moz_bookmarks.title IS NOT NULL
    AND moz_bookmarks.title <> ''
    AND moz_bookmarks.fk IS NULL;
`;

const BOOKMARKS_QUERY = `
  SELECT moz_places.id AS id,
    moz_bookmarks.parent AS parentId,
    moz_bookmarks.title AS title,
    moz_places.url AS urlString
  FROM moz_bookmarks LEFT JOIN moz_places ON moz_bookmarks.fk = moz_places.id
  WHERE moz_bookmarks.type = 1
    AND moz_bookmarks.title IS NOT NULL
    AND moz_places.url IS NOT NULL;
`;

function fileState(path: string) {
  const file = statSync(path, { bigint: true, throwIfNoEntry: false });
  return file && `${file.ino}:${file.size}:${file.mtimeNs}`;
}

function walSalts(path: string) {
  let fd;
  try {
    fd = openSync(path, "r");
    const salts = Buffer.alloc(8);
    const bytesRead = readSync(fd, salts, 0, salts.length, 16);
    return salts.toString("hex", 0, bytesRead);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

async function copySnapshot(dbPath: string, snapshot: string) {
  const wal = dbPath + "-wal";
  for (let attempt = 0; attempt < 3; attempt++) {
    const databaseState = fileState(dbPath);
    const walState = fileState(wal);
    const salts = walSalts(wal);
    await copyFile(dbPath, snapshot);
    try {
      await copyFile(wal, snapshot + "-wal");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      await rm(snapshot + "-wal", { force: true });
    }

    if (databaseState === fileState(dbPath) && walState === fileState(wal) && salts === walSalts(wal)) return;
  }
  throw new Error("Zen bookmarks changed during all three copy attempts");
}

export async function readZenBookmarks(dbPath: string) {
  // Zen locks the live database and may still have committed bookmarks in its write-ahead log.
  const directory = await mkdtemp(join(tmpdir(), "zen-bookmarks-"));
  const snapshot = join(directory, "places.sqlite");
  try {
    await copySnapshot(dbPath, snapshot);
    const db = new DatabaseSync(snapshot, { readOnly: true });
    try {
      return {
        folders: db.prepare(FOLDERS_QUERY).all() as Folder[],
        bookmarks: db.prepare(BOOKMARKS_QUERY).all() as Bookmark[],
      };
    } finally {
      db.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
