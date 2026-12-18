import assert from "node:assert/strict";
import test from "node:test";

import { parseOllamaBalance, parseLocalModels, fetchOllamaUsage } from "./fetcher.ts";

test("Ollama calculates monthly remaining independently of purchased credits", () => {
  const { usage } = parseOllamaBalance({
    included: { balance_usd: "72.50", allowance_usd: 100, period: { until: "2027-02-01T00:00:00Z" } },
    purchased: { balance_usd: 25 },
  });
  assert.deepEqual(usage?.windows, [{ label: "Monthly", remaining: 72.5, resetsAt: "2027-02-01T00:00:00Z" }]);
  assert.deepEqual(usage?.extras, [
    { label: "Included Balance", value: "$72.50 / $100.00" },
    { label: "Purchased Credits", value: "$25.00" },
  ]);
});

test("Ollama legacy meters are remaining percentages including zero", () => {
  const { usage } = parseOllamaBalance({
    included: { session: { remaining_percent: 0, resets_at: "2027-01-01" }, weekly: { remaining_percent: 71 } },
  });
  assert.deepEqual(
    usage?.windows.map((w) => [w.label, w.remaining]),
    [
      ["Session", 0],
      ["Weekly", 71],
    ],
  );
  assert.equal(usage?.windows[0].resetsAt, "2027-01-01");
});

test("Ollama handles wallet-only accounts and malformed quotas", () => {
  const { usage } = parseOllamaBalance({
    included: { balance_usd: 0, allowance_usd: 0 },
    purchased: { balance_usd: 3 },
  });
  assert.equal(usage?.fallback, "$3.00");
  assert.deepEqual(usage?.windows, []);
  assert.equal(parseOllamaBalance({ included: { session: { remaining_percent: -5 } } }).error?.type, "parse_error");
  assert.equal(parseOllamaBalance({}).error?.type, "parse_error");
});

test("local Ollama reports actual loaded models, memory and VRAM", () => {
  const { usage } = parseLocalModels({
    models: [
      { name: "a", size: 2 ** 30, size_vram: 0 },
      { name: "b", size: 2 ** 31, size_vram: 2 ** 31 },
    ],
  });
  assert.equal(usage?.fallback, "2 loaded");
  assert.deepEqual(
    usage?.extras?.map((r) => r.value),
    ["2", "3.00 GiB", "2.00 GiB", "1.00 GiB", "2.00 GiB"],
  );
  assert.equal(parseLocalModels({ models: [] }).usage?.fallback, "Idle");
  assert.equal(parseLocalModels({ models: [{}] }).error?.type, "parse_error");
});

test("without an API key only the local read-only endpoint is queried", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ models: [] }));
  assert.equal((await fetchOllamaUsage("")).usage?.plan, "Local");
  assert.equal(mock.mock.calls.length, 1);
  assert.equal(mock.mock.calls[0].arguments[0], "http://127.0.0.1:11434/api/ps");
  assert.equal(mock.mock.calls[0].arguments[1]?.headers, undefined);
});
