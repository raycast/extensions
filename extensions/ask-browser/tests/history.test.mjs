import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { historyPath, searchHistory as search } from "../src/history.ts";

function searchHistory(path, query) {
  return search(path, query, { readRows: async (db, sql) =>
    JSON.parse(execFileSync("/usr/bin/sqlite3", ["-json", db, sql], { encoding: "utf8" }) || "[]") });
}

test("history follows the selected space profile", () => {
  const space_profiles = { 48: 50 };
  assert.match(historyPath({ space: 48, space_profiles }), /Profile-50\/History$/);
  assert.match(historyPath({ space: 2, space_profiles }), /Default\/History$/);
});

test("shows recent web pages and treats query terms literally", async t => {
  const dir = mkdtempSync(join(tmpdir(), "ask history "));
  t.after(() => rmSync(dir, { recursive: true }));
  const db = join(dir, "History");
  execFileSync("/usr/bin/sqlite3", [db, `
    CREATE TABLE urls(url TEXT, title TEXT, last_visit_time INTEGER, hidden INTEGER);
    INSERT INTO urls VALUES
      ('https://example.org','Adam''s 100%',11644473601000000,0),
      ('http://example.com','New',11644473602000000,0),
      ('https://hidden.org','Hidden',11644473603000000,1),
      ('javascript:alert(1)','Unsafe',11644473604000000,0);`]);
  const rows = await searchHistory(db, "");
  assert.deepEqual(rows.map(row => row.visited), [2000, 1000]);
  assert.deepEqual(await searchHistory(db, "100% EXAMPLE Adam's"), [rows[1]]);
  assert.deepEqual(await searchHistory(db, "' OR 1=1 --"), []);
  execFileSync("/usr/bin/sqlite3", [db, `
    INSERT INTO urls VALUES ('https://school.org','École',11644473600001000,0);
    WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<501)
    INSERT INTO urls SELECT 'https://example.org/' || i, 'Café',11644473603000000+i,0 FROM seq;`]);
  assert.deepEqual((await searchHistory(db, "école")).map(row => row.title), ["École"]);
  assert.equal((await searchHistory(db, "CAFÉ")).length, 200);
});
