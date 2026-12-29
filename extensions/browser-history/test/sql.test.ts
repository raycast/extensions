import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { candidatesQuery } from "../src/sql.ts";

test("candidates match every word in the title or address, whatever the case", () => {
  const database = new DatabaseSync(":memory:");
  database.exec(
    "CREATE TABLE urls (url TEXT, title TEXT, visit_count INTEGER, typed_count INTEGER, last_visit_time INTEGER, hidden INTEGER)",
  );
  const insert = database.prepare("INSERT INTO urls VALUES (?, ?, 1, 0, 13400000000000000, ?)");
  insert.run("https://ya.ru/", "Яндекс", 0);
  insert.run("https://example.com/sale", "It's 100% off", 0);
  insert.run("https://hidden.example/", "Яндекс", 1);
  const find = (searchText: string) =>
    database
      .prepare(candidatesQuery(searchText))
      .all()
      .map(({ url }) => url);

  for (const searchText of ["яндекс", "Яндекс", "ЯНДЕКС", "ya.ru янд"]) {
    assert.deepEqual(find(searchText), ["https://ya.ru/"], searchText);
  }
  for (const searchText of ["it's", "100%", "EXAMPLE off"]) {
    assert.deepEqual(find(searchText), ["https://example.com/sale"], searchText);
  }
  assert.deepEqual(find("1%0"), []);
  assert.equal(find("").length, 2);
});
