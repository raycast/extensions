import { minutesToMilliseconds, parseISO } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadCached = vi.fn();
const getPreferenceValues = vi.fn(() => ({ showImsak: true }));

vi.mock("@raycast/api", () => ({
  getPreferenceValues,
  LocalStorage: {
    getItem: vi.fn().mockResolvedValue("WLY01"),
  },
}));

vi.mock("./loaders", () => ({
  DEFAULT_ZONE_ID: "WLY01",
  fetchResource: vi.fn(),
  loadCached,
}));

const makePrayerDay = (day: number) => ({
  hijri: "21 Jumada II 1448H",
  date: `${String(day).padStart(2, "0")}-Dec-2026`,
  day: "Friday",
  imsak: "05:47:00",
  fajr: "05:57:00",
  syuruk: "07:10:00",
  dhuhr: "13:11:00",
  asr: "16:35:00",
  maghrib: "19:10:00",
  isha: "20:20:00",
  timestamps: {
    imsak: parseISO(`2026-12-${String(day).padStart(2, "0")}T05:47:00+08:00`).getTime(),
    fajr: parseISO(`2026-12-${String(day).padStart(2, "0")}T05:57:00+08:00`).getTime(),
    syuruk: parseISO(`2026-12-${String(day).padStart(2, "0")}T07:10:00+08:00`).getTime(),
    dhuhr: parseISO(`2026-12-${String(day).padStart(2, "0")}T13:11:00+08:00`).getTime(),
    asr: parseISO(`2026-12-${String(day).padStart(2, "0")}T16:35:00+08:00`).getTime(),
    maghrib: parseISO(`2026-12-${String(day).padStart(2, "0")}T19:10:00+08:00`).getTime(),
    isha: parseISO(`2026-12-${String(day).padStart(2, "0")}T20:20:00+08:00`).getTime(),
  },
});

afterEach(() => {
  vi.useRealTimers();
  loadCached.mockReset();
  getPreferenceValues.mockReturnValue({ showImsak: true });
});

describe("loadStoredPrayerStatus", () => {
  it("keeps yesterday's Isya current before today's first prayer", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(parseISO("2026-12-11T16:32:00Z"));
    loadCached.mockResolvedValue({ prayerTime: [makePrayerDay(11), makePrayerDay(12)] });

    const { loadStoredPrayerStatus } = await import("./prayer-times");
    const status = await loadStoredPrayerStatus();

    expect(status?.current?.label).toBe("Isya");
    expect(status?.current?.time.toISOString()).toBe("2026-12-11T12:20:00.000Z");
    expect(status?.next?.label).toBe("Imsak");
    expect(status?.isNextTomorrow).toBe(false);
  });

  it("uses Subuh as today's next prayer when Imsak is hidden", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(parseISO("2026-12-11T16:32:00Z"));
    getPreferenceValues.mockReturnValue({ showImsak: false });
    loadCached.mockResolvedValue({ prayerTime: [makePrayerDay(11), makePrayerDay(12)] });

    const { loadStoredPrayerStatus } = await import("./prayer-times");
    const status = await loadStoredPrayerStatus();

    expect(status?.current?.label).toBe("Isya");
    expect(status?.next?.label).toBe("Subuh");
  });

  it("keeps today's status when tomorrow's prayer data is unavailable", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(parseISO("2026-12-31T13:30:00Z"));
    loadCached.mockResolvedValueOnce({ prayerTime: [makePrayerDay(31)] }).mockResolvedValueOnce(undefined);

    const { loadStoredPrayerStatus } = await import("./prayer-times");
    const status = await loadStoredPrayerStatus();

    expect(status?.prayerTime?.date).toBe("31-Dec-2026");
    expect(status?.current?.label).toBe("Isya");
    expect(status?.next).toBeUndefined();
  });

  it("keeps the timer duration fixed to the prayer interval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(parseISO("2026-12-12T11:30:00Z"));
    loadCached.mockResolvedValue({ prayerTime: [makePrayerDay(12)] });

    const { loadStoredPrayerStatus } = await import("./prayer-times");
    const status = await loadStoredPrayerStatus();

    expect(status?.countdownDuration).toBe(minutesToMilliseconds(70));
  });
});
