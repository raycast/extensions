import { beforeEach, describe, expect, it } from "vitest";
import { LocalStorage } from "@raycast/api";
import { __setLocalStorageFailure } from "./stubs/raycast-api";
import {
  CONFIG_STORAGE_KEY,
  ConfigConflictError,
  loadConfig,
  saveConfig,
  saveConfigIfCurrent,
} from "../src/storage/config-storage";
import { makeConfig, makeUrlItem, makeSection } from "./helpers";

describe("shared configuration storage", () => {
  beforeEach(() => {
    __setLocalStorageFailure(undefined);
    return LocalStorage.removeItem(CONFIG_STORAGE_KEY);
  });

  it("reloads a replaced configuration", async () => {
    const first = makeConfig([makeSection()], [makeUrlItem()]);
    const second = { ...first, updatedAt: "2026-01-03T00:00:00.000Z", items: [] };
    await saveConfig(first);
    await saveConfigIfCurrent(second, first.updatedAt);
    const loaded = await loadConfig();
    expect(loaded.status).toBe("ok");
    expect(loaded.config?.items).toHaveLength(0);
  });

  it("rejects a stale independent instance instead of overwriting newer changes", async () => {
    const base = makeConfig([makeSection()], [makeUrlItem()]);
    const newer = { ...base, updatedAt: "2026-01-03T00:00:00.000Z" };
    const stale = { ...base, updatedAt: "2026-01-04T00:00:00.000Z", items: [] };
    await saveConfig(base);
    await saveConfigIfCurrent(newer, base.updatedAt);
    await expect(saveConfigIfCurrent(stale, base.updatedAt)).rejects.toBeInstanceOf(ConfigConflictError);
    const loaded = await loadConfig();
    expect(loaded.config?.updatedAt).toBe(newer.updatedAt);
  });

  it("returns a readable error when LocalStorage fails", async () => {
    __setLocalStorageFailure(new Error("storage unavailable"));
    await expect(loadConfig()).resolves.toMatchObject({ status: "error", error: expect.stringContaining("storage unavailable") });
  });
});
