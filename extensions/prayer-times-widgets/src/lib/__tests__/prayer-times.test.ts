import { describe, expect, it } from "vitest";
import { getCityPreset } from "../cities";
import { computeDayPrayerTimes, computeScheduleSnapshot, getTodayWidgetRows } from "../prayer-times";
import { parseSettings } from "../preferences";
import type { CacheAdapter, CalculationMethodId, ResolvedLocation } from "../types";

const RIYADH: ResolvedLocation = {
  latitude: 24.7136,
  longitude: 46.6753,
  displayName: "Riyadh",
  source: "preset",
  cityId: "riyadh",
};

const MAKKAH: ResolvedLocation = {
  latitude: 21.4225,
  longitude: 39.8262,
  displayName: "Makkah",
  source: "preset",
  cityId: "makkah",
};

const JEDDAH: ResolvedLocation = {
  latitude: 21.4858,
  longitude: 39.1925,
  displayName: "Jeddah",
  source: "preset",
  cityId: "jeddah",
};

const DEFAULT_SETTINGS = parseSettings({});

function minutesBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 60_000);
}

describe("prayer-times calculation engine", () => {
  it("computes accurate Umm al-Qura schedules across 20 sampled dates for Riyadh, Makkah, and Jeddah including Ramadan", () => {
    // 20 dates spanning winter, Ramadan 1447 (Feb-Mar 2026), spring, summer solstice, autumn, Dec 2026, and Ramadan 1448 (Feb-Mar 2027)
    const sampledDates: Array<{ iso: string; expectRamadan: boolean }> = [
      { iso: "2026-01-15T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-02-17T12:00:00+03:00", expectRamadan: false }, // Last day of Sha'ban 1447
      { iso: "2026-02-18T12:00:00+03:00", expectRamadan: true }, // 1 Ramadan 1447
      { iso: "2026-02-25T12:00:00+03:00", expectRamadan: true },
      { iso: "2026-03-05T12:00:00+03:00", expectRamadan: true },
      { iso: "2026-03-15T12:00:00+03:00", expectRamadan: true },
      { iso: "2026-03-19T12:00:00+03:00", expectRamadan: true }, // End of Ramadan 1447
      { iso: "2026-03-20T12:00:00+03:00", expectRamadan: false }, // 1 Shawwal 1447
      { iso: "2026-04-20T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-05-27T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-06-21T12:00:00+03:00", expectRamadan: false }, // Summer solstice
      { iso: "2026-07-15T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-08-25T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-09-22T12:00:00+03:00", expectRamadan: false }, // Autumn equinox
      { iso: "2026-10-15T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-11-15T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-12-13T12:00:00+03:00", expectRamadan: false },
      { iso: "2026-12-21T12:00:00+03:00", expectRamadan: false }, // Winter solstice
      { iso: "2027-02-08T12:00:00+03:00", expectRamadan: true }, // 1 Ramadan 1448
      { iso: "2027-02-22T12:00:00+03:00", expectRamadan: true }, // 15 Ramadan 1448
    ];

    expect(sampledDates).toHaveLength(20);

    for (const city of [RIYADH, MAKKAH, JEDDAH]) {
      for (const sample of sampledDates) {
        const day = computeDayPrayerTimes(new Date(sample.iso), city, DEFAULT_SETTINGS);
        expect(day.isRamadan).toBe(sample.expectRamadan);

        const { fajr, sunrise, dhuhr, asr, maghrib, isha } = day.times;
        expect(fajr).not.toBeNull();
        expect(sunrise).not.toBeNull();
        expect(dhuhr).not.toBeNull();
        expect(asr).not.toBeNull();
        expect(maghrib).not.toBeNull();
        expect(isha).not.toBeNull();

        // Strict chronological ordering
        expect(fajr!.getTime()).toBeLessThan(sunrise!.getTime());
        expect(sunrise!.getTime()).toBeLessThan(dhuhr!.getTime());
        expect(dhuhr!.getTime()).toBeLessThan(asr!.getTime());
        expect(asr!.getTime()).toBeLessThan(maghrib!.getTime());
        expect(maghrib!.getTime()).toBeLessThan(isha!.getTime());

        // F-04: Umm al-Qura Ramadan 120-minute rule vs standard 90-minute rule
        const expectedIshaDelta = sample.expectRamadan ? 120 : 90;
        expect(minutesBetween(maghrib!, isha!)).toBe(expectedIshaDelta);
      }
    }
  });

  it("supports all 12 calculation methods and Hanafi vs Standard Asr school", () => {
    const methods: CalculationMethodId[] = [
      "UmmAlQura",
      "MuslimWorldLeague",
      "Egyptian",
      "Karachi",
      "NorthAmerica",
      "Dubai",
      "Qatar",
      "Kuwait",
      "Singapore",
      "Turkey",
      "Tehran",
      "MoonsightingCommittee",
    ];
    const date = new Date("2026-12-13T12:00:00+03:00");

    for (const method of methods) {
      const result = computeDayPrayerTimes(date, RIYADH, parseSettings({ method }));
      expect(result.times.fajr).not.toBeNull();
      expect(result.times.isha).not.toBeNull();
    }

    const standard = computeDayPrayerTimes(date, RIYADH, parseSettings({ asrSchool: "standard" }));
    const hanafi = computeDayPrayerTimes(date, RIYADH, parseSettings({ asrSchool: "hanafi" }));
    expect(hanafi.times.asr!.getTime()).toBeGreaterThan(standard.times.asr!.getTime());
  });

  it("applies per-prayer minute offsets accurately (F-05)", () => {
    const date = new Date("2026-12-13T12:00:00+03:00");
    const base = computeDayPrayerTimes(date, RIYADH, DEFAULT_SETTINGS);
    const shifted = computeDayPrayerTimes(
      date,
      RIYADH,
      parseSettings({
        offsetFajr: "5",
        offsetSunrise: "-3",
        offsetDhuhr: "2",
        offsetAsr: "-10",
        offsetMaghrib: "4",
        offsetIsha: "15",
      }),
    );

    expect(minutesBetween(base.times.fajr!, shifted.times.fajr!)).toBe(5);
    expect(minutesBetween(base.times.sunrise!, shifted.times.sunrise!)).toBe(-3);
    expect(minutesBetween(base.times.dhuhr!, shifted.times.dhuhr!)).toBe(2);
    expect(minutesBetween(base.times.asr!, shifted.times.asr!)).toBe(-10);
    expect(minutesBetween(base.times.maghrib!, shifted.times.maghrib!)).toBe(4);
    expect(minutesBetween(base.times.isha!, shifted.times.isha!)).toBe(15);
  });

  it("skips Sunrise as countdown target (F-06) and transitions through all daily phases including before Fajr and after Isha (F-07)", () => {
    const day = computeDayPrayerTimes(new Date("2026-12-13T12:00:00+03:00"), RIYADH, DEFAULT_SETTINGS);

    // 1. Before Fajr -> next is today's Fajr, previous is yesterday's Isha, no daylight gauge
    const beforeFajr = new Date(day.times.fajr!.getTime() - 60 * 60_000);
    const snapBeforeFajr = computeScheduleSnapshot(beforeFajr, RIYADH, DEFAULT_SETTINGS);
    expect(snapBeforeFajr.nextPrayer?.key).toBe("fajr");
    expect(snapBeforeFajr.nextPrayer?.previousPrayerKey).toBe("isha");
    expect(snapBeforeFajr.nextPrayer?.isTomorrow).toBe(false);
    expect(snapBeforeFajr.nextPrayer?.previousPrayerTime?.getTime()).toBe(
      snapBeforeFajr.yesterday.times.isha!.getTime(),
    );
    expect(snapBeforeFajr.nextPrayer?.elapsedMs).toBe(
      beforeFajr.getTime() - snapBeforeFajr.yesterday.times.isha!.getTime(),
    );
    expect(snapBeforeFajr.daylightProgress).toBeNull();

    // 2. Between Fajr and Sunrise -> next is Dhuhr (NOT Sunrise), previous is Fajr, no daylight gauge
    const betweenFajrAndSunrise = new Date(day.times.fajr!.getTime() + 15 * 60_000);
    const snapFajrSunrise = computeScheduleSnapshot(betweenFajrAndSunrise, RIYADH, DEFAULT_SETTINGS);
    expect(snapFajrSunrise.nextPrayer?.key).toBe("dhuhr");
    expect(snapFajrSunrise.nextPrayer?.previousPrayerKey).toBe("fajr");
    expect(snapFajrSunrise.nextPrayer?.previousPrayerTime?.getTime()).toBe(day.times.fajr!.getTime());
    expect(snapFajrSunrise.nextPrayer?.elapsedMs).toBe(15 * 60_000);
    expect(snapFajrSunrise.daylightProgress).toBeNull();

    // 3. Between Sunrise and Dhuhr -> next is Dhuhr, daylightProgress active
    const midMorning = new Date(day.times.sunrise!.getTime() + 180 * 60_000);
    const snapMidMorning = computeScheduleSnapshot(midMorning, RIYADH, DEFAULT_SETTINGS);
    expect(snapMidMorning.nextPrayer?.key).toBe("dhuhr");
    expect(snapMidMorning.daylightProgress).not.toBeNull();
    expect(snapMidMorning.daylightProgress!.fraction).toBeGreaterThan(0);
    expect(snapMidMorning.daylightProgress!.fraction).toBeLessThan(1);

    // 4. After Maghrib, before Isha -> next is Isha, daylightProgress is null (night)
    const evening = new Date(day.times.maghrib!.getTime() + 30 * 60_000);
    const snapEvening = computeScheduleSnapshot(evening, RIYADH, DEFAULT_SETTINGS);
    expect(snapEvening.nextPrayer?.key).toBe("isha");
    expect(snapEvening.daylightProgress).toBeNull();

    // 5. After Isha -> next is tomorrow's Fajr, previous is today's Isha, daylightProgress is null
    const afterIsha = new Date(day.times.isha!.getTime() + 30 * 60_000);
    const snapAfterIsha = computeScheduleSnapshot(afterIsha, RIYADH, DEFAULT_SETTINGS);
    expect(snapAfterIsha.nextPrayer?.key).toBe("fajr");
    expect(snapAfterIsha.nextPrayer?.isTomorrow).toBe(true);
    expect(snapAfterIsha.nextPrayer?.previousPrayerTime?.getTime()).toBe(day.times.isha!.getTime());
    expect(snapAfterIsha.daylightProgress).toBeNull();
  });

  it("builds exact 6 rows for Today widget in both next-first and chronological orders, and rolls over after Isha", () => {
    const day = computeDayPrayerTimes(new Date("2026-12-13T12:00:00+03:00"), RIYADH, DEFAULT_SETTINGS);
    const midMorning = new Date(day.times.sunrise!.getTime() + 120 * 60_000);
    const snap = computeScheduleSnapshot(midMorning, RIYADH, DEFAULT_SETTINGS);

    const nextFirst = getTodayWidgetRows(snap, "next-first");
    expect(nextFirst).toHaveLength(6);
    expect(nextFirst.map((r) => r.key)).toEqual(["dhuhr", "asr", "maghrib", "isha", "fajr", "sunrise"]);
    expect(nextFirst[0].state).toBe("next");
    expect(nextFirst[4].state).toBe("passed");
    expect(nextFirst[5].state).toBe("passed");

    const chronological = getTodayWidgetRows(snap, "chronological");
    expect(chronological).toHaveLength(6);
    expect(chronological.map((r) => r.key)).toEqual(["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]);
    expect(chronological[2].state).toBe("next");

    // After Isha -> rolls to tomorrow's schedule with Fajr highlighted as next
    const afterIsha = new Date(day.times.isha!.getTime() + 20 * 60_000);
    const snapNight = computeScheduleSnapshot(afterIsha, RIYADH, DEFAULT_SETTINGS);
    const nightRows = getTodayWidgetRows(snapNight, "next-first");
    expect(nightRows).toHaveLength(6);
    expect(nightRows[0].key).toBe("fajr");
    expect(nightRows[0].state).toBe("next");
    expect(nightRows[0].isTomorrowSchedule).toBe(true);
  });

  it("caches computed day times cleanly and invalidates on setting changes (F-08)", () => {
    const store = new Map<string, string>();
    let gets = 0;
    let sets = 0;
    const cache: CacheAdapter = {
      get: (k) => {
        gets++;
        return store.get(k);
      },
      set: (k, v) => {
        sets++;
        store.set(k, v);
      },
    };

    const date = new Date("2026-12-13T12:00:00+03:00");
    const first = computeDayPrayerTimes(date, RIYADH, DEFAULT_SETTINGS, cache);
    const second = computeDayPrayerTimes(date, RIYADH, DEFAULT_SETTINGS, cache);

    expect(sets).toBe(1);
    expect(gets).toBe(2);
    expect(second.times.dhuhr?.getTime()).toBe(first.times.dhuhr?.getTime());

    // Different offset produces a new cache entry
    computeDayPrayerTimes(date, RIYADH, parseSettings({ offsetDhuhr: "3" }), cache);
    expect(sets).toBe(2);
  });

  it("handles high-latitude summer locations gracefully without throwing", () => {
    const reykjavik: ResolvedLocation = {
      latitude: 64.1466,
      longitude: -21.9426,
      displayName: "Reykjavik",
      source: "custom",
    };
    const summerSolstice = new Date("2026-06-21T12:00:00Z");
    const day = computeDayPrayerTimes(summerSolstice, reykjavik, parseSettings({ method: "MuslimWorldLeague" }));
    expect(day.times.dhuhr).not.toBeNull();
    expect(day.times.asr).not.toBeNull();
    expect(day.times.fajr).not.toBeNull();
    expect(day.times.isha).not.toBeNull();

    // Verify preset lookup works for all key cities
    expect(getCityPreset("riyadh")?.latitude).toBeCloseTo(24.7136, 3);
    expect(getCityPreset("london")?.nameEn).toBe("London");
  });
});
