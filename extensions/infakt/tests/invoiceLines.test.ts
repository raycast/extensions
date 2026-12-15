import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildServices,
  emptyLine,
  lineErrors,
  lineFromProduct,
  linesFromDraft,
  linesFromServices,
  previewLine,
  productKey,
} from "@/utils/invoiceLines";

const consulting = { id: 7, uuid: "p-7", name: "Consulting", unit: "h", tax_symbol: "23", unit_net_price: 15050 };
const training = { id: 8, uuid: "p-8", name: "Training", unit: "szt.", tax_symbol: "zw", unit_net_price: 20000 };
const products = [consulting, training];

const service = {
  id: 70,
  name: "Discontinued service",
  unit: "szt.",
  tax_symbol: "8",
  quantity: 2,
  unit_net_price: 9000,
  unit_net_price_before_discount: 10000,
  net_price: 18000,
  tax_price: 1440,
  gross_price: 19440,
  discount: "10.0",
  gtu_id: 12,
  pkwiu: "62.01",
  symbol: null,
};

test("picking a product fills in its unit price and a quantity of 1", () => {
  assert.deepEqual(lineFromProduct(consulting), { source: productKey(consulting), unitNetPrice: "150.50", quantity: "1" });
});

test("a new line is sent in grosze with the quantity the user typed", () => {
  const line = { ...lineFromProduct(consulting), unitNetPrice: "99,99", quantity: "10" };

  assert.deepEqual(buildServices([line], { products }), [
    { name: "Consulting", unit: "h", tax_symbol: "23", quantity: 10, unit_net_price: 9999 },
  ]);
});

test("a new line keeps the tax codes of its product", () => {
  const coded = { ...consulting, gtu_id: 12, pkwiu: "62.02", flat_rate_tax_symbol: "12" as const };
  const [sent] = buildServices([lineFromProduct(coded)], { products: [coded] });

  assert.deepEqual([sent.gtu_id, sent.pkwiu, sent.flat_rate_tax_symbol], [12, "62.02", "12"]);
});

test("an update also carries the gross price, which inFakt does not derive there", () => {
  const line = { ...lineFromProduct(consulting), unitNetPrice: "100", quantity: "2" };

  assert.deepEqual(buildServices([line], { products, withGrossPrice: true })[0].gross_price, 24600);
});

test("editing keeps the fields the form does not show, even when the product is gone from the catalogue", () => {
  const [line] = linesFromServices([service]);

  assert.equal(line.unitNetPrice, "100.00");
  assert.deepEqual(buildServices([line], { products: [], services: [service], withGrossPrice: true }), [
    {
      name: "Discontinued service",
      unit: "szt.",
      tax_symbol: "8",
      quantity: 2,
      unit_net_price: 10000,
      gross_price: 19440,
      discount: "10.0",
      gtu_id: 12,
      pkwiu: "62.01",
    },
  ]);
});

test("lineErrors names each field that would break the invoice", () => {
  assert.deepEqual(lineErrors(lineFromProduct(consulting), { products }), {});
  assert.deepEqual(Object.keys(lineErrors(emptyLine(), { products })), ["source"]);
  assert.deepEqual(Object.keys(lineErrors({ ...lineFromProduct(consulting), unitNetPrice: "1x", quantity: "0" }, { products })), [
    "unitNetPrice",
    "quantity",
  ]);
});

test("a product that is not loaded is reported instead of sent without a name", () => {
  const line = lineFromProduct(consulting);

  assert.ok(lineErrors(line, { products: [] }).source);
  assert.throws(() => buildServices([line], { products: [] }));
});

test("previewLine returns nothing until the numbers are valid", () => {
  assert.equal(previewLine({ ...lineFromProduct(training), quantity: "" }, { products }), null);
  assert.deepEqual(previewLine(lineFromProduct(training), { products }), { net: 20000, tax: 0, gross: 20000 });
});

test("a saved draft restores every line", () => {
  const draft = {
    client_id: "1",
    "source-0": "product:7",
    "unit-net-price-0": "10,50",
    "quantity-0": "3",
    "source-1": "product:8",
    "unit-net-price-1": "5",
    "quantity-1": "1",
  };

  assert.deepEqual(linesFromDraft(draft), [
    { source: "product:7", unitNetPrice: "10,50", quantity: "3" },
    { source: "product:8", unitNetPrice: "5", quantity: "1" },
  ]);
  assert.deepEqual(linesFromDraft(undefined), [emptyLine()]);
  assert.deepEqual(linesFromDraft({ client_id: "1" }), [emptyLine()]);
});
