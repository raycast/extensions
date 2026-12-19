import { describe, expect, it } from "vitest";
import { parseControlPreferences } from "../src/lib/preferences";

describe("parseControlPreferences", () => {
  it("uses safe defaults", () => {
    expect(parseControlPreferences({ host: "192.168.1.32" })).toEqual({
      host: "192.168.1.32",
      port: 23,
      timeoutMs: 1500,
      maxSetVolume: 25,
    });
  });

  it("parses numeric text preferences", () => {
    expect(
      parseControlPreferences({
        host: "denon.local",
        port: "2323",
        timeoutMs: "2000",
        maxSetVolume: "30",
      }),
    ).toEqual({
      host: "denon.local",
      port: 2323,
      timeoutMs: 2000,
      maxSetVolume: 30,
    });
  });

  it("rejects a blank host", () => {
    expect(() => parseControlPreferences({ host: " " })).toThrow(
      "Set the Denon CEOL receiver host in Raycast preferences",
    );
  });

  it("rejects invalid port values", () => {
    expect(() =>
      parseControlPreferences({ host: "192.168.1.32", port: "abc" }),
    ).toThrow("Port must be a decimal whole number");
  });

  it("rejects non-decimal numeric port values", () => {
    expect(() =>
      parseControlPreferences({ host: "192.168.1.32", port: "0x17" }),
    ).toThrow("Port must be a decimal whole number");
  });

  it("rejects scientific notation for numeric preferences", () => {
    expect(() =>
      parseControlPreferences({ host: "192.168.1.32", timeoutMs: "1e3" }),
    ).toThrow("Timeout must be a decimal whole number");
  });

  it("rejects invalid maximum volume values", () => {
    expect(() =>
      parseControlPreferences({ host: "192.168.1.32", maxSetVolume: "61" }),
    ).toThrow("Maximum Volume must be between 0 and 60");
  });
});
