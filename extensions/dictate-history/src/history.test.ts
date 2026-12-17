// node --test src/history.test.ts
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { dayTitle, historyQuery, length, removeEntry } from "./history.ts";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE transcription_history(id INTEGER PRIMARY KEY, timestamp INTEGER, transcription_text TEXT,
    post_processed_text TEXT, source_name TEXT, word_count INTEGER, duration_ms INTEGER);
  INSERT INTO transcription_history(timestamp, transcription_text, post_processed_text, source_name) VALUES
    (1, 'First thing', NULL, NULL), (2, 'um second', 'It''s 50% done', NULL), (3, 'A meeting', NULL, 'meeting.m4a'),
    (4, ' \n', NULL, NULL), (5, 'a\\b_c', NULL, NULL);`);
const find = (text: string, limit?: number) =>
  db
    .prepare(historyQuery(text, limit))
    .all()
    .map((row) => row.said);

test("newest first, cleaned up, without files and blanks", () => {
  assert.deepEqual(find(""), ["a\\b_c", "It's 50% done", "First thing"]);
  assert.deepEqual(find("", 1), ["a\\b_c"]);
});

test("searches for exactly what was typed", () => {
  assert.deepEqual(find("FIRST"), ["First thing"]);
  assert.deepEqual(find("it's"), ["It's 50% done"]);
  assert.deepEqual(find("50%"), ["It's 50% done"]);
  assert.deepEqual(find("\\b_"), ["a\\b_c"]);
  assert.deepEqual(find("a_meeting"), []);
  assert.deepEqual(find("' OR 1=1 --"), []);
});

test("removes one entry and its recording, and nothing else", () => {
  const folder = mkdtempSync(join(tmpdir(), "dictate-history-"));
  const at = (name: string) => join(folder, name);
  mkdirSync(at("recordings"));
  for (const name of ["recordings/one.wav", "recordings/two.wav", "keep.txt"]) writeFileSync(at(name), "");
  const file = new DatabaseSync(at("history.db"));
  file.exec(`CREATE TABLE transcription_history(id INTEGER PRIMARY KEY, file_name TEXT NOT NULL);
    INSERT INTO transcription_history(file_name) VALUES ('one.wav'), ('two.wav'), ('../keep.txt'), ('');`);
  for (const id of [1, 1, 3, 4]) removeEntry(id, at("history.db"));
  assert.deepEqual(
    file
      .prepare("SELECT id FROM transcription_history")
      .all()
      .map((row) => row.id),
    [2],
  );
  assert.ok(!existsSync(at("recordings/one.wav")));
  assert.ok(existsSync(at("recordings/two.wav")) && existsSync(at("keep.txt")));
  file.close();
  rmSync(folder, { recursive: true });
});

test("days and lengths", () => {
  const now = new Date(2026, 11, 16, 0, 5);
  assert.equal(dayTitle(new Date(2026, 11, 16, 0, 1).getTime() / 1000, now), "Today");
  assert.equal(dayTitle(new Date(2026, 11, 15, 23, 59).getTime() / 1000, now), "Yesterday");
  assert.equal(length(3400), "3 sec");
  assert.equal(length(125_000), "2 min 5 sec");
});
