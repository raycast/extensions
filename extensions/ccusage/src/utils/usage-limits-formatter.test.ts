import { describe, expect, it } from "@jest/globals";
import { formatCredits, formatTimeRemaining, formatTimeRemainingFixed } from "./usage-limits-formatter";

jest.mock("@raycast/api", () => ({ Color: {} }), { virtual: true });

describe("formatTimeRemainingFixed", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const inMinutes = (minutes: number) => new Date(now.getTime() + minutes * 60000).toISOString();

  it("pads minutes under a day", () => {
    expect(formatTimeRemainingFixed(inMinutes(62), now)).toBe("1h 02m");
    expect(formatTimeRemainingFixed(inMinutes(5), now)).toBe("0h 05m");
  });

  it("pads hours from a day up", () => {
    expect(formatTimeRemainingFixed(inMinutes(4 * 1440), now)).toBe("4d 00h");
    expect(formatTimeRemainingFixed(inMinutes(1440 + 9 * 60), now)).toBe("1d 09h");
  });

  it("rounds up to the next minute", () => {
    expect(formatTimeRemainingFixed(new Date(now.getTime() + 30_000).toISOString(), now)).toBe("0h 01m");
  });

  it("handles a passed or invalid reset", () => {
    expect(formatTimeRemainingFixed(inMinutes(-1), now)).toBe("now");
    expect(formatTimeRemainingFixed("not a date", now)).toBe("Unknown");
  });
});

describe("formatTimeRemaining", () => {
  it("does not say a passed reset is still happening", () => {
    expect(formatTimeRemaining(new Date(Date.now() - 60000).toISOString())).toBe("already reset");
  });
});

describe("formatCredits", () => {
  it("reads minor units", () => {
    expect(formatCredits(558)).toBe("$5.58");
    expect(formatCredits(1234, 2, "EUR")).toBe("€12.34");
  });

  it("drops the cents of a whole amount", () => {
    expect(formatCredits(500)).toBe("$5");
    expect(formatCredits(50000)).toBe("$500");
  });

  it("falls back to the code for an unknown currency", () => {
    expect(formatCredits(150, 2, "not a currency")).toBe("1.50 not a currency");
  });
});
