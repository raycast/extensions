import assert from "node:assert/strict";
import test from "node:test";
import { getEndpointRows, getStatus } from "../src/endpoint-status.ts";

function endpoint(key: string, ...checks: boolean[]) {
  return { key, name: key, results: checks.map((success) => ({ success })) };
}

test("only the latest check determines status", () => {
  assert.equal(getStatus(endpoint("recovered", false, true)), "UP");
  assert.equal(getStatus(endpoint("failed", true, false)), "DOWN");
});

test("missing, null and empty results are unknown", () => {
  const pending = { key: "pending", name: "Pending" };
  assert.equal(getStatus(pending), "UNKNOWN");
  assert.equal(getStatus({ ...pending, results: null }), "UNKNOWN");
  assert.equal(getStatus(endpoint("pending")), "UNKNOWN");
  assert.deepEqual(getEndpointRows([]), []);
});

test("failures and unknowns take priority before the 12-row limit", () => {
  const healthy = Array.from({ length: 12 }, (_, index) => endpoint(String(index), true));
  const rows = getEndpointRows([...healthy, endpoint("pending"), endpoint("failed", false)]);
  assert.deepEqual(
    rows.map(({ endpoint }) => endpoint.key),
    ["failed", "pending", ...healthy.slice(0, 10).map(({ key }) => key)],
  );
});
