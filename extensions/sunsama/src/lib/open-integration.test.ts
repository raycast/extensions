import { beforeEach, describe, expect, it, vi } from "vitest";
import { openIntegration } from "./open-integration";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  showFailureToast: vi.fn(),
}));

vi.mock("@raycast/utils", () => ({ showFailureToast: mocks.showFailureToast }));
vi.mock("@raycast/api", () => ({
  Toast: { Style: {} },
  showToast: vi.fn(),
  open: mocks.open,
  getApplications: async () => [{ name: "Trello" }, { name: "Todoist" }],
}));

beforeEach(() => {
  mocks.open.mockReset();
  mocks.showFailureToast.mockReset();
});

describe("openIntegration", () => {
  it.each([
    [
      "https://trello.com/c/abc/1-card",
      "trello",
      "trello://trello.com/c/abc/1-card",
    ],
    [
      "https://app.todoist.com/app/task/buy-milk-6gwW",
      "todoist",
      "todoist://task?id=6gwW",
    ],
    [
      "https://app.todoist.com/app/task/über-milch-6gwW",
      "todoist",
      "todoist://task?id=6gwW",
    ],
    [
      "https://todoist.com/app/task/6gwW?x=1",
      "todoist",
      "todoist://task?id=6gwW",
    ],
    [
      "https://github.com/a/b/issues/1",
      "github",
      "https://github.com/a/b/issues/1",
    ],
    ["https://example.com/c/abc", "trello", "https://example.com/c/abc"],
    [
      "https://example.com/todoist.com/task/1",
      "todoist",
      "https://example.com/todoist.com/task/1",
    ],
  ])("opens %s from %s", async (address, service, target) => {
    await openIntegration(address, service);
    expect(mocks.open).toHaveBeenCalledExactlyOnceWith(target);
  });

  it.each([
    ["file:///C:/Windows/System32/calc.exe", "website"],
    ["ms-settings:", "trello"],
    ["not a link", undefined],
  ])("refuses %s", async (address, service) => {
    await openIntegration(address, service);
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.showFailureToast).toHaveBeenCalledOnce();
  });
});
