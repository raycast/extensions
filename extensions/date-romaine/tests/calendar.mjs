import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_OPTIONS,
  parseCivilDate,
  toRomanDate,
  fromRomanDate,
  isoDate,
  monthLength,
  civilToAstro,
} from "../src/lib/roman-calendar.ts";

test("Saisies ambiguës ou contradictoires", () => {
  for (const s of ["21-12-26", "15-03-44", "15-03-04 av. J.-C."]) assert.throws(() => parseCivilDate(s));
  for (const s of ["2026 2027", "2026 A.D. A.V.C.", "44 A.C.N. A.D.", "-44 A.D."])
    assert.throws(() => fromRomanDate("Kal. Ian. " + s));
  for (const s of ["29/02/1900", "05/10/1582", "14/10/1582", "01/01/0"])
    assert.throws(() => toRomanDate(parseCivilDate(s)));
});
test("Chronologie, macrons et calendrier grégorien proleptique", () => {
  assert.equal(isoDate(parseCivilDate("04/10/1582")), "1582-10-14");
  assert.equal(isoDate(parseCivilDate("15 mars 44 av. J.-C.")), "-000043-03-13");
  assert.equal(toRomanDate(parseCivilDate("15 mars 44 av. J.-C.")).auc, 710);
  assert.equal(toRomanDate(parseCivilDate("25/02/2028")).bis, true);
  const r = toRomanDate(parseCivilDate("2026-12-21"), { ...DEFAULT_OPTIONS, macrons: true, grammar: true });
  assert.equal(r.latin, "ante diem duodecimum Kalendās Iānuāriās");
  assert.match(r.notes[0], /accusatif/);
});
test("Allers-retours sur 11 années, 8 combinaisons, avec et sans macrons", () => {
  for (const year of [-753, -44, -1, 1, 1582, 1700, 1900, 2000, 2026, 2028, 3000])
    for (let month = 1; month <= 12; month++)
      for (let day = 1; day <= monthLength(civilToAstro(year), month, year < 1582); day++) {
        if (year === 1582 && month === 10 && day > 4 && day < 15) continue;
        const date = { year, month, day };
        for (const yearCounting of ["ad", "auc"])
          for (const numerals of ["additive", "subtractive"])
            for (const gregorianShift of [true, false])
              for (const macrons of [true, false]) {
                const o = { yearCounting, numerals, gregorianShift, macrons };
                const r = toRomanDate(date, o);
                for (const s of [r.abbreviated + " " + r.yearAbbreviated, r.full.join(" "), r.capitals.join(" ")]) {
                  const back = fromRomanDate(s, o);
                  assert.deepEqual(back.civil, date, s);
                  assert.equal(back.weekdayMismatch, false);
                }
              }
      }
});

import { calendarTiles } from "../src/lib/tiles.ts";
import { temporal, general, missal, easter } from "../src/lib/liturgy.ts";
import { fasti } from "../src/lib/fasti.ts";
import { existsSync } from "node:fs";

test("Widget · quatre largeurs, identifiants uniques et images locales", () => {
  const r = toRomanDate(parseCivilDate("21/12/2026"));
  const tiles = calendarTiles(r, "21 décembre 2026");
  assert.equal(new Set(tiles.map((t) => t.id)).size, 4);
  for (const width of [1, 2, 3, 4]) {
    const page = tiles.slice(0, width);
    assert.equal(page.length, width);
    assert.equal(page[0].copy, "a. d. XII Kal. Ian. MMDCCLXXIX A.V.C.");
    for (const t of page) if (t.icon.endsWith(".png")) assert.ok(existsSync("assets/" + t.icon));
  }
  assert.equal(tiles[3].title, "Kalendes");
});
test("Fêtes, temps liturgiques et fastes", () => {
  assert.equal(new Date(easter(2026)).toISOString().slice(0, 10), "2026-04-05");
  assert.equal(temporal("2026-02-01", true).season, "Septuagésime");
  assert.equal(temporal("2026-02-01", false).season, "Temps ordinaire");
  assert.equal(temporal("2026-12-21", false).season, "Avent");
  assert.match(fasti(parseCivilDate("17/12/2026")).event, /Saturnalia/);
  assert.match(fasti(parseCivilDate("01/01/2026")).status, /faste/);
});
test("Décodage sur fiches simulées", () => {
  assert.equal(missal("<h2>St. Joseph</h2> 1st class White vestments"), "St. Joseph · Classe 1 · blanc");
  const e = { date: Date.UTC(2026, 3, 5) / 1000, event_key: "Easter", name: "Pâques" };
  assert.equal(general({ litcal: [e] }, "2026-04-05", { litcal: [{ ...e, name: "Pascha" }] }), "Pâques · Pascha");
  assert.throws(() => missal(""));
  assert.throws(() => general({ litcal: [] }, "2026-04-05"));
  assert.deepEqual(parseCivilDate("-000043-03-13"), parseCivilDate("15 mars 44 av. J.-C."));
});
