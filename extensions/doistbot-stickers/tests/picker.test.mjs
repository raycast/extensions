import assert from "node:assert/strict";
import { test } from "node:test";
import { keywords, mostUsed, recordUse, sectionsFor } from "../src/picker.ts";

function sticker(id, name, category) {
  const item = { id, name, category };
  return { ...item, keywords: keywords(item) };
}

test("Frequently Used shows two rows on the main grid and the full history in its filter", () => {
  const items = Array.from({ length: 20 }, (_, i) => sticker(String(i), "Face " + i, i < 4 ? "Moods" : "Festive"));
  const ids = (section) => section.items.map((item) => item.id);
  const browse = (usage, filter = "") => sectionsFor(items, usage, "", filter);
  assert.deepEqual(browse({}).map((s) => s.title), ["Moods", "Festive"]);

  let usage = {};
  for (let i = 0; i < 18; i++) usage = recordUse(usage, String(i), i);
  usage = recordUse(usage, "0", 1);
  usage = recordUse(usage, "removed", 19);
  const [top, ...rest] = browse(usage);
  assert.equal(top.title, mostUsed);
  assert.equal(top.items.length, 14);
  assert.deepEqual(ids(top).slice(0, 3), ["0", "17", "16"]);
  assert.deepEqual(rest.map(ids), [["1", "2", "3"], ["4", "18", "19"]]);
  assert.deepEqual(ids(browse(usage, mostUsed)[0]), [...ids(top), "4", "3", "2", "1"]);
  assert.equal(browse(usage, "Moods")[0].title, "Moods");
  assert.deepEqual(ids(browse(usage, "Moods")[0]), ["0", "3", "2", "1"]);
});

test("typing shows a single untitled grid across categories and usage history", () => {
  const tearful = sticker("01-01", "Tearful", "Moods");
  const alert = sticker("27-07", "Backend crying alert", "Backend team");
  const items = [tearful, alert, sticker("21-07", "Android Pixel", "Android team")];
  const usage = recordUse({}, alert.id);
  const search = (query, filter = "") => sectionsFor(items, usage, query, filter);

  assert.deepEqual(search("cry"), [{ title: null, items: [alert, tearful] }]);
  assert.deepEqual(search("cry", mostUsed), [{ title: null, items: [alert] }]);
  assert.deepEqual(search("cry", "Moods"), [{ title: null, items: [tearful] }]);
  assert.deepEqual(search("  ").map((s) => s.title), [mostUsed, "Moods", "Android team"]);
});

test("search combines expressions, category, team aliases, names, and IDs without unrelated shortcuts", () => {
  const pixel = sticker("21-07", "Android Pixel", "Android team");
  const angry = sticker("23-03", "Android angry green cap", "Android team");
  const festive = sticker("03-05", "Gift bow", "Festive");
  const apple = sticker("24-04", "Apple tired headphones phone", "Apple team");
  const scientist = sticker("13-04", "Mad scientist", "Festive");
  const items = [pixel, angry, festive, apple, scientist];
  const find = (query, filter = "") =>
    sectionsFor(items, recordUse({}, angry.id), query, filter).flatMap((section) => section.items);

  assert.deepEqual(find("  SMILING  Android "), [pixel]);
  assert.deepEqual(find("smilng andriod"), [pixel]);
  assert.deepEqual(find("festive"), [festive, scientist]);
  assert.deepEqual(find("Android"), [angry, pixel]);
  assert.deepEqual(find("happy", "Festive"), [festive, scientist]);
  assert.deepEqual(find("sleepy ios"), [apple]);
  assert.deepEqual(find("drained ios"), [apple]);
  assert.deepEqual(find("angr"), [angry]);
  assert.deepEqual(find("mad scientist"), [scientist]);
  assert.deepEqual(find("21-07"), [pixel]);
  assert.deepEqual(find("gift bow"), [festive]);
  assert.deepEqual(find("angry", "Festive"), []);
});

test("a valid prefix or two plausible corrections prevent a spelling guess", () => {
  const start = sticker("a", "Start", "Moods");
  const share = sticker("b", "Share", "Moods");
  const stared = sticker("c", "Stared", "Moods");
  assert.deepEqual(sectionsFor([start, share], {}, "stare", ""), []);
  assert.deepEqual(sectionsFor([start, stared], {}, "stare", ""), [{ title: null, items: [stared] }]);
});
