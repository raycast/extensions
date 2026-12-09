import { getLocalUsage } from "../utils/local-report";
import { useCCUsageDailyCli } from "./useCCUsageDailyCli";
import { useCCUsageMonthlyCli } from "./useCCUsageMonthlyCli";
import { useCCUsageWeeklyCli } from "./useCCUsageWeeklyCli";
import { useCCUsageSessionCli } from "./useCCUsageSessionCli";
import { useCCUsageTotalCli } from "./useCCUsageTotalCli";

jest.mock("../utils/local-report", () => ({ getLocalUsage: jest.fn(() => new Promise(() => {})) }));
jest.mock("../preferences", () => ({
  preferences: { usageLimitsRefreshInterval: "60" },
  getUsageCommandConfiguration: () => ({ summarySections: ["daily", "weekly", "monthly"] }),
}));
jest.mock(
  "@raycast/api",
  () => ({
    Cache: class {
      get() {
        return undefined;
      }
      set() {}
    },
  }),
  { virtual: true },
);
jest.mock(
  "react",
  () => ({
    useState: (initial: () => unknown) => [initial()],
    useEffect: jest.fn(),
    useCallback: (fn: unknown) => fn,
    useRef: (initial: unknown) => ({ current: initial }),
  }),
  { virtual: true },
);
jest.mock("@raycast/utils", () => ({
  useCachedState: () => [undefined],
  usePromise: (load: () => Promise<unknown>) => {
    void load();
    return { isLoading: true, revalidate: jest.fn() };
  },
}));

it("shares one request per report across all eight consumers mounted by the main command", () => {
  useCCUsageDailyCli(); // Today
  useCCUsageWeeklyCli(); // This Week
  useCCUsageMonthlyCli(); // This Month
  useCCUsageSessionCli(); // Sessions
  useCCUsageTotalCli(); // Costs
  useCCUsageDailyCli(); // Costs
  useCCUsageSessionCli(); // Costs
  useCCUsageSessionCli(); // Models

  expect(getLocalUsage).toHaveBeenCalledTimes(2);
});
