/**
 * The widget's saved summary and the upgrade-run timestamp, against an
 * in-memory `Cache` and a recorded `launchCommand`.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const raycast = vi.hoisted(() => ({
  stores: new Map<string, Map<string, string>>(),
  launches: [] as { name: string; savedAtLaunch: unknown }[],
  loadSaved: undefined as undefined | (() => unknown),
}));

vi.mock("@raycast/api", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  class Cache {
    private store: Map<string, string>;
    constructor(options?: { namespace?: string }) {
      const key = options?.namespace ?? "";
      if (!raycast.stores.has(key)) raycast.stores.set(key, new Map());
      this.store = raycast.stores.get(key)!;
    }
    get(key: string) {
      return this.store.get(key);
    }
    has(key: string) {
      return this.store.has(key);
    }
    set(key: string, value: string) {
      this.store.set(key, value);
    }
    remove(key: string) {
      return this.store.delete(key);
    }
  }
  return {
    ...actual,
    Cache,
    LaunchType: { UserInitiated: "userInitiated" },
    launchCommand: async ({ name }: { name: string }) => {
      raycast.launches.push({ name, savedAtLaunch: raycast.loadSaved?.() });
    },
  };
});

const { loadSavedSummary, openCommandFromWidget, saveSummary } = await import("./widget-cache");
const { clearOutdatedSnapshotDirty, markOutdatedSnapshotDirty, outdatedChangedAt } = await import("../outdated-dirty");
const { isSummaryFresh, summarizeBrew } = await import("./widget-summary");

const saved = (checkedAt: number) => ({
  greedy: false,
  brewPath: "",
  summary: summarizeBrew({ formulae: [], casks: [] }, undefined, checkedAt),
});

describe("openCommandFromWidget", () => {
  beforeEach(() => {
    raycast.stores.clear();
    raycast.launches = [];
    raycast.loadSaved = loadSavedSummary;
  });

  it.each(["outdated", "manage-services"] as const)("drops the saved summary before it opens %s", async (name) => {
    saveSummary(saved(1));
    expect(loadSavedSummary()).toEqual(saved(1));
    await openCommandFromWidget(name);
    expect(raycast.launches).toEqual([{ name, savedAtLaunch: undefined }]);
    expect(loadSavedSummary()).toBeUndefined();
  });
});

describe("outdatedChangedAt", () => {
  beforeEach(() => {
    raycast.stores.clear();
    vi.useRealTimers();
  });

  it("is unset until an upgrade run marks the snapshot", () => {
    expect(outdatedChangedAt()).toBeUndefined();
  });

  it("records the run and survives the dirty flag being cleared", () => {
    vi.useFakeTimers({ now: 5_000 });
    markOutdatedSnapshotDirty();
    clearOutdatedSnapshotDirty();
    vi.useRealTimers();
    expect(outdatedChangedAt()).toBe(5_000);
  });

  it("makes the widget read again after a run Show Upgrades already refreshed for", () => {
    vi.useFakeTimers({ now: 5_000 });
    markOutdatedSnapshotDirty();
    clearOutdatedSnapshotDirty(); // Show Upgrades fetched fresh data
    vi.useRealTimers();
    const context = {
      now: 6_000,
      greedy: false,
      brewPath: "",
      snapshotDirty: false,
      outdatedChangedAt: outdatedChangedAt(),
    };
    expect(isSummaryFresh(saved(4_000), context)).toBe(false);
    expect(isSummaryFresh(saved(5_500), context)).toBe(true);
  });
});
