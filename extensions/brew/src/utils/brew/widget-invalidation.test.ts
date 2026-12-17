/**
 * Every command that changes packages or services marks the widget's saved
 * counts as out of date, against a stubbed brew and an in-memory `Cache`.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { __raycast } from "../__mocks__/raycast-api";
import type { Formula } from "../types";

const state = vi.hoisted(() => ({
  stores: new Map<string, Map<string, string>>(),
  commands: [] as string[],
  error: undefined as Error | undefined,
  duringRun: () => {},
}));

vi.mock("@raycast/api", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  class Cache {
    private store: Map<string, string>;
    constructor(options?: { namespace?: string }) {
      const key = options?.namespace ?? "";
      if (!state.stores.has(key)) state.stores.set(key, new Map());
      this.store = state.stores.get(key)!;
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
  return { ...actual, Cache };
});

const run = vi.hoisted(() => async (cmd: string) => {
  state.commands.push(cmd);
  state.duringRun();
  if (state.error) throw state.error;
  return { stdout: "[]", stderr: "" };
});
vi.mock("./commands", async (importOriginal) => ({ ...(await importOriginal<object>()), execBrew: run }));
vi.mock("./progress", async (importOriginal) => ({ ...(await importOriginal<object>()), execBrewWithProgress: run }));

const actions = await import("./actions");
const { confirmAndRun } = await import("./confirmAndRun");
const { brewFetchServices, runServiceCommand } = await import("./services");
const { brewUpdate } = await import("./fetch");
const { homebrewChangedAt } = await import("./widget-invalidation");
const { isOutdatedSnapshotDirty } = await import("../outdated-dirty");

const wget = () => ({ name: "wget", versions: { stable: "2" }, installed: [] }) as unknown as Formula;

const changes: [string, () => Promise<unknown>][] = [
  ["install", () => actions.brewInstall(wget())],
  ["install with progress", () => actions.brewInstallWithProgress(wget())],
  ["uninstall", () => actions.brewUninstall(wget())],
  ["upgrade", () => actions.brewUpgrade(wget())],
  ["upgrade with progress", () => actions.brewUpgradeSingleWithProgress(wget())],
  ["upgrade all", () => actions.brewUpgradeAll(false)],
  ["pin", () => actions.brewPin(wget(), "formula")],
  ["unpin", () => actions.brewUnpin(wget(), "formula")],
  ["start a service", () => runServiceCommand("start", "redis")],
  ["stop a service", () => runServiceCommand("stop", "redis")],
  ["restart a service", () => runServiceCommand("restart", "redis")],
  ["update", () => brewUpdate()],
];

describe("homebrewChangedAt", () => {
  beforeEach(() => {
    state.stores.clear();
    state.commands = [];
    state.error = undefined;
    state.duringRun = () => {};
    __raycast.reset();
  });

  it.each(changes)("is set after %s", async (_name, change) => {
    expect(homebrewChangedAt()).toBeUndefined();
    await change();
    expect(state.commands).toHaveLength(1);
    expect(homebrewChangedAt()).toBeGreaterThan(0);
  });

  it.each(changes)(
    "is set when %s fails or is canceled, and the error still reaches the caller",
    async (_name, change) => {
      state.error = new Error("brew failed");
      await expect(change()).rejects.toThrow("brew failed");
      expect(homebrewChangedAt()).toBeGreaterThan(0);
    },
  );

  it("is set while a command runs, for a card opened during a long one", async () => {
    let during: number | undefined;
    state.duringRun = () => (during = homebrewChangedAt());
    await actions.brewUpgradeAll(false);
    expect(during).toBeGreaterThan(0);
  });

  it("is set by a confirmed run, such as removing a tap or Fix All, even when it fails", async () => {
    await confirmAndRun(["brew uninstall acme/tools/a", "brew untap acme/tools"], { title: "Remove acme/tools" });
    expect(state.commands).toHaveLength(2);
    expect(homebrewChangedAt()).toBeGreaterThan(0);

    state.stores.clear();
    state.error = new Error("brew failed");
    await confirmAndRun(["brew reinstall figma"], { title: "Fix All" });
    expect(homebrewChangedAt()).toBeGreaterThan(0);
  });

  it("stays unset when a run is declined at the dialog", async () => {
    __raycast.confirmAlertResponse = false;
    await confirmAndRun(["brew untap acme/tools"], { title: "Remove acme/tools" });
    expect(state.commands).toEqual([]);
    expect(homebrewChangedAt()).toBeUndefined();
  });

  it("stays unset after a read, and leaves the Show Upgrades flag alone after a change", async () => {
    await brewFetchServices();
    expect(homebrewChangedAt()).toBeUndefined();
    await runServiceCommand("stop", "redis");
    expect(isOutdatedSnapshotDirty()).toBe(false);
  });
});
