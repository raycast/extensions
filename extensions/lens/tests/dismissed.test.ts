import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStorage } from "@raycast/api";
import {
  DismissedLinks,
  resolveDismissalPreferences,
  resolveSendBackAction,
  splitSentLinks,
} from "../src/lib/dismissed";

const mockedGetItem = vi.mocked(LocalStorage.getItem);
const mockedSetItem = vi.mocked(LocalStorage.setItem);

function useMemoryStorage(initial: string | undefined = undefined) {
  let stored = initial;
  mockedGetItem.mockImplementation(async () => stored);
  mockedSetItem.mockImplementation(async (_key, value) => {
    if (typeof value === "string") {
      stored = value;
    }
  });
  return () => stored;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("DismissedLinks", () => {
  it("loads stored ID strings and ignores malformed values", async () => {
    useMemoryStorage(JSON.stringify(["first", 2, null, "second"]));

    await expect(new DismissedLinks().load()).resolves.toEqual(["first", "second"]);
  });

  it("falls back to an empty list when storage is corrupted", async () => {
    useMemoryStorage("{not json");

    await expect(new DismissedLinks().load()).resolves.toEqual([]);
  });

  it("persists dismiss, undo, and restore immediately", async () => {
    const getStored = useMemoryStorage(JSON.stringify(["old"]));
    const dismissals = new DismissedLinks();
    await dismissals.load();

    await expect(dismissals.dismiss("new")).resolves.toEqual(["old", "new"]);
    expect(getStored()).toBe(JSON.stringify(["old", "new"]));
    expect(mockedSetItem).toHaveBeenCalledTimes(1);

    await expect(dismissals.dismiss("new")).resolves.toEqual(["old", "new"]);
    expect(mockedSetItem).toHaveBeenCalledTimes(1);

    await expect(dismissals.undo("new")).resolves.toEqual(["old"]);
    expect(getStored()).toBe(JSON.stringify(["old"]));

    await expect(dismissals.restore()).resolves.toEqual([]);
    expect(getStored()).toBe("[]");
  });

  it("undoes against current storage so an older instance preserves newer dismissals", async () => {
    const getStored = useMemoryStorage(JSON.stringify(["first"]));
    const older = new DismissedLinks();
    await older.load();
    const newer = new DismissedLinks();
    await newer.load();

    await newer.dismiss("second");
    expect(getStored()).toBe(JSON.stringify(["first", "second"]));

    await expect(older.undo("first")).resolves.toEqual(["second"]);
    expect(getStored()).toBe(JSON.stringify(["second"]));
  });

  it("dismisses against current storage so an older instance preserves newer dismissals", async () => {
    const getStored = useMemoryStorage(JSON.stringify(["first"]));
    const older = new DismissedLinks();
    await older.load();
    const newer = new DismissedLinks();
    await newer.load();

    await newer.dismiss("second");
    await expect(older.dismiss("third")).resolves.toEqual(["first", "second", "third"]);
    expect(getStored()).toBe(JSON.stringify(["first", "second", "third"]));
  });

  it("serializes concurrent dismissals from one instance", async () => {
    const getStored = useMemoryStorage();
    const dismissals = new DismissedLinks();

    await Promise.all([dismissals.dismiss("first"), dismissals.dismiss("second")]);
    expect(getStored()).toBe(JSON.stringify(["first", "second"]));
  });
});

describe("splitSentLinks", () => {
  it("computes the hidden count without counting stale dismissed IDs", () => {
    const sent = [{ id: "first" }, { id: "second" }];

    expect(splitSentLinks(sent, ["second", "stale"])).toEqual({
      visible: [{ id: "first" }],
      hiddenCount: 1,
    });
    expect(splitSentLinks(sent, ["stale"])).toEqual({
      visible: sent,
      hiddenCount: 0,
    });
  });
});

describe("resolveSendBackAction", () => {
  it("shows the HUD and does not dismiss when the preference is off", () => {
    const dismissLink = vi.fn();

    expect(resolveSendBackAction(false, "id", dismissLink)).toEqual({ showHud: true });
    expect(dismissLink).not.toHaveBeenCalled();
  });

  it("suppresses the HUD and dismisses after sending when the preference is on", async () => {
    const dismissLink = vi.fn().mockResolvedValue(undefined);
    const action = resolveSendBackAction(true, "id", dismissLink);

    expect(action.showHud).toBe(false);
    await action.onSent?.();
    expect(dismissLink).toHaveBeenCalledWith("id", "Sent back and dismissed");
  });
});

describe("resolveDismissalPreferences", () => {
  it("uses the extension defaults and respects explicit values", () => {
    expect(resolveDismissalPreferences({})).toEqual({
      dismissOnOpen: true,
      dismissAfterSendBack: false,
    });
    expect(
      resolveDismissalPreferences({
        dismissSentLinksOnOpen: false,
        dismissSentLinksAfterSendBack: true,
      }),
    ).toEqual({
      dismissOnOpen: false,
      dismissAfterSendBack: true,
    });
  });
});
