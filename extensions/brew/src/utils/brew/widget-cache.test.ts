/**
 * The widget's saved summary, against an in-memory `Cache` and a recorded
 * `launchCommand`.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const raycast = vi.hoisted(() => ({
  stores: new Map<string, Map<string, string>>(),
  launches: [] as string[],
  launchError: undefined as Error | undefined,
  failureToasts: [] as { error: unknown; title?: string }[],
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
      raycast.launches.push(name);
      if (raycast.launchError) throw raycast.launchError;
    },
  };
});

vi.mock("@raycast/utils", () => ({
  showFailureToast: async (error: unknown, options?: { title?: string }) => {
    raycast.failureToasts.push({ error, title: options?.title });
  },
}));

const { loadSavedSummary, openCommandFromWidget, saveSummary } = await import("./widget-cache");
const { summarizeBrew } = await import("./widget-summary");

const saved = (checkedAt: number) => ({
  greedy: false,
  brewPath: "",
  reusable: true,
  summary: summarizeBrew({ formulae: [], casks: [] }, undefined, checkedAt),
});

describe("openCommandFromWidget", () => {
  beforeEach(() => {
    raycast.stores.clear();
    raycast.launches = [];
    raycast.launchError = undefined;
    raycast.failureToasts = [];
  });

  it.each(["outdated", "manage-services"] as const)(
    "keeps the counts but has the next card read again when it opens %s",
    async (name) => {
      saveSummary(saved(1));
      expect(loadSavedSummary()).toEqual(saved(1));
      await openCommandFromWidget(name);
      expect(raycast.launches).toEqual([name]);
      expect(loadSavedSummary()).toEqual({ ...saved(1), reusable: false });
      expect(raycast.failureToasts).toEqual([]);
    },
  );

  it("keeps the saved summary and shows a toast when the command does not open", async () => {
    raycast.launchError = new Error("Command is disabled");
    saveSummary(saved(1));
    await openCommandFromWidget("outdated");
    expect(loadSavedSummary()).toEqual(saved(1));
    expect(raycast.failureToasts).toEqual([{ error: raycast.launchError, title: "Couldn't open Show Upgrades" }]);
  });
});
