import { describe, expect, it } from "vitest";
import {
  createAppleScript,
  createCardKey,
  createExpiryDate,
  escapeAppleScriptString,
  supportsFillCheckout,
} from "@src/lib/checkout";

describe("createExpiryDate", () => {
  it.each([
    [0, "01/27"],
    [1, "02/27"],
    [2, "03/27"],
    [3, "04/27"],
    [4, "05/27"],
    [5, "06/27"],
    [6, "07/27"],
    [7, "08/27"],
    [8, "09/27"],
    [9, "10/27"],
    [10, "11/27"],
    [11, "12/27"],
  ])("month index %i of 2026 -> %s", (monthIndex, expected) => {
    expect(createExpiryDate(new Date(2026, monthIndex, 15))).toBe(expected);
  });

  it("handles the first and last day of the year", () => {
    expect(createExpiryDate(new Date(2026, 0, 1, 0, 0, 0))).toBe("01/27");
    expect(createExpiryDate(new Date(2026, 11, 31, 23, 59, 59))).toBe("12/27");
  });

  it("rolls the two-digit year over at the century", () => {
    expect(createExpiryDate(new Date(2099, 5, 1))).toBe("06/00");
    expect(createExpiryDate(new Date(2109, 5, 1))).toBe("06/10");
  });

  it("is always MM/YY", () => {
    expect(createExpiryDate()).toMatch(/^(0[1-9]|1[0-2])\/\d{2}$/);
  });
});

describe("escapeAppleScriptString", () => {
  it("leaves plain values untouched", () => {
    expect(escapeAppleScriptString("4242 4242 4242 4242")).toBe("4242 4242 4242 4242");
  });

  it("escapes quotes and backslashes", () => {
    expect(escapeAppleScriptString('a"b\\c')).toBe('a\\"b\\\\c');
  });

  it("removes control characters", () => {
    expect(escapeAppleScriptString("12\n34\r\t5")).toBe("12345");
  });

  it("cannot break out of the string literal", () => {
    const script = createAppleScript({ number: '" & (do shell script "rm -rf ~") & "', cvc: 123 });
    expect(script).not.toMatch(/[^\\]" & \(do shell script/);
    expect(script).toContain('keystroke "\\" & (do shell script \\"rm -rf ~\\") & \\""');
  });
});

describe("createAppleScript", () => {
  it("types number, expiry, CVC and ZIP separated by Tab", () => {
    const script = createAppleScript({ number: "4242 4242 4242 4242", cvc: 123 }, { now: new Date(2026, 0, 10) });
    expect(script).toBe(
      [
        'tell application "System Events"',
        '        keystroke "4242 4242 4242 4242"',
        "        key code 48",
        '        keystroke "01/27"',
        "        key code 48",
        '        keystroke "123"',
        "        key code 48",
        "        key code 48",
        '        keystroke "12345"',
        "end tell",
      ].join("\n"),
    );
  });

  it("uses a custom ZIP", () => {
    expect(createAppleScript({ number: "1", cvc: 1 }, { zip: "SW1A 1AA" })).toContain('keystroke "SW1A 1AA"');
  });
});

describe("createCardKey", () => {
  it("combines name and number", () => {
    expect(createCardKey({ name: "Visa", number: "4242 4242 4242 4242" })).toBe("Visa:4242 4242 4242 4242");
  });
});

describe("supportsFillCheckout", () => {
  it("is macOS only", () => {
    expect(supportsFillCheckout("darwin")).toBe(true);
    expect(supportsFillCheckout("win32")).toBe(false);
    expect(supportsFillCheckout("linux")).toBe(false);
  });
});
