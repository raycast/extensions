import { expect, test } from "vitest";
import { compareVersions } from "./versions";

test.each([
  ["2.0.10", "2.0.9", 1],
  ["1.0", "1.0.0", 0],
  ["v3.1", "3.1", -1],
  ["2.0b1", "2.0", -1],
  ["2.0b2", "2.0b1", 1],
  ["0.1.17-nightly.20261216.6303", "0.1.17-nightly.20261215.6288", 1],
  ["0.1.17-nightly.20261216.6303", "0.1.17", -1],
  ["113", "111", 1],
])("compares %s with %s", (left, right, expected) => {
  expect(compareVersions(left, right)).toBe(expected);
});
