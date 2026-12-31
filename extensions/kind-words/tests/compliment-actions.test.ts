import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
const failure = vi.fn();
const toast = vi.fn(
  async (_options: { primaryAction?: { onAction: (toast: { hide: () => Promise<void> }) => Promise<void> } }) => {},
);
const setItem = vi.fn(async (key: string, value: string) => void store.set(key, value));

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => store.get(key),
    setItem,
    removeItem: async (key: string) => void store.delete(key),
    allItems: async () => Object.fromEntries(store),
  },
  showToast: toast,
  Toast: { Style: {} },
  Alert: { ActionStyle: {} },
  confirmAlert: async () => true,
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: failure }));
// Keep the same render's callbacks alive while the store changes underneath them.
vi.mock("react", () => ({
  useState: (value: unknown) => [value, vi.fn()],
  useEffect: vi.fn(),
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
}));

const { useCompliments } = await import("../src/lib/useCompliments");
const { useSaved } = await import("../src/lib/saved");
const { KEYS, readSaved } = await import("../src/lib/storage");
const custom = { id: "custom-one", tone: "warm", setting: "work", text: "Original" } as const;
const row = { ...custom, custom: true };
const undo = () => toast.mock.calls.at(-1)![0].primaryAction!.onAction;
const hide = vi.fn(async () => {});
beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  store.set(KEYS.custom, JSON.stringify([custom]));
});

describe("actions from the same render", () => {
  it("hides once and unhides once, even on a double press", async () => {
    const { setHidden } = useCompliments();
    await Promise.all([setHidden("a", true), setHidden("a", true)]);
    expect(store.get(KEYS.hidden)).toBe('["a"]');
    expect(toast).toHaveBeenCalledTimes(1);
    const restore = undo();
    await restore({ hide });
    await restore({ hide });
    expect(hide).toHaveBeenCalled();
    expect(store.get(KEYS.hidden)).toBe("[]");
    expect(setItem).toHaveBeenCalledTimes(2);
  });

  it("reports failed Hide and Undo writes and leaves Hidden alone", async () => {
    const { setHidden } = useCompliments();
    setItem.mockRejectedValueOnce(new Error("full"));
    await setHidden("a", true);
    expect(toast).not.toHaveBeenCalled();
    await setHidden("a", true);
    setItem.mockRejectedValueOnce(new Error("full"));
    await undo()({ hide });
    expect(store.get(KEYS.hidden)).toBe('["a"]');
    expect(failure).toHaveBeenCalledTimes(2);
  });

  it("won't save a stale copy while its source is being deleted", async () => {
    const state = useCompliments();
    let save: Promise<unknown> | undefined;
    setItem.mockImplementationOnce(async (key, value) => {
      save = state.toggleSaved(row);
      store.set(key, value);
    });
    await state.deleteCustom(row);
    expect(await save).toBe(false);
    expect(await readSaved()).toEqual([]);
    await expect(state.saveCustom(custom)).rejects.toThrow();
  });

  it("restores the current words after an edit and dismisses Undo", async () => {
    const state = useCompliments();
    await state.toggleSaved(row);
    await useSaved().remove((await readSaved())[0]);
    const restore = undo();
    await state.saveCustom({ ...custom, text: "New" });
    await restore({ hide });
    expect(hide).toHaveBeenCalledOnce();
    expect(await readSaved()).toMatchObject([{ text: "New" }]);
  });

  it("won't restore a deleted custom compliment", async () => {
    const state = useCompliments();
    await state.toggleSaved(row);
    await useSaved().remove((await readSaved())[0]);
    const restore = undo();
    await state.deleteCustom(row);
    await restore({ hide });
    expect(await readSaved()).toEqual([]);
    expect(failure).toHaveBeenCalledOnce();
  });

  it("rolls back an edit if updating the saved copy fails", async () => {
    const state = useCompliments();
    await state.toggleSaved(row);
    setItem
      .mockImplementationOnce(async (key, value) => void store.set(key, value))
      .mockRejectedValueOnce(new Error("full"));
    await expect(state.saveCustom({ ...custom, text: "New" })).rejects.toThrow("full");
    expect(store.get(KEYS.custom)).toBe(JSON.stringify([custom]));
    expect(await readSaved()).toMatchObject([{ text: "Original" }]);
  });

  it("reports a successful save even when the toast fails", async () => {
    toast.mockRejectedValueOnce(new Error("closed"));
    expect(await useSaved().save({ kind: "note", text: "Thanks!" })).toBe(true);
    expect(await readSaved()).toHaveLength(1);
    expect(failure).not.toHaveBeenCalled();
  });
});
