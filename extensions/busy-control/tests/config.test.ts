import { describe, expect, it } from "vitest";
import { parseAddress, toClientConfig } from "../src/preferences/config";

describe("parseAddress", () => {
  it.each([
    ["busybar.local", "http://busybar.local"],
    ["  busybar.local  ", "http://busybar.local"],
    ["http://busybar.local/", "http://busybar.local"],
    ["http://busybar.local/api/", "http://busybar.local"],
    ["192.0.2.10:8080", "http://192.0.2.10:8080"],
    ["busybar.local:8080", "http://busybar.local:8080"],
  ])("accepts %j", (input, expected) => {
    expect(parseAddress(input)).toBe(expected);
  });

  it.each([
    [undefined, /Enter the address/],
    ["   ", /Enter the address/],
    ["https://busybar.local", /not https/],
    ["ftp://busybar.local", /must be/],
    ["user:Secret123@busybar.local", /Password preference/],
    ["busybar.local/settings", /without a path/],
    ["not a host", /not valid/],
  ])("rejects %j", (input, message) => {
    expect(() => parseAddress(input)).toThrow(message);
  });
});

describe("toClientConfig", () => {
  it("uses the default timeout for a value that is not valid", () => {
    expect(toClientConfig({ host: "busybar.local", timeout: "x" })).toEqual({
      baseUrl: "http://busybar.local",
      password: undefined,
      timeoutMs: 5000,
    });
  });

  it("trims pasted whitespace without changing the password itself", () => {
    const config = toClientConfig({ host: "busybar.local", password: "  Test123\r\n" });
    expect(config.password).toBe("Test123");
  });

  it.each([
    ["abc", /4 to 32/],
    ["bad pass!", /unsupported characters/],
  ] as const)("identifies a password error without repeating the input", (password, message) => {
    const load = () => toClientConfig({ host: "busybar.local", password });
    expect(load).toThrow(
      expect.objectContaining({
        title: "Check Device Password",
        needsPreferences: true,
        message: expect.stringMatching(message),
      }),
    );
    expect(load).not.toThrow(password);
  });
});
