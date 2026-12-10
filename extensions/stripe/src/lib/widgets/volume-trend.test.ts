import { describe, expect, it } from "vitest";
import { charge, listEndpoint, NOW } from "@src/lib/widgets/fixtures";
import {
  formatChange,
  isEarlierTrend,
  isVolumeTrendSummaryFor,
  loadVolumeTrend,
  localDayStarts,
  parseTrendDays,
  summarizeVolumeTrend,
  trendDayCount,
  VOLUME_TREND_MAX_PAGES,
  volumeTrendCharts,
  volumeTrendEmpty,
  type VolumeTrendSummary,
} from "@src/lib/widgets/volume-trend";
import type { VolumeCharge } from "@src/lib/widgets/volume";

const TZ = "Europe/Zurich";
const DAY = 24 * 3600;
const plain = (s: string) => s.replace(/\s/g, " ");

/** Local wall-clock instant in Zurich, unix seconds (CET is UTC+1, CEST UTC+2). */
const zurich = (y: number, m: number, d: number, h: number, offset = 1) => Date.UTC(y, m - 1, d, h - offset) / 1000;

const client = (charges: VolumeCharge[], defaultCurrency: string | null = "usd") => {
  // Stripe lists newest first.
  const endpoint = listEndpoint([...charges].sort((a, b) => b.created - a.created));
  return {
    endpoint,
    client: {
      charges: { list: endpoint.list },
      accounts: { retrieveCurrent: async () => ({ default_currency: defaultCurrency ?? undefined }) },
    },
  };
};

describe("parseTrendDays", () => {
  it("accepts 7, 14 and 30, else 14", () => {
    expect(parseTrendDays("7")).toBe(7);
    expect(parseTrendDays("30")).toBe(30);
    expect(parseTrendDays(undefined)).toBe(14);
    expect(parseTrendDays("90")).toBe(14);
  });
});

describe("localDayStarts", () => {
  it("returns local midnights, oldest first, ending today", () => {
    const starts = localDayStarts(NOW, 3, TZ);
    expect(starts).toEqual([zurich(2026, 12, 8, 0), zurich(2026, 12, 9, 0), zurich(2026, 12, 10, 0)]);
  });

  it("is DST-safe: the day the clocks go back is 25 hours long", () => {
    // 25 Oct 2026: CEST -> CET in Zurich.
    const starts = localDayStarts(new Date(Date.UTC(2026, 9, 26, 12)), 3, TZ);
    expect(starts).toEqual([zurich(2026, 10, 24, 0, 2), zurich(2026, 10, 25, 0, 2), zurich(2026, 10, 26, 0, 1)]);
    expect(starts[2] - starts[1]).toBe(25 * 3600);
    expect(starts[1] - starts[0]).toBe(24 * 3600);
  });
});

