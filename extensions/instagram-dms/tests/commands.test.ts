import { beforeEach, expect, it, vi } from "vitest";
import { showFailureToast } from "@raycast/utils";
import {
  LocalStorage,
  closeMainWindow,
  getPreferenceValues,
  open,
  showToast,
} from "./raycast-api";
import chat from "../src/open-chat";
import inbox from "../src/open-instagram-dms";
import explore from "../src/open-instagram-explore";
import reels from "../src/open-instagram-reels";

vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  getPreferenceValues.mockReturnValue({});
  LocalStorage.allItems.mockResolvedValue({});
});

function run(query: string) {
  return chat({ arguments: { query } } as Parameters<typeof chat>[0]);
}

it.each([
  [inbox, "direct/inbox"],
  [explore, "explore"],
  [reels, "reels"],
] as const)(
  "opens %s in the default browser without adding a recent",
  async (command, path) => {
    await command();
    expect(open).toHaveBeenCalledWith(
      `https://www.instagram.com/${path}/`,
      undefined,
    );
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
    expect(closeMainWindow).toHaveBeenCalledOnce();
  },
);

it("opens a saved chat in the chosen browser and records only its target", async () => {
  const browser = {
    name: "Example browser",
    path: "/Applications/Example.app",
  };
  getPreferenceValues.mockReturnValue({ browser });
  LocalStorage.allItems.mockResolvedValue({
    "binding:book club": JSON.stringify({
      kind: "group",
      target: "12345678",
      pinned: true,
    }),
  });
  await run("Book Club");
  expect(open).toHaveBeenCalledWith(
    "https://www.instagram.com/direct/t/12345678/",
    browser,
  );
  expect(LocalStorage.setItem).toHaveBeenCalledWith(
    "recent:group:12345678",
    expect.any(Number),
  );
  expect(closeMainWindow).toHaveBeenCalledOnce();
});

it("rejects unrelated links without opening anything", async () => {
  await run("https://example.org/test");
  expect(open).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledOnce();
});

it("never falls back to a different DM when nickname lookup fails", async () => {
  LocalStorage.allItems.mockRejectedValueOnce(new Error("Unavailable"));
  await run("friends");
  expect(open).not.toHaveBeenCalled();
  expect(showFailureToast).toHaveBeenCalledOnce();
});

it("keeps a failed launch out of recents", async () => {
  open.mockRejectedValueOnce(new Error("Unavailable"));
  await run("@demo.user");
  expect(showFailureToast).toHaveBeenCalledOnce();
  expect(closeMainWindow).not.toHaveBeenCalled();
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
});
