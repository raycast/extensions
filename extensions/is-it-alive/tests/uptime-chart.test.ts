import { describe, expect, it } from "vitest";

import type { DayStatus } from "@/types";
import {
  averageComponentUptime,
  buildPageHistoryFromComponents,
  resolveUptimePercent,
} from "@/lib/uptime-chart";

describe("uptime chart", () => {
  it("reports no uptime when any day has no data", () => {
    const historyDays: DayStatus[] = [
      { date: "2026-10-01", level: "operational" },
      { date: "2026-10-02", level: "unknown" },
    ];

    expect(resolveUptimePercent(historyDays)).toBeNull();
    expect(averageComponentUptime([{ historyDays }])).toBeUndefined();
  });

  it("shows a page day as unknown only when no component has data for it", () => {
    const pageDays = buildPageHistoryFromComponents([
      {
        historyDays: [
          { date: "2026-10-01", level: "unknown" },
          { date: "2026-10-02", level: "unknown" },
        ],
      },
      {
        historyDays: [
          { date: "2026-10-01", level: "unknown" },
          { date: "2026-10-02", level: "operational" },
        ],
      },
    ]);

    expect(pageDays).toEqual([
      { date: "2026-10-01", level: "unknown" },
      { date: "2026-10-02", level: "operational" },
    ]);
  });
});
