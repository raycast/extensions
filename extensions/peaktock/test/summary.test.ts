import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { updatedTooltip } from "../src/format";
import { localDateString, parseSummary } from "../src/summary";

const FIXTURES = join(__dirname, "..", "fixtures");
const TODAY = "2026-12-10";

function fixture(name: string): string {
  return readFileSync(join(FIXTURES, `${name}.json`), "utf8");
}

describe("parseSummary", () => {
  it("reads the normal fixture", () => {
    expect(parseSummary(fixture("normal"), TODAY)).toEqual({
      kind: "ok",
      summary: {
        schemaVersion: 1,
        date: "2026-12-10",
        timeZone: "Europe/Berlin",
        generatedAt: 1796909525000,
        wpm: 84,
        wordsTyped: 1248,
        accuracy: 96.4,
        wpmAvg7d: 79.2,
        wordsDailyAvg: 1020,
        accuracyAvg7d: 96.8,
      },
    });
  });

  it("keeps null baselines so the card can hide their trends", () => {
    const result = parseSummary(fixture("no-baselines"), TODAY);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.summary.wpmAvg7d).toBeNull();
    expect(result.summary.wordsDailyAvg).toBeNull();
    expect(result.summary.accuracyAvg7d).toBeNull();
  });

  it("keeps a single missing metric", () => {
    const result = parseSummary(fixture("missing-metric"), TODAY);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.summary.wpm).toBeNull();
  });

  it("accepts a valid zero accuracy", () => {
    const result = parseSummary(fixture("zero-accuracy"), TODAY);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.summary.accuracy).toBe(0);
  });

  it.each([
    ["malformed", "malformed"],
    ["malformed-fields", "malformed"],
    ["unknown-schema", "unknownSchema"],
    ["earlier-day", "notToday"],
    ["no-data", "noData"],
  ])("returns an empty state for the %s fixture", (name, reason) => {
    expect(parseSummary(fixture(name), TODAY)).toEqual({ kind: "empty", reason });
  });

  it("treats a snapshot dated after today as not today", () => {
    expect(parseSummary(fixture("normal"), "2026-12-09")).toEqual({ kind: "empty", reason: "notToday" });
  });

  it.each([
    ["empty text", ""],
    ["a JSON array", "[]"],
    ["a JSON string", '"today"'],
    ["null", "null"],
    ["no schema version", JSON.stringify({ date: TODAY })],
    ["a string schema version", JSON.stringify({ schemaVersion: "1" })],
  ])("returns malformed for %s", (_label, text) => {
    expect(parseSummary(text, TODAY)).toEqual({ kind: "empty", reason: "malformed" });
  });

  it.each([0, 2, 1.5, -1])("returns unknownSchema for schema version %s", (schemaVersion) => {
    const json = { ...JSON.parse(fixture("normal")), schemaVersion };
    expect(parseSummary(JSON.stringify(json), TODAY)).toEqual({ kind: "empty", reason: "unknownSchema" });
  });

  it.each([
    ["a bad date", { date: "10/12/2026" }],
    ["an unknown time zone", { timeZone: "Mars/Olympus" }],
    ["a missing time zone", { timeZone: undefined }],
    ["a missing timestamp", { generatedAt: undefined }],
    ["a missing metric key", { wordsTyped: undefined }],
    ["a negative metric", { wordsTyped: -1 }],
    ["accuracy above 100", { accuracy: 100.1 }],
    ["an accuracy baseline above 100", { accuracyAvg7d: 101 }],
    ["an impossible calendar date", { date: "2026-02-31" }],
    ["month 13", { date: "2026-13-01" }],
    ["a non-leap 29 February", { date: "2026-02-29" }],
    ["a UTC offset instead of a zone name", { timeZone: "+02:00" }],
    ["a negative UTC offset", { timeZone: "-05:00" }],
    ["a timestamp past the JavaScript Date range", { generatedAt: 8640000000000001 }],
    ["a zero timestamp", { generatedAt: 0 }],
    ["a fractional timestamp", { generatedAt: 1796909525000.5 }],
    ["a fractional WPM (Swift sends an Int)", { wpm: 84.5 }],
    ["a fractional word count (Swift sends an Int)", { wordsTyped: 1248.25 }],
  ])("returns malformed for %s", (_label, override) => {
    // JSON.stringify drops undefined values, which removes the key.
    const json = { ...JSON.parse(fixture("normal")), ...override };
    expect(parseSummary(JSON.stringify(json), TODAY)).toEqual({ kind: "empty", reason: "malformed" });
  });
});

describe("parseSummary edge values", () => {
  it("accepts a real leap day", () => {
    const json = { ...JSON.parse(fixture("normal")), date: "2028-02-29" };
    expect(parseSummary(JSON.stringify(json), "2028-02-29").kind).toBe("ok");
  });

  it.each(["UTC", "Etc/GMT+2", "America/Argentina/Buenos_Aires"])("accepts the IANA zone %s", (timeZone) => {
    const json = { ...JSON.parse(fixture("normal")), timeZone };
    expect(parseSummary(JSON.stringify(json), TODAY).kind).toBe("ok");
  });

  it.each([8640000000000000, 1796909525000, 1])(
    "accepts the timestamp %s and the tooltip can format it",
    (generatedAt) => {
      const json = { ...JSON.parse(fixture("normal")), generatedAt };
      const result = parseSummary(JSON.stringify(json), TODAY);
      expect(result.kind).toBe("ok");
      if (result.kind !== "ok") return;
      expect(result.summary.generatedAt).toBe(generatedAt);
      const { date, timeZone } = result.summary;
      expect(() => updatedTooltip(date, generatedAt, timeZone, "en-GB")).not.toThrow();
    },
  );

  it("rejects the first timestamp past the JavaScript Date range", () => {
    const tooLarge = { ...JSON.parse(fixture("normal")), generatedAt: 8640000000000001 };
    expect(parseSummary(JSON.stringify(tooLarge), TODAY)).toEqual({ kind: "empty", reason: "malformed" });
  });

  it.each(["0099-01-01", "0001-12-31", "0000-02-29"])("reads the early date %s as a real date, not 19xx", (date) => {
    const json = { ...JSON.parse(fixture("normal")), date };
    expect(parseSummary(JSON.stringify(json), date).kind).toBe("ok");
    expect(parseSummary(JSON.stringify(json), TODAY)).toEqual({ kind: "empty", reason: "notToday" });
  });

  it.each(["0099-02-29", "0100-02-29"])("rejects the impossible early date %s", (date) => {
    const json = { ...JSON.parse(fixture("normal")), date };
    expect(parseSummary(JSON.stringify(json), date)).toEqual({ kind: "empty", reason: "malformed" });
  });
});

describe("localDateString", () => {
  it("uses the given time zone", () => {
    const instant = new Date("2026-12-09T23:30:00Z");
    expect(localDateString(instant, "UTC")).toBe("2026-12-09");
    expect(localDateString(instant, "Europe/Berlin")).toBe("2026-12-10");
    expect(localDateString(instant, "America/Los_Angeles")).toBe("2026-12-09");
  });
});
