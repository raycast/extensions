import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { summarize, updateIndex } from "./local-usage";

const line = (id: string, at: string, usage: object, extra: object = {}) =>
  JSON.stringify({
    type: "assistant",
    timestamp: at,
    requestId: `req-${id}`,
    cwd: "/work/brim",
    message: { id, model: "claude-test-20250101", usage },
    ...extra,
  }) + "\n";

const prices = { "claude-test": { input: 1, output: 10, cacheRead: 0.1, cacheWrite: 2, cacheWrite1h: 4 } };

it("totals each message once, prices cache tiers, and reads only appended lines", async () => {
  const root = mkdtempSync(join(tmpdir(), "logs-"));
  mkdirSync(join(root, "proj"));
  const log = join(root, "proj", "session-a.jsonl");
  writeFileSync(
    log,
    line("m1", "2026-12-09T10:10:00Z", {
      input_tokens: 1,
      output_tokens: 2,
      cache_read_input_tokens: 10,
      cache_creation_input_tokens: 5,
      cache_creation: { ephemeral_1h_input_tokens: 3 },
    }) +
      line("m1", "2026-12-09T10:10:00Z", { input_tokens: 1, output_tokens: 2 }) +
      JSON.stringify({ type: "user", message: { content: "usage" } }) +
      "\n" +
      line("s", "2026-12-09T10:11:00Z", { input_tokens: 9 }, { message: { model: "<synthetic>", usage: {} } }),
  );
  // A copy of the same message in a resumed session counts once.
  writeFileSync(join(root, "proj", "session-b.jsonl"), line("m1", "2026-12-09T10:10:00Z", { input_tokens: 1 }));

  const index = { version: 1 as const, files: {} };
  expect(await updateIndex(index, [root])).toBe(true);
  expect(await updateIndex(index, [root])).toBe(false);

  const now = Date.parse("2026-12-09T11:00:00Z");
  let usage = summarize(index, prices, now);
  // 1 input + 2×10 output + 10×0.1 read + 2×2 five-minute write + 3×4 one-hour write
  expect(usage.totals).toMatchObject({ inputTokens: 1, outputTokens: 2, cacheReadTokens: 10, cacheCreationTokens: 5 });
  expect(usage.totals.totalCost).toBeCloseTo(38);
  expect(usage.sessions).toEqual([expect.objectContaining({ sessionId: "brim", totalTokens: 18 })]);
  expect(usage.blocks).toEqual([
    expect.objectContaining({ startTime: "2026-12-09T10:00:00.000Z", isActive: true, costUSD: usage.totals.totalCost }),
  ]);

  // A partial line waits until it is complete.
  const next = line("m2", "2026-12-09T16:30:00Z", { output_tokens: 1 });
  appendFileSync(log, next.slice(0, 20));
  await updateIndex(index, [root]);
  expect(summarize(index, prices, now).totals.outputTokens).toBe(2);
  appendFileSync(log, next.slice(20));
  await updateIndex(index, [root]);
  usage = summarize(index, prices, Date.parse("2026-12-09T17:00:00Z"));
  expect(usage.totals.outputTokens).toBe(3);
  expect(usage.blocks.map((block) => [block.startTime, block.isActive])).toEqual([
    ["2026-12-09T10:00:00.000Z", false],
    ["2026-12-09T16:00:00.000Z", true],
  ]);
});
