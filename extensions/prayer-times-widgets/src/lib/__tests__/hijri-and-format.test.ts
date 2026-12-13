import { describe, expect, it } from "vitest";
import { formatClockTime, formatElapsedDuration, formatNextPrayerSubtitle, formatRelativeDuration } from "../format";
import {
  formatDaysCount,
  getHijriDateParts,
  getHijriMilestoneCountdown,
  getHijriMonthLength,
  getMoonPhaseInfo,
  isRamadanDate,
  resolveHijriDisplay,
} from "../hijri";
import { getPrayerName, getSinceLabel, getUntilLabel } from "../i18n";
import { parseSettings } from "../preferences";

describe("hijri date and Ramadan detection", () => {
  it("formats Umm al-Qura Hijri date and Gregorian subtitle in English and Arabic", () => {
    const sundayMorning = new Date(2026, 11, 13, 10, 28, 0); // 13 Dec 2026
    const maghrib = new Date(2026, 11, 13, 17, 7, 0);

    const en = resolveHijriDisplay(sundayMorning, maghrib, parseSettings({ language: "en" }));
    expect(en.hijriTitle).toBe("4 Rajab 1448");
    expect(en.hijriTitleWithEra).toBe("4 Rajab 1448 AH");
    expect(en.gregorianSubtitle).toBe("Sunday, 13 December");
    expect(en.gregorianShortSubtitle).toBe("Sun, 13 Dec");
    expect(en.gregorianCompactDate).toBe("13 Dec");
    expect(en.moonPhase.id).toBe("waxing-crescent");
    expect(en.usedMaghribRollover).toBe(false);

    const arLatn = resolveHijriDisplay(
      sundayMorning,
      maghrib,
      parseSettings({ language: "ar", arabicNumerals: "latn" }),
    );
    expect(arLatn.hijriTitle).toBe("4 رجب 1448");
    expect(arLatn.hijriTitleWithEra).toBe("4 رجب 1448 هـ");
    expect(arLatn.hijriShortTitle).toBe("4 رجب");
    expect(arLatn.gregorianCompactDate).toBe("13 ديسمبر");
    expect(arLatn.gregorianSubtitle).toContain("13");

    const arArab = resolveHijriDisplay(
      sundayMorning,
      maghrib,
      parseSettings({ language: "ar", arabicNumerals: "arab" }),
    );
    expect(arArab.hijriTitle).toBe("٤ رجب ١٤٤٨");
    expect(arArab.hijriTitleWithEra).toBe("٤ رجب ١٤٤٨ هـ");
  });

  it("advances Hijri date at Maghrib when configured, and falls back to midnight when location is unset (W4-04)", () => {
    const sundayEvening = new Date(2026, 11, 13, 18, 0, 0); // After 17:07 Maghrib
    const maghrib = new Date(2026, 11, 13, 17, 7, 0);

    const atMaghrib = resolveHijriDisplay(sundayEvening, maghrib, parseSettings({ hijriDayStart: "maghrib" }));
    expect(atMaghrib.hijriTitle).toBe("5 Rajab 1448");
    expect(atMaghrib.gregorianSubtitle).toBe("Sunday, 13 December");
    expect(atMaghrib.usedMaghribRollover).toBe(true);

    // Midnight mode stays on 4 Rajab
    const atMidnightMode = resolveHijriDisplay(sundayEvening, maghrib, parseSettings({ hijriDayStart: "midnight" }));
    expect(atMidnightMode.hijriTitle).toBe("4 Rajab 1448");
    expect(atMidnightMode.usedMaghribRollover).toBe(false);

    // Missing maghrib (no location) falls back cleanly to midnight
    const noLocationFallback = resolveHijriDisplay(sundayEvening, null, parseSettings({ hijriDayStart: "maghrib" }));
    expect(noLocationFallback.hijriTitle).toBe("4 Rajab 1448");
    expect(noLocationFallback.usedMaghribRollover).toBe(false);
  });

  it("applies Hijri adjustment (-2 to +2) to both display and Ramadan detection", () => {
    const date = new Date(2026, 11, 13, 10, 0, 0);
    expect(getHijriDateParts(date, -2).day).toBe(2);
    expect(getHijriDateParts(date, 0).day).toBe(4);
    expect(getHijriDateParts(date, 2).day).toBe(6);

    // 18 Feb 2026 is 1 Ramadan 1447 in Umm al-Qura
    const firstRamadan = new Date(2026, 1, 18, 12, 0, 0);
    expect(isRamadanDate(firstRamadan, 0)).toBe(true);
    expect(isRamadanDate(firstRamadan, -1)).toBe(false); // Shifted back to Sha'ban
  });

  it("computes lunar month length, all 8 moon phases, and exact Ramadan / Eid al-Fitr countdowns", () => {
    // 13 Dec 2026 evening (5 Rajab 1448) -> 1 Ramadan 1448 is 8 Feb 2027 (56 days from 14 Dec)
    const dec14 = new Date(2026, 11, 14, 12, 0, 0);
    const rajabLen = getHijriMonthLength(dec14);
    expect([29, 30]).toContain(rajabLen);

    const ramadanCountdown = getHijriMilestoneCountdown(dec14, "en", "latn");
    expect(ramadanCountdown.target).toBe("ramadan");
    expect(ramadanCountdown.daysRemaining).toBe(56);
    expect(ramadanCountdown.daysLabel).toBe("56 days");
    expect(ramadanCountdown.untilLabel).toBe("Until Ramadan");
    expect(ramadanCountdown.fraction).toBeCloseTo(1 - 56 / 354, 2);

    // Inside Ramadan (15 Ramadan 1447 = 4 Mar 2026) -> counts down to Eid al-Fitr (1 Shawwal)
    const midRamadan = new Date(2026, 2, 4, 12, 0, 0);
    const eidCountdown = getHijriMilestoneCountdown(midRamadan, "en", "latn");
    expect(eidCountdown.target).toBe("eid-al-fitr");
    expect(eidCountdown.untilLabel).toBe("Until Eid al-Fitr");
    expect(eidCountdown.daysRemaining).toBeGreaterThanOrEqual(14);
    expect(eidCountdown.daysRemaining).toBeLessThanOrEqual(16);

    const eidCountdownAr = getHijriMilestoneCountdown(midRamadan, "ar", "latn");
    expect(eidCountdownAr.untilLabel).toBe("حتى عيد الفطر");

    // Moon phase mapping across the lunar month
    expect(getMoonPhaseInfo(1, 30, "en").id).toBe("new");
    expect(getMoonPhaseInfo(4, 30, "en").id).toBe("waxing-crescent");
    expect(getMoonPhaseInfo(8, 30, "en").id).toBe("first-quarter");
    expect(getMoonPhaseInfo(12, 30, "en").id).toBe("waxing-gibbous");
    expect(getMoonPhaseInfo(15, 30, "en").id).toBe("full");
    expect(getMoonPhaseInfo(18, 30, "en").id).toBe("waning-gibbous");
    expect(getMoonPhaseInfo(22, 30, "en").id).toBe("last-quarter");
    expect(getMoonPhaseInfo(26, 30, "en").id).toBe("waning-crescent");
    expect(getMoonPhaseInfo(30, 30, "en").id).toBe("new");

    // Arabic & English day count pluralization
    expect(formatDaysCount(1, "en", "latn")).toBe("1 day");
    expect(formatDaysCount(56, "en", "latn")).toBe("56 days");
    expect(formatDaysCount(1, "ar", "latn")).toBe("يوم واحد");
    expect(formatDaysCount(2, "ar", "latn")).toBe("يومان");
    expect(formatDaysCount(5, "ar", "latn")).toBe("5 أيام");
    expect(formatDaysCount(56, "ar", "latn")).toBe("56 يوماً");
    expect(formatDaysCount(56, "ar", "arab")).toBe("٥٦ يوماً");
    expect(formatDaysCount(120, "ar", "latn")).toBe("120 يوم");
  });
});

