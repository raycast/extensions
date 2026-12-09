import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_STATS, type RequestSummary } from "../src/lib/conversation.ts";
import { usageRows } from "../src/lib/usage-presentation.ts";

const pending: RequestSummary = { model: "fixture-model", status: "streaming" };
function values(rows: ReturnType<typeof usageRows>) {
  return Object.fromEntries(
    [...rows.requestRows, ...rows.sessionRows].map(({ title, text }) => [
      title,
      text,
    ]),
  );
}

test("streaming does not present unreported usage or cost as zero", () => {
  const rows = values(usageRows(pending, EMPTY_STATS));
  assert.equal(rows["Latest request"], "fixture-model");
  assert.equal(rows["Tokens"], "Pending…");
  assert.equal(rows["Estimated cost"], "Pending…");
  assert.equal(rows["Session tokens"], "—");
});

test("real reported zero usage and a free configured request remain distinguishable from missing usage", () => {
  const request: RequestSummary = {
    ...pending,
    status: "complete",
    usage: { input: 0, output: 0, total: 0 },
    estimatedCost: { min: 0, max: 0, source: "configured" },
  };
  const rows = values(
    usageRows(request, { ...EMPTY_STATS, requests: 1, reported: 1, priced: 1 }),
  );
  assert.equal(rows["Tokens"], "0 total · 0 in / 0 out");
  assert.equal(rows["Estimated cost"], "$0.000000");
  assert.equal(rows["Session tokens"], "0");
  assert.equal(rows["Session cost (est.)"], "$0.000000");
});

test("failed attempt is independent of previous reported usage and partially covered session totals", () => {
  const rows = values(
    usageRows(
      { ...pending, status: "error" },
      {
        ...EMPTY_STATS,
        requests: 2,
        reported: 1,
        priced: 1,
        input: 12,
        output: 17,
        total: 29,
        estimatedCost: { min: 0.00001, max: 0.00002 },
      },
    ),
  );
  assert.equal(rows["Latest request"], "fixture-model · Failed");
  assert.equal(rows["Tokens"], "Unavailable");
  assert.equal(rows["Estimated cost"], "Unavailable");
  assert.equal(rows["Session tokens"], "29 · 1/2");
  assert.equal(rows["Session cost (est.)"], "$0.000010–$0.000020 · 1/2");
});
