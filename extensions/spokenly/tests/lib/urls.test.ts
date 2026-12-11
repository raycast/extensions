import { describe, expect, it, vi } from "vitest";
import { closeMainWindow, getPreferenceValues, open } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import toggleDictation from "../../src/toggle-dictation";
import { loadModes } from "../../src/lib/modes";
import {
  legacyStartURL,
  recordingURL,
  replacementFormURL,
  startFromRaycast,
} from "../../src/lib/urls";

vi.mock("@raycast/api", () => ({
  closeMainWindow: vi.fn(),
  getPreferenceValues: vi.fn(),
  open: vi.fn(),
}));
vi.mock("@raycast/utils", () => ({
  runAppleScript: vi.fn(),
  showFailureToast: vi.fn(),
}));
vi.mock("../../src/lib/modes", () => ({ loadModes: vi.fn() }));
const { dispatch } = vi.hoisted(() => ({
  dispatch: vi.fn(
    (_command: string, _arguments: string[], done: (error: null) => void) =>
      done(null),
  ),
}));
vi.mock("node:child_process", () => ({ execFile: dispatch }));

describe("Spokenly deep links", () => {
  it("toggles without requiring an initialized preference file", () => {
    expect(recordingURL("toggle")).toBe("spokenly://toggle");
  });

  it("starts or switches a mode using the documented query parameter", () => {
    const id = "mode 4&5";
    for (const action of ["start", "switch"] as const) {
      const url = new URL(recordingURL(action, id));
      expect(url.host).toBe(action);
      expect(url.searchParams.get("mode_id")).toBe(id);
    }
    expect(legacyStartURL("quick-1")).toBe(
      "spokenly://start?prompt_id=quick-1",
    );
  });

  it("closes Raycast before dispatching a recording link", async () => {
    await startFromRaycast(recordingURL("start", "mode-id"));
    expect(dispatch).toHaveBeenCalledWith(
      "/usr/bin/open",
      ["-g", "-b", "app.spokenly", "spokenly://start?mode_id=mode-id"],
      expect.any(Function),
    );
    expect(open).not.toHaveBeenCalled();
    expect(vi.mocked(closeMainWindow).mock.invocationCallOrder[0]).toBeLessThan(
      dispatch.mock.invocationCallOrder[0],
    );
  });

  it("keeps special characters inside the replacement form fields", () => {
    const url = new URL(replacementFormURL("a & b", "c+d"));
    expect(url.pathname).toBe("/add");
    expect(url.search).toContain("a%20%26%20b");
    expect([...url.searchParams.entries()]).toEqual([
      ["from", "a & b"],
      ["to", "c+d"],
    ]);
  });

  it("uses the toggle link if replaying the shortcut fails", async () => {
    vi.mocked(getPreferenceValues).mockReturnValue({
      useShortcutFallback: true,
    });
    vi.mocked(loadModes).mockResolvedValue([
      {
        id: "main",
        name: "Default",
        main: true,
        legacy: false,
        triggers: [],
        usesAI: false,
        sendsAfterPaste: false,
        shortcut: { keyCode: 15, rawFlags: 1310720 },
      },
    ]);
    vi.mocked(runAppleScript).mockRejectedValueOnce(
      new Error("System Events access was denied"),
    );
    await toggleDictation();
    expect(runAppleScript).toHaveBeenCalled();
    expect(dispatch).toHaveBeenLastCalledWith(
      "/usr/bin/open",
      ["-g", "-b", "app.spokenly", "spokenly://toggle"],
      expect.any(Function),
    );
  });
});
