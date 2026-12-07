import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { execFileSync } from "child_process";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { buildSlimDb } from "./zoteroApi";

// zoteroApi only needs a support directory to exist when it is imported.
vi.mock("@raycast/api", async () => ({ environment: { supportPath: (await import("os")).tmpdir() } }));

const dir = mkdtempSync(path.join(tmpdir(), "zotero-slim-"));

// A cut-down Zotero schema with a personal library, a group library and a
// subscribed RSS feed (libraries.type = 'feed').
const SOURCE_SQL = `
CREATE TABLE itemTypes (itemTypeID INTEGER PRIMARY KEY, typeName TEXT);
CREATE TABLE libraries (libraryID INTEGER PRIMARY KEY, type TEXT);
CREATE TABLE groups (groupID INTEGER PRIMARY KEY, libraryID INT, name TEXT);
CREATE TABLE items (itemID INTEGER PRIMARY KEY, itemTypeID INT, libraryID INT, key TEXT);
CREATE TABLE deletedItems (itemID INTEGER PRIMARY KEY, dateDeleted TEXT);
CREATE TABLE tags (tagID INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE itemTags (itemID INT, tagID INT, type INT);
CREATE TABLE fields (fieldID INTEGER PRIMARY KEY, fieldName TEXT);
CREATE TABLE itemData (itemID INT, fieldID INT, valueID INT);
CREATE TABLE itemDataValues (valueID INTEGER PRIMARY KEY, value TEXT);
CREATE TABLE itemAttachments (itemID INTEGER PRIMARY KEY, parentItemID INT, contentType TEXT, path TEXT);
CREATE TABLE creators (creatorID INTEGER PRIMARY KEY, firstName TEXT, lastName TEXT);
CREATE TABLE itemCreators (itemID INT, creatorID INT, creatorTypeID INT, orderIndex INT);
CREATE TABLE creatorTypes (creatorTypeID INTEGER PRIMARY KEY, creatorType TEXT);
CREATE TABLE collections (collectionID INTEGER PRIMARY KEY, collectionName TEXT, libraryID INT, key TEXT);
CREATE TABLE collectionItems (collectionID INT, itemID INT, orderIndex INT);
CREATE TABLE itemNotes (itemID INTEGER PRIMARY KEY, parentItemID INT, note TEXT);

INSERT INTO itemTypes VALUES (1, 'journalArticle');
INSERT INTO libraries VALUES (1, 'user'), (2, 'group'), (3, 'feed');
INSERT INTO groups VALUES (100, 2, 'Lab');
INSERT INTO items VALUES (10, 1, 1, 'USER0001'), (20, 1, 2, 'GROUP001'), (30, 1, 3, 'FEED0001');
INSERT INTO tags VALUES (1, 'mine'), (2, 'feedtag');
INSERT INTO itemTags VALUES (10, 1, 0), (30, 2, 0);
INSERT INTO fields VALUES (1, 'title');
INSERT INTO itemDataValues VALUES (1, 'User paper'), (2, 'Group paper'), (3, 'Feed post');
INSERT INTO itemData VALUES (10, 1, 1), (20, 1, 2), (30, 1, 3);
INSERT INTO creators VALUES (1, 'Ada', 'Lovelace'), (2, 'Feed', 'Author');
INSERT INTO itemCreators VALUES (10, 1, 1, 0), (30, 2, 1, 0);
INSERT INTO creatorTypes VALUES (1, 'author');
INSERT INTO collections VALUES (1, 'Reading', 1, 'COLL0001');
INSERT INTO collectionItems VALUES (1, 10, 0);
`;

function query(db: string, sql: string): string {
  return execFileSync("/usr/bin/sqlite3", [db, sql]).toString().trim();
}

describe("buildSlimDb", () => {
  const source = path.join(dir, "zotero.sqlite");
  const slim = path.join(dir, "zotero.slim");

  beforeAll(() => {
    execFileSync("/usr/bin/sqlite3", [source, SOURCE_SQL]);
    expect(buildSlimDb(source, slim)).not.toBeNull();
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("leaves out RSS feed libraries and their items", () => {
    expect(query(slim, "SELECT group_concat(libraryID) FROM libraries")).toBe("1,2");
    expect(query(slim, "SELECT group_concat(itemID) FROM items")).toBe("10,20");
  });

  it("only copies per-item rows of the kept items", () => {
    expect(query(slim, "SELECT group_concat(value) FROM itemDataValues")).toBe("User paper,Group paper");
    expect(query(slim, "SELECT group_concat(name) FROM tags")).toBe("mine");
    expect(query(slim, "SELECT group_concat(lastName) FROM creators")).toBe("Lovelace");
    expect(query(slim, "SELECT count(*) FROM itemTags")).toBe("1");
  });

  it("keeps collections and groups", () => {
    expect(query(slim, "SELECT collectionName FROM collections")).toBe("Reading");
    expect(query(slim, "SELECT name FROM groups")).toBe("Lab");
  });
});
