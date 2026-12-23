import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserExtension, environment } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { buildBrowserScript, getActiveBrowserTab, parseAppleScriptTab } from "../src/lib/browser";

const DELIMITER = "|||LENS_TAB_DELIM|||";
const mockedRunAppleScript = vi.mocked(runAppleScript);
const mockedCanAccess = vi.mocked(environment.canAccess);
const mockedGetTabs = vi.mocked(BrowserExtension.getTabs);

beforeEach(() => {
  vi.resetAllMocks();
  mockedCanAccess.mockReturnValue(true);
});

describe("buildBrowserScript", () => {
  it("builds Safari-family scripts", () => {
    expect(buildBrowserScript("Safari")).toContain('tell application "Safari"');
    expect(buildBrowserScript("Orion")).toContain("URL of current tab of front window");
  });

  it("builds Chromium-family scripts", () => {
    expect(buildBrowserScript("Google Chrome")).toContain("URL of active tab of front window");
    expect(buildBrowserScript("Arc")).toContain('tell application "Arc"');
  });

  it("returns null for unsupported apps", () => {
    expect(buildBrowserScript("Notes")).toBeNull();
  });
});

describe("parseAppleScriptTab", () => {
  it("splits and trims the AppleScript output", () => {
    expect(parseAppleScriptTab("Safari", ` https://example.com/path ${DELIMITER} My Tab `)).toEqual({
      browserName: "Safari",
      url: "https://example.com/path",
      title: "My Tab",
    });
  });
});

describe("getActiveBrowserTab", () => {
  it("reads the frontmost Safari tab via AppleScript", async () => {
    mockedRunAppleScript
      .mockResolvedValueOnce("Safari\n")
      .mockResolvedValueOnce(`https://example.com/path ${DELIMITER} Example Title`);

    await expect(getActiveBrowserTab()).resolves.toEqual({
      browserName: "Safari",
      url: "https://example.com/path",
      title: "Example Title",
    });
    expect(mockedRunAppleScript).toHaveBeenNthCalledWith(1, expect.stringContaining("System Events"));
    expect(mockedRunAppleScript).toHaveBeenNthCalledWith(2, expect.stringContaining('tell application "Safari"'));
  });

  it("falls back to the Browser Extension for unsupported browsers", async () => {
    mockedRunAppleScript.mockResolvedValueOnce("Firefox");
    mockedGetTabs.mockResolvedValue([
      { id: 1, active: false, url: "https://background.example/" },
      { id: 2, active: true, url: " https://firefox.example/ ", title: " Firefox Tab " },
    ]);

    await expect(getActiveBrowserTab()).resolves.toEqual({
      browserName: "Firefox",
      url: "https://firefox.example/",
      title: "Firefox Tab",
    });
    expect(mockedCanAccess).toHaveBeenCalledWith(BrowserExtension);
  });

  it("refuses to guess when multiple windows each have an active tab", async () => {
    mockedRunAppleScript.mockResolvedValueOnce("Firefox");
    mockedGetTabs.mockResolvedValue([
      { id: 1, active: true, url: "https://background.example/", title: "Background Window Tab" },
      { id: 2, active: true, url: "https://focused.example/", title: "Focused Window Tab" },
    ]);

    await expect(getActiveBrowserTab()).rejects.toThrow(/multiple.*windows/i);
  });

  it("throws UNSUPPORTED_BROWSER when the fallback finds no tab", async () => {
    mockedRunAppleScript.mockResolvedValueOnce("Notes");
    mockedGetTabs.mockResolvedValue([]);

    await expect(getActiveBrowserTab()).rejects.toThrow("UNSUPPORTED_BROWSER:Notes");
  });

  it("skips the fallback when the Browser Extension is unavailable", async () => {
    mockedRunAppleScript.mockResolvedValueOnce("Firefox");
    mockedCanAccess.mockReturnValue(false);

    await expect(getActiveBrowserTab()).rejects.toThrow("UNSUPPORTED_BROWSER:Firefox");
    expect(mockedGetTabs).not.toHaveBeenCalled();
  });
});
