import { beforeEach, describe, expect, it, vi } from "vitest";
import { compliments } from "../src/data/compliments.schema";

const store = new Map<string, string>();
const getItem = vi.fn(async (key: string) => store.get(key));
const setItem = vi.fn(async (key: string, value: string) => void store.set(key, value));
const paste = vi.fn(async () => {});
const copy = vi.fn(async () => {});
const close = vi.fn(async () => {});
const hud = vi.fn(async () => {});
const failure = vi.fn();
const preferences = { primaryAction: "paste", audience: "work" };

vi.mock("@raycast/api", () => ({
  Clipboard: { paste, copy },
  closeMainWindow: close,
  getPreferenceValues: () => preferences,
  LocalStorage: { getItem, setItem },
  PopToRootType: { Immediate: "immediate" },
  showHUD: hud,
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: failure }));

const { default: quick } = await import("../src/quick-compliment");
const { KEYS } = await import("../src/lib/storage");
const run = (name = "") => quick({ arguments: { name } } as Parameters<typeof quick>[0]);
const line = { id: "custom-1", text: "You made my day", tone: "warm", setting: "work" };
const recent = KEYS.recent("compliments");

beforeEach(() => {
  vi.resetAllMocks();
  preferences.primaryAction = "paste";
  store.clear();
  // Give the real picker exactly one eligible line, regardless of the size of the library.
  store.set(KEYS.hidden, JSON.stringify(compliments.map((item) => item.id)));
  store.set(KEYS.custom, JSON.stringify([line, { ...line, id: "custom-2", text: "Private", setting: "close" }]));
});

describe("Quick Compliment", () => {
  it("closes Raycast before pasting the addressed line, then records it", async () => {
    await run(" Sam, ");
    expect(close).toHaveBeenCalledWith({ popToRootType: "immediate" });
    expect(close).toHaveBeenCalledBefore(paste);
    expect(paste).toHaveBeenCalledExactlyOnceWith("Sam, you made my day");
    expect(copy).not.toHaveBeenCalled();
    expect(paste).toHaveBeenCalledBefore(setItem);
    expect(store.get(recent)).toBe(JSON.stringify([line.id]));
  });

  it("honors Copy without pasting or adding an empty greeting", async () => {
    preferences.primaryAction = "copy";
    await run();
    expect(copy).toHaveBeenCalledExactlyOnceWith(line.text);
    expect(close).not.toHaveBeenCalled();
    expect(paste).not.toHaveBeenCalled();
    expect(hud).toHaveBeenCalledWith("Copied: You made my day", { popToRootType: "immediate" });
    expect(store.get(recent)).toBe(JSON.stringify([line.id]));
  });

  it("copies the exact same text if paste fails and records the pick once", async () => {
    paste.mockRejectedValueOnce(new Error("no target"));
    await run("Sam");
    expect(paste).toHaveBeenCalledBefore(copy);
    expect(copy).toHaveBeenCalledExactlyOnceWith("Sam, you made my day");
    expect(hud).toHaveBeenCalledWith("Couldn't paste, so it's on your clipboard");
    expect(setItem).toHaveBeenCalledExactlyOnceWith(recent, JSON.stringify([line.id]));
    expect(failure).not.toHaveBeenCalled();
  });

  it("never marks an undelivered line as sent", async () => {
    paste.mockRejectedValueOnce(new Error("no target"));
    copy.mockRejectedValueOnce(new Error("no clipboard"));
    await run();
    expect(hud).toHaveBeenCalledExactlyOnceWith("Couldn't reach the clipboard. Try again.");
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each([KEYS.hidden, KEYS.custom])("stops before sending if %s is unavailable", async (key) => {
    const error = new Error("unavailable");
    getItem.mockImplementation(async (k) => {
      if (k === key) throw error;
      return store.get(k);
    });
    await run();
    expect(failure).toHaveBeenCalledWith(error, { title: "Couldn't get a compliment" });
    expect(close).not.toHaveBeenCalled();
    expect(paste).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("leaves the clipboard alone when every eligible line is hidden", async () => {
    store.delete(KEYS.custom);
    await run();
    expect(hud).toHaveBeenCalledWith(expect.stringContaining("Nothing left"));
    expect(paste).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("still sends once if recent history cannot be read or updated", async () => {
    getItem.mockImplementation(async (key) => {
      if (key === recent) throw new Error("unavailable");
      return store.get(key);
    });
    setItem.mockRejectedValueOnce(new Error("full"));
    await run();
    expect(paste).toHaveBeenCalledExactlyOnceWith(line.text);
    expect(setItem).toHaveBeenCalledOnce();
    expect(failure).not.toHaveBeenCalled();
  });

  it.each(["copy", "paste"])(
    "doesn't report failure after a successful clipboard delivery if the %s HUD fails",
    async (action) => {
      preferences.primaryAction = action;
      if (action === "paste") paste.mockRejectedValueOnce(new Error("no target"));
      hud.mockRejectedValueOnce(new Error("HUD unavailable"));
      await run();
      expect(copy).toHaveBeenCalledExactlyOnceWith(line.text);
      expect(store.get(recent)).toBe(JSON.stringify([line.id]));
      expect(failure).not.toHaveBeenCalled();
    },
  );
});
