import { describe, expect, it } from "vitest";
import {
  estimatePayoutAmounts,
  formatCalendarDate,
  nextScheduledPayoutDate,
  payoutCutoff,
  resolveTimeZone,
  type PayoutScheduleSource,
} from "@src/lib/widgets/payout-estimate";
import { balanceTransaction } from "@src/lib/widgets/fixtures";

const at = (iso: string) => Date.parse(iso);
const ZURICH = "Europe/Zurich";
const monthly = (monthly_anchor: number): PayoutScheduleSource => ({ interval: "monthly", monthly_anchor });
const weekly = (weekly_anchor: string): PayoutScheduleSource => ({ interval: "weekly", weekly_anchor });
const daily: PayoutScheduleSource = { interval: "daily" };

describe("nextScheduledPayoutDate", () => {
  // Thu 10 Dec 2026, 10:30 in Zurich: before the noon cut-off.
  const morning = at("2026-12-10T09:30:00Z");
  // Thu 10 Dec 2026, 14:00 in Zurich: after it.
  const afternoon = at("2026-12-10T13:00:00Z");

  it("monthly: the next anchor day", () => {
    expect(nextScheduledPayoutDate(morning, monthly(4), ZURICH)).toBe("2027-01-04");
    expect(nextScheduledPayoutDate(morning, monthly(15), ZURICH)).toBe("2026-12-15");
  });

  it("monthly: anchor days past the month's end fall on its last day", () => {
    expect(nextScheduledPayoutDate(at("2027-04-10T08:00:00Z"), monthly(31), ZURICH)).toBe("2027-04-30");
    expect(nextScheduledPayoutDate(at("2028-02-10T08:00:00Z"), monthly(30), ZURICH)).toBe("2028-02-29");
    expect(nextScheduledPayoutDate(at("2026-12-10T08:00:00Z"), monthly(31), ZURICH)).toBe("2026-12-31");
  });

  it("monthly: a weekend day moves to the Monday after, also when that Monday is today", () => {
    // Sat 5 Dec 2026 → Mon 7 Dec.
    expect(nextScheduledPayoutDate(at("2026-12-01T08:00:00Z"), monthly(5), ZURICH)).toBe("2026-12-07");
    expect(nextScheduledPayoutDate(at("2026-12-07T08:00:00Z"), monthly(5), ZURICH)).toBe("2026-12-07");
    // Sun 28 Feb 2027 (anchor 31 clamped) → Mon 1 Mar.
    expect(nextScheduledPayoutDate(at("2027-02-10T08:00:00Z"), monthly(31), ZURICH)).toBe("2027-03-01");
  });

  it("monthly_payout_days take precedence over the anchor", () => {
    const schedule = { interval: "monthly", monthly_anchor: 4, monthly_payout_days: [1, 15] };
    expect(nextScheduledPayoutDate(morning, schedule, ZURICH)).toBe("2026-12-15");
  });

  it("weekly: on the anchor day, today before the cut-off and next week after it", () => {
    expect(nextScheduledPayoutDate(morning, weekly("thursday"), ZURICH)).toBe("2026-12-10");
    expect(nextScheduledPayoutDate(afternoon, weekly("thursday"), ZURICH)).toBe("2026-12-17");
    expect(nextScheduledPayoutDate(morning, weekly("monday"), ZURICH)).toBe("2026-12-14");
  });

  it("weekly_payout_days take precedence over the anchor", () => {
    const schedule = { interval: "weekly", weekly_anchor: "friday", weekly_payout_days: ["monday", "wednesday"] };
    expect(nextScheduledPayoutDate(morning, schedule, ZURICH)).toBe("2026-12-14");
  });

  it("daily: every business day", () => {
    expect(nextScheduledPayoutDate(morning, daily, ZURICH)).toBe("2026-12-10");
    expect(nextScheduledPayoutDate(afternoon, daily, ZURICH)).toBe("2026-12-11");
    // Fri afternoon and Saturday → Monday.
    expect(nextScheduledPayoutDate(at("2026-12-11T13:00:00Z"), daily, ZURICH)).toBe("2026-12-14");
    expect(nextScheduledPayoutDate(at("2026-12-12T09:00:00Z"), daily, ZURICH)).toBe("2026-12-14");
  });

  it("uses the local date and hour of the time zone", () => {
    // 23:30 UTC on Thu 10 Dec is already Fri 11 Dec, 00:30 in Zurich.
    expect(nextScheduledPayoutDate(at("2026-12-10T23:30:00Z"), daily, ZURICH)).toBe("2026-12-11");
    expect(nextScheduledPayoutDate(at("2026-12-10T23:30:00Z"), daily, "UTC")).toBe("2026-12-11");
    expect(nextScheduledPayoutDate(at("2026-12-10T23:30:00Z"), daily, "America/New_York")).toBe("2026-12-11");
  });

  it("applies the daylight saving offset of the day", () => {
    // Mon 2 Nov 2026, 16:30 UTC: 11:30 EST (DST ended on 1 Nov), before the cut-off; 12:30 under EDT would not be.
    expect(nextScheduledPayoutDate(at("2026-11-02T16:30:00Z"), weekly("monday"), "America/New_York")).toBe(
      "2026-11-02",
    );
    // Mon 30 Mar 2026, 10:30 UTC: 12:30 CEST (DST began on 29 Mar), after the cut-off; 11:30 under CET would not be.
    expect(nextScheduledPayoutDate(at("2026-03-30T10:30:00Z"), weekly("monday"), ZURICH)).toBe("2026-04-06");
  });

  it("has no date for manual payouts, a missing schedule or one without days", () => {
    expect(nextScheduledPayoutDate(morning, { interval: "manual" }, ZURICH)).toBeUndefined();
    expect(nextScheduledPayoutDate(morning, undefined, ZURICH)).toBeUndefined();
    expect(nextScheduledPayoutDate(morning, null, ZURICH)).toBeUndefined();
    expect(nextScheduledPayoutDate(morning, { interval: "monthly" }, ZURICH)).toBeUndefined();
    expect(nextScheduledPayoutDate(morning, { interval: "weekly", weekly_anchor: "someday" }, ZURICH)).toBeUndefined();
    expect(nextScheduledPayoutDate(morning, { interval: "hourly" }, ZURICH)).toBeUndefined();
  });
});