describe("summarizeVolumeTrend", () => {
  const dayStarts = localDayStarts(NOW, 15, TZ);

  it("buckets gross volume by local day across midnight", () => {
    const today = dayStarts[14];
    const summary = summarizeVolumeTrend(
      [
        charge({ amount: 1000, created: today }), // 00:00 today
        charge({ amount: 2000, created: today - 1 }), // 23:59:59 yesterday
        charge({ amount: 300, created: today + 3600 }),
        charge({ amount: 5000, status: "failed", created: today }),
        charge({ amount: 9000, amount_captured: 0, captured: false, created: today }),
      ],
      dayStarts,
      { days: 7 },
    );
    expect(summary.currencies).toHaveLength(1);
    expect(summary.currencies[0].daily.at(-1)).toBe(1300);
    expect(summary.currencies[0].daily.at(-2)).toBe(2000);
    expect(summary.currencies[0].daily.slice(0, 13).every((v) => v === 0)).toBe(true);
  });

  it("buckets by local day over a DST change", () => {
    const starts = localDayStarts(new Date(Date.UTC(2026, 9, 26, 12)), 2, TZ);
    // 23:30 local on 25 Oct (after the clocks went back) is still 25 Oct, though 24.5 h after its midnight.
    const summary = summarizeVolumeTrend(
      [charge({ amount: 700, created: zurich(2026, 10, 25, 23) + 1800 }), charge({ amount: 1, created: starts[1] })],
      starts,
      { days: 7 },
    );
    expect(summary.currencies[0].daily).toEqual([700, 1]);
  });

  it("keeps currencies apart, default currency first then by code", () => {
    const summary = summarizeVolumeTrend(
      [
        charge({ amount: 100, currency: "usd", created: dayStarts[14] }),
        charge({ amount: 200, currency: "eur", created: dayStarts[14] }),
        charge({ amount: 300, currency: "chf", created: dayStarts[13] }),
      ],
      dayStarts,
      { days: 7, defaultCurrency: "usd" },
    );
    expect(summary.currencies.map((c) => c.currency)).toEqual(["usd", "chf", "eur"]);
    expect(summary.currencies[0].daily.at(-1)).toBe(100);
    expect(summary.currencies[1].daily.at(-2)).toBe(300);
    expect(summary.currencies[1].daily.at(-1)).toBe(0);
    expect(summary.currencies[2].daily.at(-1)).toBe(200);
  });

  it("leaves days the capped read didn't fully cover as gaps, not zeros", () => {
    // The oldest charge read is from day 5: days 0-5 may be incomplete.
    const summary = summarizeVolumeTrend(
      [charge({ amount: 100, created: dayStarts[5] + 60 }), charge({ amount: 100, created: dayStarts[9] })],
      dayStarts,
      { days: 7, truncated: true },
    );
    expect(summary.currencies[0].daily).toEqual([null, null, null, null, null, null, 0, 0, 0, 100, 0, 0, 0, 0, 0]);
  });

  it("treats a day starting exactly at the oldest charge read as incomplete (ties may be on the next page)", () => {
    const summary = summarizeVolumeTrend(
      [charge({ amount: 100, created: dayStarts[5] }), charge({ amount: 100, created: dayStarts[9] })],
      dayStarts,
      { days: 7, truncated: true },
    );
    expect(summary.currencies[0].daily[5]).toBeNull();
    expect(summary.currencies[0].daily[6]).toBe(0);
  });

  it("leaves out a currency whose volume lies only in days the capped read didn't fully cover", () => {
    // The oldest charge read (EUR, day 5) marks days 0-5 as gaps: EUR has no volume on a fully read day.
    const summary = summarizeVolumeTrend(
      [
        charge({ amount: 100, currency: "eur", created: dayStarts[5] + 60 }),
        charge({ amount: 100, currency: "usd", created: dayStarts[9] }),
      ],
      dayStarts,
      { days: 7, truncated: true },
    );
    expect(summary.currencies.map((c) => c.currency)).toEqual(["usd"]);
  });

  it("is empty for an account without sales", () => {
    const summary = summarizeVolumeTrend([charge({ status: "failed", created: dayStarts[14] })], dayStarts, {
      days: 7,
    });
    expect(summary.currencies).toEqual([]);
    expect(volumeTrendCharts(summary, { timeZone: TZ })).toEqual([]);
    expect(volumeTrendEmpty(summary, "Live · Acme GmbH")).toEqual({
      title: "No Payments",
      subtitle: "Live · Acme GmbH · Last 7 days",
    });
  });
});

