import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { optionsFrom, parseCivilDate, fromRomanDate, toRomanDate, formatCivilDate } from "../src/lib/roman-calendar.ts";
import { calendarTiles } from "../src/lib/tiles.ts";
import { fasti } from "../src/lib/fasti.ts";
import { temporal, missal } from "../src/lib/liturgy.ts";

test("English by default, French on request, same Latin", () => {
  const pref = JSON.parse(readFileSync("package.json", "utf8")).preferences.find((p) => p.name === "language");
  assert.equal(pref.default, "en");
  assert.deepEqual(
    pref.data.map((d) => d.value),
    ["en", "fr"],
  );
  const date = parseCivilDate("21 December 2026");
  const en = toRomanDate(date, optionsFrom({ grammar: true }));
  const fr = toRomanDate(date, optionsFrom({ language: "fr", grammar: true }));
  assert.deepEqual(en.full, fr.full);
  assert.equal(en.translation[1], "12th day before the Kalends of January");
  assert.deepEqual(fr.translation, fr.french);
  assert.match(en.notes[0], /accusative/);
  assert.match(fr.notes[0], /accusatif/);
  assert.equal(formatCivilDate(date, true, en.options.language), "Monday, 21 December 2026");
  assert.equal(formatCivilDate(date, true, fr.options.language), "lundi 21 décembre 2026");
  assert.equal(calendarTiles(en, "")[3].title, "Kalends");
  assert.equal(calendarTiles(fr, "")[3].title, "Kalendes");
});
test("BCE, calendar, liturgy and errors", () => {
  const date = parseCivilDate("15 March 44 BCE");
  assert.deepEqual(date, parseCivilDate("15 mars 44 av. J.-C."));
  assert.deepEqual(fromRomanDate("Id. Mart. 44 BCE").civil, date);
  assert.match(fasti(date, "en").event, /Caesar/);
  assert.match(temporal("2026-04-05", false, "en").feast, /Easter/);
  assert.equal(missal("<h2>St. Joseph</h2> 1st class White vestments", "en"), "St. Joseph · Class 1 · white");
  assert.throws(
    () => parseCivilDate("???"),
    (e) => e.english.startsWith("Enter a date") && e.message.startsWith("Saisis"),
  );
});
