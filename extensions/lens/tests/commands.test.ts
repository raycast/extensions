import { beforeEach, describe, expect, it, vi } from "vitest";
import { Clipboard, getSelectedText, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getActiveBrowserTab } from "../src/lib/browser";
import { sendToLens } from "../src/lib/lens";
import sendActiveTab from "../src/send-active-tab";
import sendSelectedLink from "../src/send-selected-link";

vi.mock("../src/lib/browser", () => ({ getActiveBrowserTab: vi.fn() }));
vi.mock("../src/lib/lens", () => ({ sendToLens: vi.fn() }));

const mockedClipboardReadText = vi.mocked(Clipboard.readText);
const mockedGetSelectedText = vi.mocked(getSelectedText);
const mockedShowToast = vi.mocked(showToast);
const mockedGetActiveBrowserTab = vi.mocked(getActiveBrowserTab);
const mockedSendToLens = vi.mocked(sendToLens);
const mockedShowFailureToast = vi.mocked(showFailureToast);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("send-selected-link command", () => {
  it("sends the URL found in the selected text", async () => {
    mockedGetSelectedText.mockResolvedValue("Look at https://selected.example/page, thanks");

    await sendSelectedLink();

    expect(mockedSendToLens).toHaveBeenCalledWith("https://selected.example/page");
    expect(mockedClipboardReadText).not.toHaveBeenCalled();
  });

  it("reports send failures instead of throwing", async () => {
    mockedGetSelectedText.mockResolvedValue("Look at https://selected.example/page, thanks");
    mockedSendToLens.mockRejectedValue(new Error("Lens is not installed"));

    await expect(sendSelectedLink()).resolves.toBeUndefined();

    expect(mockedShowFailureToast).toHaveBeenCalledWith(expect.any(Error), { title: "Could not send to Lens" });
  });

  it("fails when the selection has no URL instead of sending the clipboard", async () => {
    mockedGetSelectedText.mockResolvedValue("no link here");
    mockedClipboardReadText.mockResolvedValue("Copied https://clip.example/,");

    await sendSelectedLink();

    expect(mockedClipboardReadText).not.toHaveBeenCalled();
    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "No URL in selection",
      message: "Select text containing an http:// or https:// link and try again.",
    });
    expect(mockedSendToLens).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard when selected text cannot be read", async () => {
    mockedGetSelectedText.mockRejectedValue(new Error("no selection"));
    mockedClipboardReadText.mockResolvedValue("https://clip.example/fallback");

    await sendSelectedLink();

    expect(mockedSendToLens).toHaveBeenCalledWith("https://clip.example/fallback");
  });

  it("falls back to the clipboard when the selection is empty", async () => {
    mockedGetSelectedText.mockResolvedValue("   ");
    mockedClipboardReadText.mockResolvedValue("Copied https://clip.example/,");

    await sendSelectedLink();

    expect(mockedSendToLens).toHaveBeenCalledWith("https://clip.example/");
  });

  it("fails when neither the selection nor the clipboard has a URL", async () => {
    mockedGetSelectedText.mockResolvedValue("");
    mockedClipboardReadText.mockResolvedValue("plain text only");

    await sendSelectedLink();

    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "No URL found",
      message: "Copy a link to your clipboard or select one and try again.",
    });
    expect(mockedSendToLens).not.toHaveBeenCalled();
  });

  it("handles a non-text clipboard safely", async () => {
    mockedGetSelectedText.mockRejectedValue(new Error("no selection"));
    mockedClipboardReadText.mockResolvedValue(undefined as never);

    await sendSelectedLink();

    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "No URL found",
      message: "Copy a link to your clipboard or select one and try again.",
    });
    expect(mockedSendToLens).not.toHaveBeenCalled();
  });
});

describe("send-active-tab command", () => {
  it("sends the active browser tab", async () => {
    mockedGetActiveBrowserTab.mockResolvedValue({
      browserName: "Safari",
      url: "https://tab.example/",
      title: "Tab Title",
    });

    await sendActiveTab();

    expect(mockedSendToLens).toHaveBeenCalledWith("https://tab.example/", "Tab Title");
  });

  it("fails when the active tab has no URL", async () => {
    mockedGetActiveBrowserTab.mockResolvedValue({ browserName: "Safari", url: "", title: "" });

    await sendActiveTab();

    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "No active tab URL",
      message: "Could not read a URL from Safari.",
    });
    expect(mockedSendToLens).not.toHaveBeenCalled();
  });

  it("reports unsupported frontmost browsers", async () => {
    mockedGetActiveBrowserTab.mockRejectedValue(new Error("UNSUPPORTED_BROWSER:Notes"));

    await sendActiveTab();

    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "Unsupported frontmost browser",
      message: "Notes isn't supported yet. Install Raycast Browser Extension or use Send Selected Link.",
    });
    expect(mockedSendToLens).not.toHaveBeenCalled();
  });

  it("reports unexpected errors", async () => {
    mockedGetActiveBrowserTab.mockRejectedValue(new Error("boom"));

    await sendActiveTab();

    expect(mockedShowFailureToast).toHaveBeenCalledWith(expect.any(Error), { title: "Could not read active tab" });
  });
});
