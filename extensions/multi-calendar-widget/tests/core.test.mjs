import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcw-tests-"));
const bundlePath = path.join(tmpDir, "date.cjs");

const esbuildEntry = require.resolve("esbuild/bin/esbuild", {
  paths: [repoRoot],
});

execFileSync(
  process.execPath,
  [
    esbuildEntry,
    path.join(repoRoot, "src", "utils", "date.ts"),
    "--bundle",
    "--platform=node",
    "--format=cjs",
    `--outfile=${bundlePath}`,
  ],
  {
    cwd: repoRoot,
    stdio: "pipe",
  },
);

const core = require(bundlePath);

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("timezone invariance: UTC noon dates match expected Persian/Gregorian dates", () => {
  // Nowruz 1403 (2024-03-20), 1404 (2025-03-21), 1405 (2026-03-21), 1406 (2027-03-21)
  const cases = [
    { utc: "2024-03-20T12:00:00Z", jy: 1403, jm: 1, jd: 1 },
    { utc: "2025-03-21T12:00:00Z", jy: 1404, jm: 1, jd: 1 },
    { utc: "2026-03-21T12:00:00Z", jy: 1405, jm: 1, jd: 1 },
    { utc: "2027-03-21T12:00:00Z", jy: 1406, jm: 1, jd: 1 },
    { utc: "2026-12-21T12:00:00Z", jy: 1405, jm: 9, jd: 30 },
    { utc: "2026-12-31T12:00:00Z", jy: 1405, jm: 10, jd: 10 },
    { utc: "2027-01-01T12:00:00Z", jy: 1405, jm: 10, jd: 11 },
  ];

  for (const tc of cases) {
    const d = new Date(tc.utc);
    const p = core.getPersianDate(d, false);
    const g = core.getGregorianDate(d);
    assert.equal(p.yearNumber, tc.jy, `year mismatch for ${tc.utc}`);
    assert.equal(p.monthNumber, tc.jm, `month mismatch for ${tc.utc}`);
    assert.equal(Number(p.day), tc.jd, `day mismatch for ${tc.utc}`);
    assert.equal(g.isoFormatted, tc.utc.slice(0, 10));
  }
});

test("timezone invariance: shifting TZ env in child process produces identical dates", () => {
  const probeScript = `
    const core = require(${JSON.stringify(bundlePath)});
    const d = new Date("2026-12-21T12:00:00Z");
    const p = core.getPersianDate(d, false);
    const i = core.getIslamicDate(d, 0, false);
    const g = core.getGregorianDate(d);
    console.log(JSON.stringify({
      p: [p.yearNumber, p.monthNumber, p.day],
      i: [i.yearNumber, i.monthNumber, i.day],
      g: g.isoFormatted,
    }));
  `;
  const baseline = execFileSync(process.execPath, ["-e", probeScript], {
    env: { ...process.env, TZ: "UTC" },
    encoding: "utf8",
  }).trim();

  for (const tz of ["Pacific/Kiritimati", "Pacific/Niue", "Asia/Tehran", "America/Los_Angeles"]) {
    const actual = execFileSync(process.execPath, ["-e", probeScript], {
      env: { ...process.env, TZ: tz },
      encoding: "utf8",
    }).trim();
    assert.equal(actual, baseline, `date shifted under TZ=${tz}`);
  }
});

test("getLocalTodayUtcNoon returns valid 12:00 UTC date matching local calendar day", () => {
  const sample = new Date(2026, 11, 22, 23, 59, 59);
  const utcNoon = core.getLocalTodayUtcNoon(sample);
  assert.equal(utcNoon.getUTCFullYear(), 2026);
  assert.equal(utcNoon.getUTCMonth(), 11);
  assert.equal(utcNoon.getUTCDate(), 22);
  assert.equal(utcNoon.getUTCHours(), 12);

  // Invalid date falls back safely without throwing.
  const fallback = core.getLocalTodayUtcNoon(new Date("not-a-date"));
  assert.equal(Number.isNaN(fallback.getTime()), false);
});

test("BiDi helpers use RLI/PDI and LRI/PDI isolation and stripBidiControls works", () => {
  const rtl = core.bidiIsolateRtl("دوشنبه ۳۰ آذر");
  const ltr = core.bidiIsolateLtr("1405/09/30");
  assert.ok(rtl.startsWith("\u2067") && rtl.endsWith("\u2069"));
  assert.ok(ltr.startsWith("\u2066") && ltr.endsWith("\u2069"));
  assert.equal(core.bidiRtl("تست"), core.bidiIsolateRtl("تست"));
  assert.equal(core.stripBidiControls(rtl), "دوشنبه ۳۰ آذر");
  assert.equal(core.stripBidiControls(ltr), "1405/09/30");
});

