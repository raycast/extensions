import assert from "node:assert/strict";
import { test } from "node:test";

import { formatPrice } from "@/utils/formatters";
import { lineTotals, parsePrice, parseQuantity, toPriceInput } from "@/utils/money";

test("parsePrice turns every amount up to 999.99 into whole grosze", () => {
  for (let grosze = 0; grosze < 100_000; grosze++) {
    assert.equal(parsePrice((grosze / 100).toFixed(2)), grosze);
  }
});

test("parsePrice accepts a decimal comma and spaces between thousands", () => {
  assert.equal(parsePrice("12,50"), 1250);
  assert.equal(parsePrice("1 234,5"), 123450);
  assert.equal(parsePrice("1 234,50"), 123450);
});

test("parsePrice rejects anything that is not an amount", () => {
  for (const text of ["", " ", "abc", "12abc", "-5", "1.234", "1,2,3", "1.234,50", "Infinity", undefined]) {
    assert.equal(parsePrice(text), null, String(text));
  }
});

test("toPriceInput shows grosze as an editable amount", () => {
  assert.equal(toPriceInput(1999), "19.99");
  assert.equal(toPriceInput(5), "0.05");
});

test("parseQuantity accepts fractions and rejects zero, negatives and text", () => {
  assert.equal(parseQuantity("3"), 3);
  assert.equal(parseQuantity("0,5"), 0.5);
  for (const text of ["", "0", "-1", "2 szt", undefined]) assert.equal(parseQuantity(text), null, String(text));
});

test("lineTotals multiplies the unit price by the quantity", () => {
  assert.deepEqual(lineTotals({ unitNetPrice: 10000, quantity: 10, taxSymbol: "23" }), {
    net: 100000,
    tax: 23000,
    gross: 123000,
  });
});

test("lineTotals adds no VAT for symbols that are not a rate", () => {
  for (const taxSymbol of ["zw", "np", "oo", "0", "", null, undefined]) {
    assert.deepEqual(lineTotals({ unitNetPrice: 10000, quantity: 1, taxSymbol }), { net: 10000, tax: 0, gross: 10000 });
  }
});

// The example inFakt documents in its own n8n node: 33.33 x 3, 15% off, 23% VAT.
test("lineTotals takes the discount off the unit price first, like inFakt", () => {
  assert.deepEqual(lineTotals({ unitNetPrice: 3333, quantity: 3, taxSymbol: "23", discount: "15" }), {
    net: 8499,
    tax: 1955,
    gross: 10454,
  });
});

test("formatPrice uses the currency of the invoice", () => {
  assert.match(formatPrice(10000, "EUR"), /^100,00\s€$/);
  assert.match(formatPrice(10000), /^100,00\szł$/);
  assert.match(formatPrice(10000, null), /^100,00\szł$/);
});
