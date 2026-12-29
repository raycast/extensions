import { describe, expect, it } from "vitest";
import {
  addedUnderLoad,
  gradeAdded,
  jitter,
  mbps,
  measure,
  median,
  percentile,
  phase,
  sliceRates,
  speedText,
  steadyRate,
  type Line,
  type Plan,
} from "../src/lib/speed";
import { speedRows } from "../src/lib/speed-rows";

// The website's and command line's cases, plus this engine's own two differences.

it("works out the statistics", () => {
  expect(median([])).toBeNull();
  expect(median([3, 1, 2])).toBe(2);
  expect(median([4, 1, 3, 2])).toBe(2.5);
  expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
  expect(percentile([5], 90)).toBe(5);
  expect(jitter([10])).toBeNull();
  expect(jitter([10, 14, 12])).toBe(3);
  expect(mbps(1_000_000, 80)).toBe(100);
  expect(mbps(1, 0)).toBe(0);
});

it("grades latency under load on the worse direction", () => {
  expect(addedUnderLoad(20, 35, 140)).toBe(120);
  expect(addedUnderLoad(20, 15, null)).toBe(0);
  expect(addedUnderLoad(20, null, null)).toBeNull();
  expect([29, 30, 100, 101].map(gradeAdded)).toEqual(["good", "fair", "fair", "poor"]);
});

describe("the steady speed", () => {
  const one = { start: 0, end: 2000, bytes: 2_000_000 };

  it("adds up the streams", () => {
    expect(sliceRates([one, one], 0, 2000)).toEqual([16, 16, 16, 16, 16]);
    expect(steadyRate([one, one], 0, 2000, 2000, 90)).toBe(16);
  });

  it("uses the total when there's too little to slice", () => {
    expect(steadyRate([one], 0, 900, 2000, 90)).toBe(8);
    expect(steadyRate([], 0, 900, 900, 90)).toBeNull();
  });

  it("isn't raised by data handed over in bunches", () => {
    // The same 16 Mbit/s line, all of each half second's data read in its last 100 ms.
    const bunched = Array.from({ length: 16 }, (_, i) => ({
      start: i * 500 + 400,
      end: i * 500 + 500,
      bytes: 1_000_000,
    }));
    expect(steadyRate(bunched, 0, 8000, 8000, 90)).toBeCloseTo(16);
  });

  it("isn't lowered by one slow transfer finishing alone", () => {
    const busy = Array.from({ length: 3 }, () => ({ start: 0, end: 8000, bytes: 10_000_000 }));
    const straggler = { start: 0, end: 30000, bytes: 10_000_000 };
    expect(steadyRate([...busy, straggler], 0, 8000, 30000, 50)).toBeGreaterThan(30);
  });
});

/** A line of a fixed speed that every stream shares, in real time. */
function fake(rate: number, refuseUploads = false) {
  let free = 0;
  let total = 0;
  const line: Line = {
    ping: async () => (free > performance.now() ? 50 : 10),
    async transfer(way, bytes, _idle, clock, moved) {
      if (refuseUploads && way === "upload") throw new Error("No uploads.");
      const begun = clock();
      const spans = [];
      for (let left = bytes; left > 0; left -= 25_000) {
        const n = Math.min(left, 25_000);
        const start = clock();
        free = Math.max(free, performance.now()) + (n * 8) / rate / 1000;
        await new Promise((r) => setTimeout(r, free - performance.now()));
        spans.push({ start, end: clock(), bytes: n });
        moved(n);
      }
      total += bytes;
      const ms = clock() - begun;
      return { bytes, ms, mbps: mbps(bytes, ms), spans };
    },
  };
  return { line, total: () => total };
}

const quick = (cap: number): Plan => ({
  sizes: [10_000, 50_000, 250_000],
  rampMs: 300,
  streams: 4,
  cap,
  percentile: 50,
  phaseMs: 2500,
  pingGapMs: 50,
});

describe("a test", () => {
  it("measures the line, and latency while it's busy", async () => {
    const { line, total } = fake(40);
    const m = await phase(line, "download", quick(1e9), 10);
    // Wide, for a busy machine running the tests: it can only read low.
    expect(m.mbps).toBeGreaterThan(20);
    expect(m.mbps).toBeLessThan(50);
    expect(median(m.pings)).toBe(50);
    expect(m.bytes).toBe(total());
  });

  it("stays within the data cap", async () => {
    const { line, total } = fake(800);
    const m = await phase(line, "download", quick(2_000_000), 10);
    expect(m.bytes).toBeLessThanOrEqual(2_000_000);
    expect(m.bytes).toBe(total());
  });

  it("keeps the download when uploads are refused", async () => {
    const plan = { ...quick(500_000), phaseMs: 500 };
    const r = await measure(fake(40, true).line, undefined, { download: plan, upload: plan });
    expect(r.download_mbps).toBeGreaterThan(0);
    expect(r).toMatchObject({ upload_mbps: null, upload_error: "No uploads." });
    expect(speedRows(r, null).find((x) => x.id === "upload")).toMatchObject({
      value: "Not measured",
      note: "No uploads.",
    });
  });
});

it("writes speeds plainly", () => {
  expect([8.42, 412.3, 1240].map(speedText)).toEqual(["8.4 Mbit/s", "412 Mbit/s", "1.24 Gbit/s"]);
});
