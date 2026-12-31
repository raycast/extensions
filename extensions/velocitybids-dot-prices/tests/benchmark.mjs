import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { citation, filterRows } from "../src/benchmark.ts";
const rows = JSON.parse(
  readFileSync(new URL("../src/data.json", import.meta.url)),
);
test("coverage and intervals", () => {
  for (const [metric, count, states] of [
    ["Price", 472, 21],
    ["Annual change", 32, 32],
    ["Bid spread", 18, 18],
  ]) {
    const group = filterRows(rows, metric, "");
    assert.equal(group.length, count);
    assert.equal(new Set(group.map((r) => r.code)).size, states);
    for (const row of group) {
      const [low, high, mid] = [...row.band.split(" to "), row.median].map(
        (s) => Number(s.replace(/[$,%]/g, "")),
      );
      assert.ok(low <= mid && mid <= high);
      assert.match(citation(row), /Source: VelocityBids/);
      assert.ok(
        citation(row).includes(row.period) && citation(row).includes(row.band),
      );
      assert.doesNotMatch(citation(row), /undefined/);
    }
  }
});
test("state codes, multiword units, missing cells and quoted median", () => {
  const [row] = filterRows(rows, "Price", "ar square yard milling");
  assert.match(citation(row), /per square yard: \$5.20/);
  assert.ok(filterRows(rows, "", "OR").every((r) => r.code === "OR"));
  assert.equal(
    filterRows(rows, "Annual change", "new york")[0].median,
    "10.8%",
  );
  assert.equal(filterRows(rows, "Bid spread", "Oregon")[0].median, "9.4%");
  assert.deepEqual(filterRows(rows, "", "nonexistent"), []);
});
