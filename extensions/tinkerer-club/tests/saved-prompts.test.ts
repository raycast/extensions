import { afterEach, expect, it, vi } from "vitest";
import { Clipboard } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { TinkererApiClient } from "../src/api/client";
import { copyPrompt, savedTitles } from "../src/widgets/saved-prompts";

vi.mock("@raycast/api", () => ({
  Clipboard: { copy: vi.fn() },
  getPreferenceValues: () => ({ baseUrl: "https://club.example", authorizationValue: "test-key", demoMode: false }),
  Toast: { Style: { Success: "success", Failure: "failure" } },
  showToast: vi.fn(),
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

const origin = "https://club.example";
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("requests saved titles and copies the selected prompt's full text on demand", async () => {
  const call = vi.spyOn(TinkererApiClient.prototype, "call");
  call.mockResolvedValueOnce({
    data: {
      prompts: [
        { id: "p1", title: "First" },
        { id: "p2", title: "Second", contentPreview: "Short" },
      ],
    },
  });
  const rows = await savedTitles(origin, "test-key");
  expect(rows.map(({ id, title }) => [id, title])).toEqual([
    ["p1", "First"],
    ["p2", "Second"],
  ]);
  expect(call).toHaveBeenCalledWith(
    { path: "prompt.list", type: "query" },
    { view: "SAVED", sort: "NEWEST", page: 1, limit: 12 },
  );
  call.mockResolvedValueOnce({
    data: { prompt: { id: "p2", contentPreview: "Short", content: "The complete prompt." } },
  });
  await copyPrompt(origin, "test-key", rows[1]!.id);
  expect(call).toHaveBeenLastCalledWith({ path: "prompt.byId", type: "query" }, { id: "p2" }, undefined);
  expect(Clipboard.copy).toHaveBeenCalledExactlyOnceWith("The complete prompt.");
});

it("keeps the clipboard untouched when only preview text is available", async () => {
  vi.spyOn(TinkererApiClient.prototype, "call").mockResolvedValue({
    data: { prompt: { id: "p2", contentPreview: "Preview only" } },
  });
  await copyPrompt(origin, "test-key", "p2");
  expect(Clipboard.copy).not.toHaveBeenCalled();
  expect(showFailureToast).toHaveBeenCalledWith(
    expect.objectContaining({ message: "The club did not return full prompt text." }),
    { title: "Could not copy the full prompt" },
  );
});

it("reports the original request error and leaves the clipboard untouched", async () => {
  const error = new Error("Request timed out");
  vi.spyOn(TinkererApiClient.prototype, "call").mockRejectedValue(error);
  await copyPrompt(origin, "test-key", "p2");
  expect(Clipboard.copy).not.toHaveBeenCalled();
  expect(showFailureToast).toHaveBeenCalledWith(error, { title: "Could not copy the full prompt" });
});
