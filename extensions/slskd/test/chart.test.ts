import { describe, expect, it } from "vitest";
import { renderHistorySvg, svgDataUri, yTicks } from "../src/lib/chart";
import type { ChartData, HistoryStats, Unit } from "../src/lib/history";
import { buildChartData, getMetric } from "../src/lib/history";

const GB = 1024 ** 3;
const MB = 1024 ** 2;

const stats: HistoryStats = {
  downloadedBytes: 2 * GB,
  downloadedFiles: 1,
  uploadedBytes: GB,
  uploadedFiles: 3,
  shareRatio: 0.5,
  distinctPeers: 1234,
};

function hourly(count: number, start = "2026-01-01T00:00:00Z"): Date[] {
  return Array.from({ length: count }, (_, i) => new Date(new Date(start).getTime() + i * 3_600_000));
}

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("yTicks", () => {
  it("returns a single zero tick when there is no data", () => {
    expect(yTicks(0, "bytes")).toEqual([{ value: 0, label: "0 B" }]);
    expect(yTicks(Number.NaN, "speed")).toEqual([{ value: 0, label: "0 B/s" }]);
  });

  it.each<[Unit, number, string[]]>([
    ["count", 3, ["0", "1", "2", "3"]],
    ["bytes", 5 * GB, ["0 B", "2 GB", "4 GB", "6 GB"]],
    ["speed", 3 * MB, ["0 B/s", "1 MB/s", "2 MB/s", "3 MB/s"]],
    ["seconds", 7200, ["0s", "0.5h", "1h", "1.5h", "2h"]],
    ["seconds", 300, ["0s", "2m", "4m", "6m"]],
    ["percent", 25, ["0%", "10%", "20%", "30%"]],
    ["ratio", 1.5, ["0", "0.5", "1", "1.5"]],
  ])("labels %s up to %d", (unit, max, labels) => {
    expect(yTicks(max, unit).map((t) => t.label)).toEqual(labels);
  });

  it.each<[Unit, number]>([
    ["bytes", 123_456_789],
    ["count", 7],
    ["speed", 999],
    ["seconds", 45],
    ["percent", 99.9],
    ["ratio", 0.07],
  ])("starts at 0, rises and covers the max (%s, %d)", (unit, max) => {
    const ticks = yTicks(max, unit);
    expect(ticks[0].value).toBe(0);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(ticks[ticks.length - 1].value).toBeGreaterThanOrEqual(max);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i].value).toBeGreaterThan(ticks[i - 1].value);
  });

  it("never uses fractional steps below 1 for counts", () => {
    expect(yTicks(2, "count").map((t) => t.value)).toEqual([0, 1, 2]);
  });
});

describe("renderHistorySvg", () => {
  const histogram = Object.fromEntries(
    hourly(24).map((time, i) => [
      time.toISOString(),
      {
        Upload: {
          Succeeded: {
            totalBytes: i * MB,
            count: 1,
            distinctUsers: 1,
            averageSpeed: 0,
            averageWait: 0,
            averageDuration: 0,
          },
        },
      },
    ]),
  );
  const chart = buildChartData(histogram, getMetric("size"));

  it("renders a complete SVG document", () => {
    const svg = renderHistorySvg({ stats, chart, appearance: "light" });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("renders the stat tiles", () => {
    const svg = renderHistorySvg({ stats, chart, appearance: "light" });
    expect(svg).toContain("DOWNLOADED · 1 FILE<");
    expect(svg).toContain("UPLOADED · 3 FILES<");
    expect(svg).toContain(">0.50<");
    expect(svg).toContain(">1,234<");
    // A ratio of 0.5 is in slskd's warning band.
    expect(svg).toContain('fill="#fbbd08"');
  });

  it("labels each series in a legend", () => {
    const svg = renderHistorySvg({ stats, chart, appearance: "light" });
    expect(svg).toContain(">Upload Size</text>");
    expect(svg).toContain(">Download Size</text>");
  });

  it("uses hour labels for a 24 hour span and dates for longer spans", () => {
    expect(renderHistorySvg({ stats, chart, appearance: "light" })).toContain(">12:00 AM</text>");
    const monthly = renderHistorySvg({ stats, chart, appearance: "light", spanMs: 30 * 86_400_000 });
    expect(monthly).toContain(">Jan 1</text>");
  });

  it("uses theme colors for the appearance", () => {
    expect(renderHistorySvg({ stats, chart, appearance: "light" })).toContain('fill="#1f2328"');
    expect(renderHistorySvg({ stats, chart, appearance: "dark" })).toContain('fill="#f2f2f2"');
  });

  it("says so when there are no transfers", () => {
    const empty = buildChartData({}, getMetric("size"));
    const svg = renderHistorySvg({
      stats: { ...stats, downloadedBytes: 0, uploadedBytes: 0, shareRatio: undefined },
      chart: empty,
      appearance: "dark",
    });
    expect(svg).toContain("No transfers in this period");
    expect(svg).toContain(">—<");
  });

  it("omits the legend when there are no series", () => {
    const svg = renderHistorySvg({ stats, chart: { times: [], series: [], unit: "count" }, appearance: "light" });
    expect(svg).toContain('height="464"');
  });

  it("escapes series names", () => {
    const custom: ChartData = {
      times: hourly(2),
      unit: "count",
      series: [{ name: 'A & <B> "C"', color: "#000000", values: [1, 2] }],
    };
    const svg = renderHistorySvg({ stats, chart: custom, appearance: "light" });
    expect(svg).toContain("A &amp; &lt;B&gt; &quot;C&quot;");
    expect(svg).not.toContain("<B>");
  });

  it("breaks lines at null values and draws isolated points as dots", () => {
    const custom: ChartData = {
      times: hourly(6),
      unit: "ratio",
      series: [{ name: "Gaps", color: "#123456", values: [1, 2, null, 3, 4, null] }],
    };
    const lines = renderHistorySvg({ stats, chart: custom, appearance: "light" });
    expect(count(lines, 'stroke="#123456" stroke-width="2"')).toBe(2);

    const dots: ChartData = { ...custom, series: [{ ...custom.series[0], values: [1, null, 2, null, null, null] }] };
    const svg = renderHistorySvg({ stats, chart: dots, appearance: "light" });
    expect(count(svg, "<circle")).toBe(2);
    expect(count(svg, 'stroke="#123456" stroke-width="2"')).toBe(0);
  });

  it("does not produce NaN coordinates for a single bucket", () => {
    const single = buildChartData({ "2026-01-01T00:00:00Z": {} }, getMetric("count"));
    expect(renderHistorySvg({ stats, chart: single, appearance: "light" })).not.toContain("NaN");
  });

  it("does not produce NaN coordinates for real data", () => {
    expect(renderHistorySvg({ stats, chart, appearance: "light" })).not.toContain("NaN");
  });
});

describe("svgDataUri", () => {
  it("encodes the SVG as base64", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg">↑ ↓</svg>';
    const uri = svgDataUri(svg);
    expect(uri.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect(Buffer.from(uri.split(",")[1], "base64").toString("utf8")).toBe(svg);
  });
});