test("priority RTL text budget strictly honors Priority 1 > Priority 2 > Priority 3", () => {
  const p1 = "دوشنبه ۳۰ آذر";
  const p2 = "شب یلدا";
  const p3 = "21 دسامبر";

  // All three fit.
  const all = core.fitPrioritizedSegments(
    [{ text: p1, required: true }, { text: p2 }, { text: p3 }],
    45,
  );
  assert.equal(all, `${p1} · ${p2} · ${p3}`);

  // Tight budget drops Priority 3 first while preserving Priority 1 + Priority 2.
  const p1p2 = core.fitPrioritizedSegments(
    [{ text: p1, required: true }, { text: p2 }, { text: p3 }],
    24,
  );
  assert.equal(p1p2, `${p1} · ${p2}`);

  // When Priority 2 (long occasion) doesn't fit, drop it AND do NOT promote Priority 3.
  const longOccasion = "رحلت پیامبر اکرم و شهادت امام حسن مجتبی";
  const p1Only = core.fitPrioritizedSegments(
    [{ text: p1, required: true }, { text: longOccasion }, { text: "21 Dec" }],
    26,
  );
  assert.equal(p1Only, p1);
  assert.ok(!p1Only.includes("21 Dec"), "Priority 3 must not displace a dropped Priority 2");

  // When Priority 1 itself exceeds maxChars, truncate from the logical END (preserving the start).
  const truncated = core.truncateLogical("دوشنبه ۳۰ اردیبهشت ۱۴۰۵", 16);
  assert.ok(truncated.startsWith("دوشنبه"), `start of RTL text must be preserved, got: ${truncated}`);
  assert.ok(truncated.endsWith("…"), `ellipsis must be at logical end, got: ${truncated}`);
  assert.ok(core.stripBidiControls(truncated).length <= 16);
});

test("sanitizers defend against undefined, empty, and corrupt preference values", () => {
  assert.equal(core.sanitizeLanguage("xx"), "en");
  assert.equal(core.sanitizeLanguage(undefined), "en");
  assert.equal(core.sanitizeLanguage("fa"), "fa");
  assert.equal(core.sanitizeCalendarSystem("bogus"), "persian");
  assert.equal(core.sanitizeCalendarSlot("none", "gregorian"), "none");
  assert.equal(core.sanitizeCalendarSlot("bogus", "gregorian"), "gregorian");
  assert.equal(core.sanitizeNumeralStyle(null), "auto");
  assert.equal(core.sanitizeTheme("purple"), "auto");
  assert.equal(core.sanitizeFirstDayOfWeek("tuesday"), "saturday");
  assert.equal(core.sanitizeWeekendPreset("wed"), "fri");
  assert.equal(core.sanitizeCountryCode("ZZ"), "IR");
  assert.equal(core.sanitizeHijriOffset("99"), 2);
  assert.equal(core.sanitizeHijriOffset("-99"), -2);
  assert.equal(core.sanitizeHijriOffset("abc"), 0);
  assert.equal(core.sanitizeHijriOffset(undefined), 0);
});

test("crash/fuzz: generateMultiCalendarMonth handles all combinations and extreme inputs", () => {
  const calendars = ["persian", "islamic", "gregorian"];
  const languages = ["en", "fa", "ar"];
  const numerals = ["auto", "latin", "persian", "arabic"];
  const countries = ["IR", "SA", "EG", "IQ", "JO", "AE", "QA", "KW", "US", "GB", "NONE"];
  const offsets = [-2, -1, 0, 1, 2];

  for (const primary of calendars) {
    const sampleYear = primary === "gregorian" ? 2026 : primary === "persian" ? 1405 : 1448;
    for (const language of languages) {
      for (const numeralStyle of numerals) {
        const month = core.generateMultiCalendarMonth(primary, sampleYear, 9, {
          secondaryCalendar: "gregorian",
          tertiaryCalendar: "islamic",
          language,
          numeralStyle,
          hijriOffset: 0,
          holidayCountry: "IR",
        });
        assert.ok(month.days.length >= 28 && month.days.length <= 31);
        assert.ok(month.gridCells.length === 35 || month.gridCells.length === 42);
      }
    }

    // Extreme years/months should clamp safely and never throw.
    for (const [y, m] of [[0, 0], [-100, 99], [9999, -5], [NaN, NaN]]) {
      const month = core.generateMultiCalendarMonth(primary, y, m, {
        holidayCountry: "IR",
        hijriOffset: 1,
      });
      assert.ok(month.days.length >= 28 && month.days.length <= 31);
      assert.ok(Number.isFinite(month.year));
    }
  }

  // Holiday lookup across all countries, offsets, and years inside/outside 1403-1406.
  const dates = [
    new Date("2021-03-21T12:00:00Z"), // outside bundled Iran JSON
    new Date("2025-03-21T12:00:00Z"), // 1404 inside JSON
    new Date("2026-12-21T12:00:00Z"), // 1405 Yalda
    new Date("2027-03-21T12:00:00Z"), // 1406 inside JSON
    new Date("2032-03-21T12:00:00Z"), // outside bundled Iran JSON
    new Date("invalid"),
  ];
  for (const country of countries) {
    for (const offset of offsets) {
      for (const d of dates) {
        const events = core.getHolidaysForMultiDate(d, country, offset, {});
        assert.ok(Array.isArray(events));
      }
    }
  }
});

