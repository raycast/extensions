import { strict as assert } from "node:assert";
import { test } from "node:test";
import { exportFileName } from "../src/exporting";

test("exportFileName includes a timestamp", () => {
  assert.equal(exportFileName(new Date("2026-12-27T16:20:05.000Z")), "shortcuts-2026-12-27_16-20-05.json");
});
