import { describe, expect, test } from "bun:test";

import { mapLimit } from "./concurrency";

describe("mapLimit", () => {
  test("never runs more than the limit at once and keeps the order", async () => {
    let running = 0;
    let peak = 0;
    const results = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (value) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 8 - value));
      running -= 1;
      return value * 10;
    });
    expect(peak).toBe(3);
    expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
  });

  test("starts nothing after a failure", async () => {
    const started: number[] = [];
    const run = mapLimit([1, 2, 3, 4], 1, async (value) => {
      started.push(value);
      if (value === 2) throw new Error("rate limited");
      return value;
    });
    await expect(run).rejects.toThrow("rate limited");
    expect(started).toEqual([1, 2]);
  });
});