describe("loadVolumeTrend", () => {
  it("reads 2N + 1 local days of charges (today and 2N complete days) from the first day's midnight", async () => {
    const dayStarts = localDayStarts(NOW, 15, TZ);
    expect(trendDayCount(7)).toBe(15);
    const { client: c, endpoint } = client([
      charge({ amount: 500, created: dayStarts[0] - 1 }),
      charge({ amount: 700, created: dayStarts[0] }),
      charge({ amount: 900, created: dayStarts[14] }),
    ]);
    const summary = await loadVolumeTrend(c, NOW, 7, TZ);
    expect(endpoint.calls[0]).toMatchObject({ created: { gte: dayStarts[0] } });
    expect(summary.dayStarts).toEqual(dayStarts);
    expect(summary.truncated).toBe(false);
    expect(summary.defaultCurrency).toBe("usd");
    expect(summary.currencies[0].daily[0]).toBe(700);
    expect(summary.currencies[0].daily[14]).toBe(900);
    expect(isVolumeTrendSummaryFor(7)(summary)).toBe(true);
    expect(isVolumeTrendSummaryFor(14)(summary)).toBe(false);
  });

  it("stops at the page cap and marks the oldest days as gaps", async () => {
    const dayStarts = localDayStarts(NOW, 15, TZ);
    // 100 per page: more than the cap's worth of charges, every 50 s over yesterday and today.
    const many = Array.from({ length: VOLUME_TREND_MAX_PAGES * 100 + 50 }, (_, i) =>
      charge({ amount: 1, created: dayStarts[13] + i * 50 }),
    );
    const { client: c, endpoint } = client([...many, charge({ amount: 100, created: dayStarts[0] })]);
    const summary = await loadVolumeTrend(c, NOW, 7, TZ);
    expect(endpoint.calls).toHaveLength(VOLUME_TREND_MAX_PAGES);
    expect(summary.truncated).toBe(true);
    expect(summary.currencies[0].daily.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(summary.currencies[0].daily[14]).toBeGreaterThan(0);
  });

  it("compares complete days only: a flat business shows no change in the morning", async () => {
    // CHF 100 every day at noon; at 08:00 today's sale hasn't happened yet.
    const now = new Date(zurich(2026, 12, 10, 8) * 1000);
    const dayStarts = localDayStarts(now, 15, TZ);
    const flat = dayStarts
      .slice(0, 14)
      .map((start) => charge({ amount: 10000, currency: "chf", created: start + 12 * 3600 }));
    const { client: c } = client(flat, "chf");
    const summary = await loadVolumeTrend(c, now, 7, TZ);
    const [chart] = volumeTrendCharts(summary, { timeZone: TZ, locale: "en-US" });
    expect(chart.points).toEqual([100, 100, 100, 100, 100, 100, 0]);
    expect(chart.change).toEqual(expect.objectContaining({ text: "0%" }));
    expect(chart.change?.tone).toBeUndefined();
    expect(chart.referenceLine).toBe(100);
    expect(chart.change?.tooltip).toContain("Last 7 complete days (Dec 3 – Dec 9)");
    expect(chart.change?.tooltip).toContain("against the 7 before (Nov 26 – Dec 2)");
  });
});

const summaryOf = (daily: (number | null)[], overrides: Partial<VolumeTrendSummary> = {}): VolumeTrendSummary => ({
  days: 7,
  dayStarts: localDayStarts(NOW, 15, TZ),
  currencies: [{ currency: "usd", daily }],
  truncated: false,
  ...overrides,
});

describe("formatChange", () => {
  it("signs the change and has none without a previous total", () => {
    expect(formatChange(1200, 1000)).toBe("+20%");
    expect(formatChange(800, 1000)).toBe("-20%");
    expect(formatChange(1000, 1000)).toBe("0%");
    expect(formatChange(0, 1000)).toBe("-100%");
    expect(formatChange(50000, 1000)).toBe("+4,900%");
    expect(formatChange(1000, 0)).toBeUndefined();
  });
});

describe("volumeTrendCharts", () => {
  const previous = [1000, 1000, 1000, 1000, 1000, 1000, 1000];

  it("charts the last N days with the total, and compares the last N complete days with the N before", () => {
    const [chart] = volumeTrendCharts(summaryOf([...previous, 1000, 2000, 1000, 2000, 1000, 2000, 1000, 1400]), {
      timeZone: TZ,
      locale: "en-US",
    });
    expect(chart.title).toBe("USD · 7d");
    // The chart ends today (14 so far); the change leaves today out: 100.00 against 70.00.
    expect(chart.points).toEqual([20, 10, 20, 10, 20, 10, 14]);
    expect(chart.referenceLine).toBe(10);
    expect(chart.min).toBe(0);
    expect(chart.total?.text).toBe("$104.00");
    expect(chart.total?.tooltip).toContain("Gross volume Dec 4 – Dec 10: $104.00");
    expect(chart.change).toMatchObject({ text: "+43%", tone: "up" });
    expect(chart.change?.tooltip).toContain("Last 7 complete days (Dec 3 – Dec 9): $100.00");
    expect(chart.change?.tooltip).toContain("against the 7 before (Nov 26 – Dec 2): $70.00");
  });

  it("marks a drop as down and ignores today's partial day", () => {
    const [chart] = volumeTrendCharts(summaryOf([...previous, 0, 0, 0, 0, 0, 0, 3500, 0]), { timeZone: TZ });
    expect(chart.change).toMatchObject({ text: "-50%", tone: "down" });
  });

  it("has no comparison and no reference line when the previous period was cut by the cap", () => {
    const [chart] = volumeTrendCharts(
      summaryOf([null, null, ...Array<number>(13).fill(1000)], {
        truncated: true,
      }),
      { timeZone: TZ },
    );
    expect(chart.change).toBeUndefined();
    expect(chart.referenceLine).toBeUndefined();
    expect(chart.total?.text).toBe("$70.00");
    expect(chart.total?.tooltip).toContain("No comparison");
  });

  it("marks a total with gaps as a lower bound and keeps the gaps", () => {
    const daily = [...Array<null>(10).fill(null), 1000, 1000, 1000, 1000, 1000];
    const [chart] = volumeTrendCharts(summaryOf(daily, { truncated: true }), { timeZone: TZ });
    expect(chart.points).toEqual([null, null, 10, 10, 10, 10, 10]);
    expect(chart.total?.text).toBe("$50.00+");
    expect(chart.total?.tooltip).toContain("(at least)");
    expect(chart.change).toBeUndefined();
  });

  it("says New, without a percentage or line, when the earlier period had no volume", () => {
    const [chart] = volumeTrendCharts(summaryOf([...Array<number>(13).fill(0), 500, 0]), {
      timeZone: TZ,
    });
    expect(chart.change).toMatchObject({ text: "New", tone: "up" });
    expect(chart.change?.tooltip).toContain("No gross volume in the 7 days before");
    expect(chart.referenceLine).toBeUndefined();
  });

  it("has no change when neither period had volume", () => {
    const [chart] = volumeTrendCharts(summaryOf(Array<number>(15).fill(0)), { timeZone: TZ });
    expect(chart?.change).toBeUndefined();
  });

  it("gives two currencies a chart each, each titled by its currency, and sums up the rest", () => {
    const zeros = Array<number>(14).fill(0);
    const charts = volumeTrendCharts(
      summaryOf([], {
        currencies: [
          { currency: "chf", daily: [...zeros, 4900] },
          { currency: "eur", daily: [...zeros, 1000] },
          { currency: "jpy", daily: [...zeros, 980] },
          { currency: "usd", daily: [...zeros, 150000] },
        ],
        defaultCurrency: "chf",
      }),
      { timeZone: TZ },
    );
    expect(charts.map((c) => c.title)).toEqual(["CHF · 7d", "EUR · 7d", "Currencies · 7d"]);
    expect(plain(charts[0].total!.text)).toBe("CHF 49.00");
    expect(charts[1].total?.text).toBe("€10.00");
    expect(charts[2].points).toEqual([]);
    expect(charts[2].total?.text).toBe("2 More");
    expect(charts[2].total?.tooltip).toContain("¥980");
    expect(charts[2].total?.tooltip).toContain("$1,500.00");
  });

  it("uses zero-decimal currencies' amounts as they are", () => {
    const [chart] = volumeTrendCharts(
      summaryOf([], { currencies: [{ currency: "jpy", daily: [...Array<number>(14).fill(0), 980] }] }),
      { timeZone: TZ },
    );
    expect(chart.points.at(-1)).toBe(980);
  });
});

describe("isEarlierTrend", () => {
  it("is true once the last day charted is before today", () => {
    const summary = summaryOf(Array<number>(15).fill(0));
    expect(isEarlierTrend(summary, NOW, TZ)).toBe(false);
    expect(isEarlierTrend(summary, NOW.getTime() + DAY * 1000, TZ)).toBe(true);
  });
});
