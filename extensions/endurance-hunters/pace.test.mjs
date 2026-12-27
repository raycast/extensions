import { test } from "node:test";
import assert from "node:assert/strict";
import { calculate, toolsURL } from "./src/pace.ts";

test("pace rounds once and split times use the original elapsed time", () => {
  const result = calculate("3", "10:01");
  assert.equal(result.pace, "3:20");
  assert.deepEqual(result.splits, [
    { distance: "1", elapsed: "3:20" },
    { distance: "2", elapsed: "6:41" },
    { distance: "3", elapsed: "10:01" },
  ]);
});

test("decimal comma, hours, final partial kilometre and sub-kilometre", () => {
  const result = calculate("21,0975", "1:45:00");
  assert.equal(result.pace, "4:59");
  assert.equal(result.splits.length, 22);
  assert.deepEqual(result.splits.at(-1), { distance: "21.0975", elapsed: "1:45:00" });
  assert.deepEqual(calculate("0.4", "1:20").splits, [{ distance: "0.4", elapsed: "1:20" }]);
});

test("bad inputs never produce a report", () => {
  for (const distance of ["", "0", "-5", "abc", "1e2", "0.00001", "1001", "NaN"]) {
    assert.throws(() => calculate(distance, "15:00"));
  }
  for (const time of ["", "0:00", "0:60", "1:60:00", "5", "1:2", "1:00:00:00", "0:01"]) {
    assert.throws(() => calculate("10", time));
  }
});

test("fixed destination excludes user input", () => {
  assert.equal(toolsURL, "https://endurance-hunters.ru/en/tools");
});
