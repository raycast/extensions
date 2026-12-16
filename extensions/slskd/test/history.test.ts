import { describe, expect, it } from "vitest";
import type { DirectionSummaries, TransferSummary } from "../src/api/types";
import {
  DEFAULT_RANGE,
  METRICS,
  buildChartData,
  computeStats,
  getMetric,
  getRange,
  rangeBounds,
  totalBytes,
  totalCount,
} from "../src/lib/history";

function summary(values: Partial<TransferSummary>): TransferSummary {
  return {
    totalBytes: 0,
    count: 0,
    distinctUsers: 0,
    averageSpeed: 0,
    averageWait: 0,
    averageDuration: 0,
    ...values,
  };
}

function metricValues(id: string, bucket: DirectionSummaries) {
  return getMetric(id).series.map((series) => series.value(bucket));
}

describe("ranges", () => {
  it("falls back to the default range", () => {
    expect(getRange(undefined).id).toBe(DEFAULT_RANGE);
    expect(getRange("bogus").id).toBe(DEFAULT_RANGE);
  });

  it("finds a range by id", () => {
    expect(getRange("7d")).toMatchObject({ days: 7, buckets: 84 });
  });

  it("computes bounds relative to now", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    const { start, end } = rangeBounds(getRange("7d"), now);
    expect(end).toBe(now);
    expect(start.toISOString()).toBe("2026-06-08T12:00:00.000Z");
  });

  it("starts All Time at the epoch", () => {
    expect(rangeBounds(getRange("all")).start.getTime()).toBe(0);
  });
});

describe("totals", () => {
  it("sums bytes and counts over every state", () => {
    const states = { Succeeded: summary({ totalBytes: 100, count: 2 }), Errored: summary({ totalBytes: 5, count: 1 }) };
    expect(totalBytes(states)).toBe(105);
    expect(totalCount(states)).toBe(3);
  });

  it("treats missing states as zero", () => {
    expect(totalBytes(undefined)).toBe(0);
    expect(totalCount({})).toBe(0);
  });
});

describe("computeStats", () => {
  it("computes totals, share ratio and distinct peers", () => {
    const stats = computeStats({
      Download: { Succeeded: summary({ totalBytes: 1000, count: 4, distinctUsers: 3 }) },
      Upload: {
        Succeeded: summary({ totalBytes: 500, count: 2, distinctUsers: 2 }),
        Cancelled: summary({ totalBytes: 250, count: 1 }),
      },
    });
    expect(stats).toEqual({
      downloadedBytes: 1000,
      downloadedFiles: 4,
      uploadedBytes: 750,
      uploadedFiles: 3,
      shareRatio: 0.75,
      distinctPeers: 5,
    });
  });

  it("leaves the share ratio undefined when nothing was downloaded", () => {
    const stats = computeStats({ Upload: { Succeeded: summary({ totalBytes: 10, count: 1 }) } });
    expect(stats.shareRatio).toBeUndefined();
    expect(stats.downloadedFiles).toBe(0);
  });
});

describe("metrics", () => {
  const bucket: DirectionSummaries = {
    Upload: {
      Succeeded: summary({ totalBytes: 300, count: 3, averageSpeed: 50, averageWait: 12 }),
      Errored: summary({ count: 1 }),
    },
    Download: {
      Succeeded: summary({ totalBytes: 600, count: 1, averageSpeed: 80 }),
      TimedOut: summary({ count: 1 }),
      Cancelled: summary({ count: 2 }),
    },
  };

  it("falls back to the first metric", () => {
    expect(getMetric("bogus").id).toBe(METRICS[0].id);
  });

  it("has unique ids and at least one series each", () => {
    expect(new Set(METRICS.map((m) => m.id)).size).toBe(METRICS.length);
    for (const metric of METRICS) expect(metric.series.length).toBeGreaterThan(0);
  });

  it("computes size, count and speed", () => {
    expect(metricValues("size", bucket)).toEqual([300, 600]);
    expect(metricValues("count", bucket)).toEqual([4, 4]);
    expect(metricValues("speed", bucket)).toEqual([50, 80]);
  });

  it("counts errored, cancelled and timed-out transfers as errors", () => {
    expect(metricValues("errors", bucket)).toEqual([1, 3]);
    expect(metricValues("error-rate", bucket)).toEqual([25, 75]);
  });

  it("reports the upload queue wait", () => {
    expect(metricValues("queue-wait", bucket)).toEqual([12]);
  });

  it("computes the share ratio, or null without downloads", () => {
    expect(metricValues("share-ratio", bucket)).toEqual([0.5]);
    expect(metricValues("share-ratio", { Upload: bucket.Upload })).toEqual([null]);
  });

  it("returns zero for empty buckets", () => {
    expect(metricValues("error-rate", {})).toEqual([0, 0]);
    expect(metricValues("speed", {})).toEqual([0, 0]);
  });
});

describe("buildChartData", () => {
  it("sorts buckets by time and drops invalid keys", () => {
    const chart = buildChartData(
      {
        "2026-01-02T00:00:00Z": { Upload: { Succeeded: summary({ totalBytes: 2 }) } },
        "not a date": { Upload: { Succeeded: summary({ totalBytes: 99 }) } },
        "2026-01-01T00:00:00Z": { Upload: { Succeeded: summary({ totalBytes: 1 }) } },
      },
      getMetric("size"),
    );
    expect(chart.unit).toBe("bytes");
    expect(chart.times.map((t) => t.toISOString())).toEqual(["2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"]);
    expect(chart.series.map((s) => s.name)).toEqual(["Upload Size", "Download Size"]);
    expect(chart.series[0].values).toEqual([1, 2]);
    expect(chart.series[1].values).toEqual([0, 0]);
  });

  it("handles an empty histogram", () => {
    const chart = buildChartData({}, getMetric("count"));
    expect(chart.times).toEqual([]);
    expect(chart.series.every((s) => s.values.length === 0)).toBe(true);
  });
});