test("bundled Iran holidays 1403-1406 include Nowruz and Yalda", () => {
  const nowruz1405 = core.getHolidaysForMultiDate(new Date("2026-03-21T12:00:00Z"), "IR", 0);
  assert.ok(nowruz1405.some((e) => e.isHoliday && e.title.includes("نوروز")));
  const yalda1405 = core.getHolidaysForMultiDate(new Date("2026-12-21T12:00:00Z"), "IR", 0);
  assert.ok(yalda1405.some((e) => e.title.includes("یلدا")));
});

test("analog clock SVG and big bold day badge SVG render valid data URIs safely", () => {
  for (const appearance of ["light", "dark"]) {
    for (const isOff of [false, true]) {
      const clockUri = core.buildAnalogClockSvg(
        new Date(2026, 11, 22, 14, 16, 30),
        appearance,
        isOff,
      );
      assert.ok(clockUri.startsWith("data:image/svg+xml;base64,"));
      const clockSvg = Buffer.from(
        clockUri.replace("data:image/svg+xml;base64,", ""),
        "base64",
      ).toString("utf8");
      assert.ok(clockSvg.includes("<svg"));
      assert.ok(clockSvg.includes("rotate("));

      const badgeUri = core.buildBigDayBadgeSvg(
        "۲۲",
        appearance,
        isOff,
        false,
        core.resolveCardFontFamily("yekan"),
      );
      assert.ok(badgeUri.startsWith("data:image/svg+xml;base64,"));
      const badgeSvg = Buffer.from(
        badgeUri.replace("data:image/svg+xml;base64,", ""),
        "base64",
      ).toString("utf8");
      assert.ok(badgeSvg.includes("۲۲"));
      assert.ok(badgeSvg.includes('font-weight="900"'));
      assert.ok(badgeSvg.includes("B Yekan"));
    }
  }

  assert.equal(core.sanitizeCardFont("yekan"), "yekan");
  assert.equal(core.sanitizeCardFont("invalid"), "vazir");
  assert.equal(core.sanitizeCardFont(undefined), "vazir");
  assert.ok(core.resolveCardFontFamily("nazanin").includes("B Nazanin"));
  assert.ok(core.resolveCardFontFamily("noto-arabic").includes("Noto Sans Arabic"));
  assert.ok(core.resolveCardFontFamily("ibm-arabic").includes("IBM Plex Sans Arabic"));
  assert.ok(core.resolveCardFontFamily("tajawal").includes("Tajawal"));
  assert.ok(core.resolveCardFontFamily().includes("Vazirmatn"));

  // Invalid date must never throw.
  const safeClock = core.buildAnalogClockSvg(new Date("invalid"), "dark", false);
  assert.ok(safeClock.startsWith("data:image/svg+xml;base64,"));
});

test("BiDi regression: numeric Gregorian date keeps LRI/PDI isolation inside RTL row title", () => {
  const rowTitle = core.bidiIsolateRtl(
    `سه‌شنبه ${core.bidiIsolateLtr("۲۰۲۶-۱۲-۲۲")}`,
  );
  assert.ok(rowTitle.startsWith("\u2067"));
  assert.ok(rowTitle.endsWith("\u2069"));
  assert.ok(
    rowTitle.includes("\u2066۲۰۲۶-۱۲-۲۲\u2069"),
    "numeric date must remain isolated LTR inside RTL row title",
  );
  assert.equal(core.sanitizeWidgetSize("wide"), "wide");
  assert.equal(core.sanitizeWidgetSize("invalid"), "medium");
});

