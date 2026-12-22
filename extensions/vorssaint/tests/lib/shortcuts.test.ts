import { describe, expect, it } from "vitest";
import {
  formatShortcut,
  keystrokeScript,
  parseShortcut,
} from "../../src/lib/shortcuts";

describe("parseShortcut", () => {
  it("reads modifiers and key code", () => {
    expect(parseShortcut("control+option+command:40")).toEqual({
      keyCode: 40,
      modifiers: ["control", "option", "command"],
    });
  });

  it("puts modifiers in macOS order whatever the stored order", () => {
    expect(parseShortcut("command+shift+control:9")?.modifiers).toEqual([
      "control",
      "shift",
      "command",
    ]);
  });

  it("accepts a key with no modifiers", () => {
    expect(parseShortcut(":120")).toEqual({ keyCode: 120, modifiers: [] });
  });

  it.each([
    undefined,
    "",
    "none",
    "control+option",
    "control+hyper:40",
    "control:abc",
    "control:-1",
    "control:999",
    "control:4 0",
    'control:40" & (do shell script "id") & "',
  ])("rejects %j", (raw) => {
    expect(parseShortcut(raw)).toBeUndefined();
  });
});

describe("formatShortcut", () => {
  it("shows symbols followed by the key", () => {
    expect(
      formatShortcut({ keyCode: 40, modifiers: ["control", "option", "command"] }),
    ).toBe("⌃⌥⌘K");
    expect(formatShortcut({ keyCode: 49, modifiers: ["option"] })).toBe("⌥Space");
  });

  it("names an unknown key by its code", () => {
    expect(formatShortcut({ keyCode: 110, modifiers: ["command"] })).toBe(
      "⌘Key 110",
    );
  });
});

describe("keystrokeScript", () => {
  it("presses the key with its modifiers", () => {
    expect(
      keystrokeScript({ keyCode: 40, modifiers: ["control", "option", "command"] }),
    ).toBe(
      'tell application "System Events" to key code 40 using {control down, option down, command down}',
    );
  });

  it("leaves out the modifier list when there is none", () => {
    expect(keystrokeScript({ keyCode: 120, modifiers: [] })).toBe(
      'tell application "System Events" to key code 120',
    );
  });
});
