import { describe, expect, it } from "vitest";
import { combineDateAndTime, nextSlot, TIME_SLOTS } from "./schedule";

describe("TIME_SLOTS", () => {
  it("covers the day in 15 minute steps", () => {
    expect(TIME_SLOTS).toHaveLength(96);
    expect(TIME_SLOTS[0]).toBe("00:00");
    expect(TIME_SLOTS[37]).toBe("09:15");
    expect(TIME_SLOTS.at(-1)).toBe("23:45");
  });
});

describe("nextSlot", () => {
  it("rounds up to the next slot at least 15 minutes away", () => {
    const slot = nextSlot(new Date(2026, 10, 23, 12, 7));
    expect(slot.time).toBe("12:30");
    expect(slot.date).toEqual(new Date(2026, 10, 23));
  });

  it("keeps an exact slot", () => {
    expect(nextSlot(new Date(2026, 10, 23, 12, 0)).time).toBe("12:15");
  });

  it("rolls over to the next day", () => {
    const slot = nextSlot(new Date(2026, 10, 23, 23, 50));
    expect(slot.time).toBe("00:15");
    expect(slot.date).toEqual(new Date(2026, 10, 24));
  });
});

describe("combineDateAndTime", () => {
  it("uses the day from the date picker and the local time from the dropdown", () => {
    expect(combineDateAndTime(new Date(2026, 11, 1, 18, 44), "09:30")).toEqual(new Date(2026, 11, 1, 9, 30));
  });
});