describe("resolveTimeZone", () => {
  it("keeps a known time zone and falls back for unknown or missing ones", () => {
    expect(resolveTimeZone("Europe/Zurich", "UTC")).toBe("Europe/Zurich");
    expect(resolveTimeZone("Mars/Olympus", "UTC")).toBe("UTC");
    expect(resolveTimeZone(null, "UTC")).toBe("UTC");
  });
});

describe("estimatePayoutAmounts", () => {
  const date = "2027-01-04";
  const cutoff = payoutCutoff(date);
  const DAY = 24 * 3600;

  it("adds incoming nets available by the payout date to the available balance, per currency", () => {
    const amounts = estimatePayoutAmounts({
      available: [
        { currency: "chf", amount: 100000 },
        { currency: "eur", amount: 0 },
      ],
      transactions: [
        balanceTransaction({ currency: "chf", net: 5000, available_on: cutoff - DAY }),
        // A refund or fee: negative net.
        balanceTransaction({ currency: "chf", net: -2000, available_on: cutoff }),
        // Available only after the payout date.
        balanceTransaction({ currency: "chf", net: 9999, available_on: cutoff + 1 }),
        // Already in the available balance.
        balanceTransaction({ currency: "chf", net: 7777, status: "available", available_on: cutoff - 9 * DAY }),
        balanceTransaction({ currency: "EUR", net: 3000, available_on: cutoff - DAY }),
      ],
      date,
      defaultCurrency: "eur",
    });
    expect(amounts).toEqual([
      { currency: "eur", amount: 3000 },
      { currency: "chf", amount: 103000 },
    ]);
  });

  it("leaves out currencies with nothing to pay out", () => {
    const amounts = estimatePayoutAmounts({
      available: [
        { currency: "usd", amount: -500 },
        { currency: "chf", amount: 1000 },
      ],
      transactions: [
        balanceTransaction({ currency: "usd", net: 400, available_on: cutoff - DAY }),
        balanceTransaction({ currency: "chf", net: -1000, available_on: cutoff - DAY }),
        balanceTransaction({ currency: "jpy", net: -300, available_on: cutoff - DAY }),
      ],
      date,
    });
    expect(amounts).toEqual([]);
  });
});

describe("formatCalendarDate", () => {
  it("formats the calendar date whatever the runtime's time zone", () => {
    expect(formatCalendarDate("2027-01-04", "en-US")).toBe("Jan 4");
    expect(formatCalendarDate("2026-12-31", "en-GB")).toBe("31 Dec");
  });
});