test("multiline tooltip formatting isolates each occasion and calendar on its own line", () => {
  const lines = [
    core.bidiIsolateRtl("روز میلاد خورشید"),
    core.bidiIsolateRtl("جشن خرم روز"),
    core.bidiIsolateRtl(
      `امروز: سه‌شنبه، ۱ دی ۱۴۰۵ (${core.bidiIsolateLtr("1405/10/01")})`,
    ),
    core.bidiIsolateRtl(
      `سه‌شنبه، ۲۲ دسامبر ۲۰۲۶ (${core.bidiIsolateLtr("2026-12-22")})`,
    ),
  ];
  const tooltip = lines.join("\n");
  const split = tooltip.split("\n");
  assert.equal(split.length, 4);
  assert.ok(split[3].includes("\u20662026-12-22\u2069"));
  for (const line of split) {
    assert.ok(line.startsWith("\u2067") && line.endsWith("\u2069"));
  }
});

test("Auto (Match Calendar) numeral style formats each calendar in its native digits", () => {
  assert.equal(core.sanitizeNumeralStyle("calendar"), "calendar");
  const sample = new Date("2026-12-22T12:00:00Z");

  for (const language of ["en", "fa", "ar"]) {
    const p = core.getLocalizedDateEntry("persian", sample, language, 0, "calendar");
    const i = core.getLocalizedDateEntry("islamic", sample, language, 0, "calendar");
    const g = core.getLocalizedDateEntry("gregorian", sample, language, 0, "calendar");
    assert.match(p.numericFormatted, /[۰-۹]/, `persian digits expected for ${language}`);
    assert.match(i.numericFormatted, /[٠-٩]/, `eastern arabic digits expected for ${language}`);
    assert.match(g.numericFormatted, /^[0-9-]+$/, `latin digits expected for ${language}`);

    const month = core.generateMultiCalendarMonth("persian", 1405, 10, {
      secondaryCalendar: "gregorian",
      tertiaryCalendar: "islamic",
      language,
      numeralStyle: "calendar",
    });
    assert.match(month.days[0].persianNumeric, /[۰-۹]/);
    assert.match(month.days[0].gregorianNumeric, /^[0-9-]+$/);
    assert.match(month.days[0].islamicNumeric, /[٠-٩]/);
  }
});

test("buildCopyFormatVariants generates /, -, ., DD/MM/YYYY, MM/DD/YYYY (Gregorian), and full text", () => {
  const sample = new Date("2026-12-22T12:00:00Z");

  const persian = core.buildCopyFormatVariants("persian", sample, "fa", 0, "calendar");
  assert.deepEqual(
    persian.map((v) => v.id),
    ["slash", "dash", "dot", "dmy-slash", "full"],
  );
  assert.equal(persian.find((v) => v.id === "slash").value, "۱۴۰۵/۱۰/۰۱");
  assert.equal(persian.find((v) => v.id === "dash").value, "۱۴۰۵-۱۰-۰۱");
  assert.equal(persian.find((v) => v.id === "dot").value, "۱۴۰۵.۱۰.۰۱");
  assert.equal(persian.find((v) => v.id === "dmy-slash").value, "۰۱/۱۰/۱۴۰۵");

  const greg = core.buildCopyFormatVariants("gregorian", sample, "en", 0, "calendar");
  assert.deepEqual(
    greg.map((v) => v.id),
    ["slash", "dash", "dot", "dmy-slash", "mdy-slash", "full"],
  );
  assert.equal(greg.find((v) => v.id === "mdy-slash").value, "12/22/2026");

  const islamic = core.buildCopyFormatVariants("islamic", sample, "ar", 0, "calendar");
  assert.match(islamic.find((v) => v.id === "dash").value, /^[٠-٩-]+$/);
});

test("sanitizeWidgetClickAction defaults to calendar and validates options", () => {
  assert.equal(core.sanitizeWidgetClickAction(undefined), "calendar");
  assert.equal(core.sanitizeWidgetClickAction("calendar"), "calendar");
  assert.equal(core.sanitizeWidgetClickAction("today"), "today");
  assert.equal(core.sanitizeWidgetClickAction("copy"), "copy");
  assert.equal(core.sanitizeWidgetClickAction("bad"), "calendar");
});

test("getUiStrings includes localized occasions panel and copy feedback labels", () => {
  for (const lang of ["fa", "ar", "en"]) {
    const s = core.getUiStrings(lang);
    assert.ok(s.showInfoPanel && s.hideInfoPanel && s.copied);
  }
});
