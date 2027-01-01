import { useDailyUsage } from "./useDailyUsage";
import { useCCUsageDailyCli } from "./useCCUsageDailyCli";
import type { DailyUsageData } from "../types/usage-types";

jest.mock("./useCCUsageDailyCli", () => ({ useCCUsageDailyCli: jest.fn() }));

const day = (date: string): DailyUsageData =>
  ({
    date,
    inputTokens: 1,
    outputTokens: 2,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    totalTokens: 3,
    totalCost: 1,
    modelsUsed: [],
    modelBreakdowns: [],
  }) as unknown as DailyUsageData;

function setDays(dates: string[]) {
  jest.mocked(useCCUsageDailyCli).mockReturnValue({
    data: { daily: dates.map(day) },
    isLoading: false,
    error: undefined,
    revalidate: jest.fn(),
  } as unknown as ReturnType<typeof useCCUsageDailyCli>);
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 3) });
});

afterEach(() => jest.useRealTimers());

it("returns today's entry", () => {
  setDays(["2026-12-01", "2026-12-03"]);
  expect(useDailyUsage().data?.date).toBe("2026-12-03");
});

it("does not display an earlier day as today", () => {
  setDays(["2026-11-20", "2026-11-25"]);
  expect(useDailyUsage().data).toBeUndefined();
  expect(useDailyUsage().previousDayData?.date).toBe("2026-11-25");
});
