import type * as Reports from "./usage-report";

const mockCache = new Map<string, string>();
jest.mock(
  "@raycast/api",
  () => ({
    Cache: class {
      get(key: string) {
        return mockCache.get(key);
      }
      set(key: string, value: string) {
        mockCache.set(key, value);
      }
    },
  }),
  { virtual: true },
);

jest.mock("./local-report", () => ({ getLocalUsage: jest.fn() }));
jest.mock("../preferences", () => ({
  preferences: {},
  getUsageCommandConfiguration: () => ({ summarySections: ["daily", "weekly", "monthly"] }),
}));

const totals = {
  inputTokens: 1,
  outputTokens: 2,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 3,
  totalCost: 0.01,
};
const summary = { daily: [], weekly: [], monthly: [], totals };
const usage = { ...summary, sessions: [], blocks: [] };

let getSummaryReport: typeof Reports.getSummaryReport;
let getSessionReport: typeof Reports.getSessionReport;
let scan: jest.Mock;
let pending: { resolve: (value: unknown) => void; reject: (error: Error) => void }[];

beforeEach(async () => {
  jest.resetModules();
  mockCache.clear();
  pending = [];
  scan = (await import("./local-report")).getLocalUsage as jest.Mock;
  scan.mockImplementation(() => new Promise((resolve, reject) => pending.push({ resolve, reject })));
  ({ getSummaryReport, getSessionReport } = await import("./usage-report"));
});

function complete(index: number, output: unknown = usage) {
  pending[index].resolve(output);
}

it("publishes summaries while sessions are still pending and deduplicates both requests", async () => {
  const first = getSummaryReport();
  const second = getSummaryReport();
  const history = getSessionReport();
  let historyFinished = false;
  void history.then(() => {
    historyFinished = true;
  });
  expect(first).toBe(second);
  expect(history).toBe(getSessionReport());
  expect(scan).toHaveBeenCalledTimes(2);
  complete(0);
  await expect(first).resolves.toEqual(summary);
  expect(historyFinished).toBe(false);
  complete(1);
  await expect(history).resolves.toEqual({ sessionCount: 0, recentSessions: [], topModels: [] });
});

it("publishes sessions without waiting for summaries", async () => {
  const summaryPending = getSummaryReport();
  const history = getSessionReport();
  let summaryFinished = false;
  void summaryPending.then(() => {
    summaryFinished = true;
  });
  complete(1);
  await expect(history).resolves.toEqual({ sessionCount: 0, recentSessions: [], topModels: [] });
  expect(summaryFinished).toBe(false);
  complete(0);
  await summaryPending;
});

it("keeps the cached session result small without losing historical model totals", async () => {
  const count = 23_809;
  const rows = Array.from({ length: count }, (_, index) => ({
    ...totals,
    sessionId: `${"historical-session/".repeat(20)}${index}`,
    lastActivity: new Date(index * 60_000).toISOString(),
    modelsUsed: [index === 0 ? "older-agent-model" : "current-agent-model"],
    modelBreakdowns: [],
  }));
  // Reproduce a report too large for Raycast's default cache.
  expect(Buffer.byteLength(JSON.stringify(rows))).toBeGreaterThan(10 * 1024 * 1024);
  const pending = getSessionReport();
  complete(0, { ...usage, sessions: rows });
  const cached = await pending;
  expect(Buffer.byteLength(JSON.stringify(cached))).toBeLessThan(32 * 1024);
  expect(cached.sessionCount).toBe(rows.length);
  expect(cached.recentSessions).toHaveLength(5);
  expect(cached.recentSessions[0].sessionId).toBe(rows.at(-1)?.sessionId);
  expect(cached.topModels).toEqual([
    expect.objectContaining({ model: "current-agent-model", sessionCount: count - 1, totalTokens: (count - 1) * 3 }),
    expect.objectContaining({ model: "older-agent-model", sessionCount: 1, totalCost: totals.totalCost }),
  ]);
});

it("runs nothing when no summary section is requested", async () => {
  await expect(getSummaryReport(false, [])).resolves.toBeUndefined();
  expect(scan).not.toHaveBeenCalled();
});

it("fetches only missing sections and retains the other cached sections", async () => {
  const first = getSummaryReport(false, ["daily"]);
  complete(0);
  await first;
  const second = getSummaryReport(false, ["daily", "weekly"]);
  complete(1);
  await expect(second).resolves.toEqual({ daily: [], weekly: [], totals });
  await getSummaryReport(false, ["daily"]);
  expect(scan).toHaveBeenCalledTimes(2);
});

it("reuses fresh persistent reports across command launches", async () => {
  const first = getSummaryReport();
  const history = getSessionReport();
  complete(0);
  complete(1);
  await Promise.all([first, history]);
  jest.resetModules();
  const reopened = await import("./usage-report");
  const newScan = (await import("./local-report")).getLocalUsage;
  await expect(reopened.getSummaryReport()).resolves.toEqual(summary);
  await expect(reopened.getSessionReport()).resolves.toEqual({ sessionCount: 0, recentSessions: [], topModels: [] });
  expect(newScan).not.toHaveBeenCalled();
});

it("refreshes only stale sections and keeps each section's timestamp independent", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
  try {
    const daily = getSummaryReport(false, ["daily"]);
    complete(0);
    await daily;
    clock.mockReturnValue(1_700_000_040_000);
    const weekly = getSummaryReport(false, ["weekly"]);
    complete(1);
    await weekly;
    clock.mockReturnValue(1_700_000_061_000);
    const refresh = getSummaryReport(false, ["daily", "weekly"]);
    complete(2);
    await refresh;
    expect(scan).toHaveBeenCalledTimes(3);
  } finally {
    clock.mockRestore();
  }
});

it("forces a refresh on request and preserves cached data after a failure", async () => {
  const first = getSessionReport();
  complete(0);
  await first;
  const refresh = getSessionReport(true);
  pending[1].reject(new Error("unreadable"));
  await expect(refresh).rejects.toThrow();
  await expect(getSessionReport()).resolves.toEqual({ sessionCount: 0, recentSessions: [], topModels: [] });
  expect(scan).toHaveBeenCalledTimes(2);
});