describe("time and relative duration formatting", () => {
  it("never displays 0m and formats relative & gauge durations cleanly in EN and AR", () => {
    const en = parseSettings({ language: "en" });
    const arLatn = parseSettings({ language: "ar", arabicNumerals: "latn" });
    const arArab = parseSettings({ language: "ar", arabicNumerals: "arab" });

    expect(formatRelativeDuration(1_000, en, "relative")).toBe("in 1m");
    expect(formatRelativeDuration(59_000, en, "gauge")).toBe("1m");
    expect(formatRelativeDuration(42 * 60_000, en, "relative")).toBe("in 42m");
    expect(formatRelativeDuration(79 * 60_000, en, "relative")).toBe("in 1h 19m");
    expect(formatRelativeDuration(79 * 60_000, en, "gauge")).toBe("1h 19m");
    expect(formatRelativeDuration(120 * 60_000, en, "relative")).toBe("in 2h");

    expect(formatRelativeDuration(79 * 60_000, arLatn, "relative")).toBe("بعد 1 س 19 د");
    expect(formatRelativeDuration(79 * 60_000, arLatn, "gauge")).toBe("1 س 19 د");
    expect(formatRelativeDuration(79 * 60_000, arArab, "relative")).toBe("بعد ١ س ١٩ د");

    // Elapsed duration ("Since ...") uses floor and shows "< 1m" under 1 minute
    expect(formatElapsedDuration(0, en)).toBe("< 1m");
    expect(formatElapsedDuration(45_000, en)).toBe("< 1m");
    expect(formatElapsedDuration(42 * 60_000, en)).toBe("42m");
    expect(formatElapsedDuration(322 * 60_000, en)).toBe("5h 22m");
    expect(formatElapsedDuration(120 * 60_000, en)).toBe("2h");
    expect(formatElapsedDuration(322 * 60_000, arLatn)).toBe("5 س 22 د");
    expect(formatElapsedDuration(322 * 60_000, arArab)).toBe("٥ س ٢٢ د");
    expect(formatElapsedDuration(15_000, arArab)).toBe("أقل من د");

    expect(getUntilLabel("Dhuhr", "en")).toBe("Until Dhuhr");
    expect(getSinceLabel("Fajr", "en")).toBe("Since Fajr");
    expect(getSinceLabel("الفجر", "ar")).toBe("منذ الفجر");
  });

  it("formats 12h and 24h clock times and '--' fallback", () => {
    const time = new Date(2026, 11, 13, 14, 49, 0);
    expect(formatClockTime(time, parseSettings({ timeFormat: "12h", language: "en" }))).toBe("2:49 PM");
    expect(formatClockTime(time, parseSettings({ timeFormat: "24h", language: "en" }))).toBe("14:49");
    expect(formatClockTime(time, parseSettings({ timeFormat: "12h", language: "ar", arabicNumerals: "latn" }))).toBe(
      "2:49 م",
    );
    expect(formatClockTime(time, parseSettings({ timeFormat: "12h", language: "ar", arabicNumerals: "arab" }))).toBe(
      "٢:٤٩ م",
    );
    expect(formatClockTime(null, parseSettings({}))).toBe("--");
  });

  it("formats Next Prayer subtitles for today, tomorrow, and optional location label", () => {
    const dhuhr = new Date(2026, 11, 13, 11, 47, 0);
    const fajr = new Date(2026, 11, 14, 5, 6, 0);
    const en = parseSettings({ language: "en", timeFormat: "12h" });

    expect(formatNextPrayerSubtitle(dhuhr, false, undefined, en)).toBe("11:47 AM");
    expect(formatNextPrayerSubtitle(dhuhr, false, "Riyadh", en)).toBe("11:47 AM · Riyadh");
    expect(formatNextPrayerSubtitle(fajr, true, undefined, en)).toBe("Tomorrow, 5:06 AM");
    expect(formatNextPrayerSubtitle(fajr, true, "Riyadh", en)).toBe("Tomorrow, 5:06 AM · Riyadh");
  });

  it("labels Dhuhr as Jumu'ah on Fridays when enabled", () => {
    const friday = new Date(2026, 11, 18, 12, 0, 0); // Friday
    const sunday = new Date(2026, 11, 13, 12, 0, 0); // Sunday

    expect(getPrayerName("dhuhr", "en", { date: friday, fridayJumah: true })).toBe("Jumu'ah");
    expect(getPrayerName("dhuhr", "ar", { date: friday, fridayJumah: true })).toBe("الجمعة");
    expect(getPrayerName("dhuhr", "en", { date: friday, fridayJumah: false })).toBe("Dhuhr");
    expect(getPrayerName("dhuhr", "en", { date: sunday, fridayJumah: true })).toBe("Dhuhr");
  });
});
