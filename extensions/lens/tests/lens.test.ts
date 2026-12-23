import { beforeEach, describe, expect, it, vi } from "vitest";
import { getApplications, open, showHUD, showToast, Toast } from "@raycast/api";
import { openLens, sendToLens } from "../src/lib/lens";

const mockedGetApplications = vi.mocked(getApplications);
const mockedOpen = vi.mocked(open);
const mockedShowHUD = vi.mocked(showHUD);
const mockedShowToast = vi.mocked(showToast);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("sendToLens", () => {
  it("rejects invalid URLs", async () => {
    expect(await sendToLens("not a url")).toBe(false);

    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "Invalid URL",
      message: "Expected an http:// or https:// link.",
    });
    expect(mockedGetApplications).not.toHaveBeenCalled();
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it("reports when Lens for Mac is not installed", async () => {
    mockedGetApplications.mockResolvedValue([
      { bundleId: "com.other.app", name: "Other", path: "/Applications/Other.app" },
    ]);

    expect(await sendToLens("https://example.com/", "Example")).toBe(false);

    expect(mockedShowToast).toHaveBeenCalledWith({
      style: Toast.Style.Failure,
      title: "Lens for Mac not found",
      message: "Install Lens from the Mac App Store to send links to your phone.",
    });
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it("opens the Lens handoff URL with the percent-encoded title", async () => {
    mockedGetApplications.mockResolvedValue([
      { bundleId: "com.angelakismax.browser", name: "Lens", path: "/Applications/Lens.app" },
    ]);

    await sendToLens("https://example.com/", "Hello World");

    expect(mockedOpen).toHaveBeenCalledWith("sendtolens://send?url=https%3A%2F%2Fexample.com%2F&title=Hello%20World");
    expect(mockedShowHUD).toHaveBeenCalledWith("Sent to Lens: Hello World");
  });

  it("skips the HUD when requested", async () => {
    mockedGetApplications.mockResolvedValue([
      { bundleId: "com.angelakismax.browser", name: "Lens", path: "/Applications/Lens.app" },
    ]);

    const sent = await sendToLens("https://example.com/", "Example", { showHud: false });

    expect(sent).toBe(true);
    expect(mockedOpen).toHaveBeenCalledWith("sendtolens://send?url=https%3A%2F%2Fexample.com%2F&title=Example");
    expect(mockedShowHUD).not.toHaveBeenCalled();
  });

  it("falls back to the hostname for the HUD label", async () => {
    mockedGetApplications.mockResolvedValue([
      { bundleId: "com.angelakismax.browser", name: "Lens", path: "/Applications/Lens.app" },
    ]);

    await sendToLens("https://example.com/path");

    expect(mockedOpen).toHaveBeenCalledWith("sendtolens://send?url=https%3A%2F%2Fexample.com%2Fpath");
    expect(mockedShowHUD).toHaveBeenCalledWith("Sent to Lens: example.com");
  });

  it("caps long HUD labels", async () => {
    mockedGetApplications.mockResolvedValue([
      { bundleId: "com.angelakismax.browser", name: "Lens", path: "/Applications/Lens.app" },
    ]);

    const sent = await sendToLens("https://example.com/", "A".repeat(80));

    expect(sent).toBe(true);
    expect(mockedShowHUD).toHaveBeenCalledWith(`Sent to Lens: ${"A".repeat(47)}…`);
  });

  it("opens the Lens app", async () => {
    mockedGetApplications.mockResolvedValue([
      { bundleId: "com.angelakismax.browser", name: "Lens", path: "/Applications/Lens.app" },
    ]);

    await openLens();

    expect(mockedOpen).toHaveBeenCalledWith("/Applications/Lens.app");
  });
});
