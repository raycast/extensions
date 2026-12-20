import assert from "node:assert/strict";
import test from "node:test";
import { formatUptime, selectEndpoint } from "../src/service-status.ts";

test("only a new selection defaults to the first endpoint", () => {
  const api = { key: "api" };
  const database = { key: "database" };
  assert.equal(selectEndpoint([]), undefined);
  assert.equal(selectEndpoint([api, database]), api);
  assert.equal(selectEndpoint([database], api.key), undefined);
  assert.equal(selectEndpoint([], api.key), undefined);
  assert.equal(selectEndpoint([database, api], api.key), api);
});

test("rounding preserves the difference between partial and complete uptime", () => {
  assert.equal(formatUptime(), "—");
  assert.equal(formatUptime(0), "0%");
  assert.equal(formatUptime(0.000001), "<0.01%");
  assert.equal(formatUptime(0.0001), "0.01%");
  assert.equal(formatUptime(0.987654), "98.77%");
  assert.equal(formatUptime(0.9999), "99.99%");
  assert.equal(formatUptime(0.999999), ">99.99%");
  assert.equal(formatUptime(1), "100%");
});
