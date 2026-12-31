import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { historyPath, searchHistory } from "../src/history.ts";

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
});
