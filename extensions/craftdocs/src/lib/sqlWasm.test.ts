import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import initSqlJs from "../../assets/sql-wasm-fts5.js";
import { closeDatabases, loadDatabases, LoadDatabasesResult } from "./databaseLoader";
import { searchBlocksAcrossDatabases, searchDocumentsAcrossDatabases } from "./search";

const assetsPath = resolve(__dirname, "../../assets");

// Loads the shipped WebAssembly build, so a rebuild without FTS5 fails here instead of in Raycast.
describe("bundled SQLite build", () => {
  let directory: string;
  let result: LoadDatabasesResult;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "craftdocs-"));
    const wasm = readFileSync(join(assetsPath, "sql-wasm-fts5.wasm"));
    const sql = await initSqlJs({ wasmBinary: Uint8Array.from(wasm).buffer });
    const database = new sql.Database();

    database.run(
      `CREATE VIRTUAL TABLE BlockSearch USING fts5(
        id UNINDEXED, content, exactMatchContent, type UNINDEXED, entityType UNINDEXED,
        documentId UNINDEXED, customRank UNINDEXED
      )`,
    );
    for (const row of [
      ["doc-1", "Travel plans", "Travel plans", "text", "document", "doc-1", 0],
      ["block-1", "Book the café in Montréal", "Book the café in Montréal", "text", "block", "doc-1", 1],
      ["doc-2", "Groceries", "Groceries", "text", "document", "doc-2", 0],
    ]) {
      database.run("INSERT INTO BlockSearch VALUES (?, ?, ?, ?, ?, ?, ?)", row);
    }

    const path = join(directory, "space.sqlite");
    writeFileSync(path, database.export());
    database.close();

    result = await loadDatabases([{ spaceID: "space-1", path }], assetsPath);
  });

  afterAll(() => {
    closeDatabases(result?.databases ?? []);
    rmSync(directory, { recursive: true, force: true });
  });

  it("opens a database file", () => {
    expect(result.issues).toEqual([]);
    expect(result.databases).toHaveLength(1);
  });

  it("runs full-text block searches with prefixes and accents", () => {
    const blocks = searchBlocksAcrossDatabases(result.databases, "cafe mont");

    expect(blocks.map(({ id, documentName }) => [id, documentName])).toEqual([["block-1", "Travel plans"]]);
  });

  it("groups document matches with their blocks", () => {
    const documents = searchDocumentsAcrossDatabases(result.databases, "travel");

    expect(documents).toHaveLength(1);
    expect(documents[0].block.id).toBe("doc-1");
    expect(documents[0].blocks.map(({ id }) => id)).toEqual(["block-1"]);
  });

  it("lists everything when the search is empty", () => {
    expect(searchBlocksAcrossDatabases(result.databases, "")).toHaveLength(3);
  });
});
