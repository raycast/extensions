import { Clipboard, showHUD } from "@raycast/api";
import { expect, it, vi } from "vitest";
import copy from "../../src/copy-last-transcript";
import paste from "../../src/paste-last-transcript";
import { getLatestEntry } from "../../src/lib/history";

vi.mock("@raycast/api", () => ({
  Clipboard: { copy: vi.fn(), paste: vi.fn() },
  showHUD: vi.fn(),
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));
vi.mock("../../src/lib/history", () => ({ getLatestEntry: vi.fn() }));

it("leaves the clipboard and editor alone when the latest transcript is empty", async () => {
  const entries = ["", "Older text"].map((text) => ({
    text,
    isError: false,
  })) as NonNullable<ReturnType<typeof getLatestEntry>>[];
  vi.mocked(getLatestEntry).mockImplementation(
    (_dir, include) => entries.find((entry) => include?.(entry)) ?? null,
  );

  await copy();
  await paste();

  expect(Clipboard.copy).not.toHaveBeenCalled();
  expect(Clipboard.paste).not.toHaveBeenCalled();
  expect(showHUD).toHaveBeenCalledTimes(2);
  expect(showHUD).toHaveBeenLastCalledWith("The last transcript is empty");
});
