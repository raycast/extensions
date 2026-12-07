import assert from "node:assert/strict";
import test from "node:test";
import { calculateVat, parseVatRate } from "../src/vat.ts";

test("scorpora e aggiunge il 22% allo stesso importo", () => {
  assert.deepEqual(calculateVat("790", 22), {
    net: "647,54",
    gross: "963,80",
    removedVat: "142,46",
    addedVat: "173,80",
  });
});

test("legge gli importi in formato italiano", () => {
  assert.deepEqual(calculateVat(" 1.234,56 ", 10), {
    net: "1.122,33",
    gross: "1.358,02",
    removedVat: "112,23",
    addedVat: "123,46",
  });
});

test("accetta il punto decimale e arrotonda mezzo centesimo", () => {
  assert.deepEqual(calculateVat("0.05", 10), {
    net: "0,05",
    gross: "0,06",
    removedVat: "0,00",
    addedVat: "0,01",
  });
});

test("gestisce zero e rifiuta input incompleti o non numerici", () => {
  assert.deepEqual(calculateVat("0", 22), {
    net: "0,00",
    gross: "0,00",
    removedVat: "0,00",
    addedVat: "0,00",
  });
  assert.equal(calculateVat("100,", 22), null);
  assert.equal(calculateVat("12 euro", 22), null);
});

test("calcola l'IVA con un'aliquota decimale e arrotonda mezzo centesimo", () => {
  assert.deepEqual(calculateVat("2", 8.25), {
    net: "1,85",
    gross: "2,17",
    removedVat: "0,15",
    addedVat: "0,17",
  });
});

test("legge aliquote con la virgola o il punto e rifiuta valori fuori intervallo", () => {
  assert.equal(parseVatRate(" 8,25 "), 8.25);
  assert.equal(parseVatRate("8.25"), 8.25);
  assert.equal(parseVatRate("0"), 0);
  assert.equal(parseVatRate("100,00"), 100);
  for (const input of ["", "-1", "100,01", "8,255", "8e1", "8,"]) {
    assert.equal(parseVatRate(input), null);
  }
});
