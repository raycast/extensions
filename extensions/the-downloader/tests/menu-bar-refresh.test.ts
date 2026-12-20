import { describe, expect, it } from "vitest";
import { LaunchType } from "@raycast/api";
import { OWN_RUN_RECENT_MS, REFRESH_GAP_MS, RefreshDeps, createRefresher, mayRefresh } from "../src/lib/menu-bar-refresh";

/** A refresher over a fake clock; `timers` run only when the test says so. */
function setup(o: Partial<RefreshDeps> = {}) {
  let now = 1_000_000;
  const launches: number[] = [];
  const timers: { at: number; run: () => void }[] = [];
  const deps: RefreshDeps = {
    platform: "darwin",
    current: () => ({ name: "index", type: "command", launchType: LaunchType.UserInitiated }),
    activeAge: () => 5_000,
    launch: async () => {
      launches.push(now);
    },
    now: () => now,
    setTimer: (run, ms) => timers.push({ at: now + ms, run }),
    ...o,
  };
  const refresh = createRefresher(deps);
  const advance = async (ms: number) => {
    now += ms;
    for (const t of timers.splice(0).filter((t) => t.at <= now)) t.run();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { refresh, launches, timers, advance, deps };
}

describe("mayRefresh", () => {
  const ok = { platform: "darwin" as const, activeAge: () => 1000 };
  const cmd = (name: string, launchType = LaunchType.UserInitiated, type = "command") => () => ({
    name,
    type,
    launchType,
  });
  it("refreshes from another command on a Mac while the menu bar runs on its own", () => {
    expect(mayRefresh({ ...ok, current: cmd("index") }, false)).toBe(true);
    expect(mayRefresh({ ...ok, current: cmd("download-video", LaunchType.UserInitiated, "tool") }, false)).toBe(true);
  });
  it("never refreshes on Windows", () => {
    expect(mayRefresh({ ...ok, platform: "win32", current: cmd("index") }, false)).toBe(false);
  });
  it("never refreshes from a widget", () => {
    expect(mayRefresh({ ...ok, current: cmd("download-stats", LaunchType.Background, "widget") }, false)).toBe(false);
  });
  it("never refreshes while the menu bar has not run on its own lately (off, deactivated, never added)", () => {
    expect(mayRefresh({ ...ok, activeAge: () => undefined, current: cmd("index") }, false)).toBe(false);
    expect(mayRefresh({ ...ok, activeAge: () => OWN_RUN_RECENT_MS + 1, current: cmd("index") }, false)).toBe(false);
  });
  it("stops refreshing within about four intervals of the menu bar's last own run (it was deactivated)", () => {
    expect(mayRefresh({ ...ok, activeAge: () => 30_000, current: cmd("index") }, false)).toBe(true);
    expect(mayRefresh({ ...ok, activeAge: () => 50_000, current: cmd("index") }, false)).toBe(false);
  });
  it("never refreshes from the menu bar's own runs, but after its own action while open", () => {
    expect(mayRefresh({ ...ok, current: cmd("menu-bar", LaunchType.Background) }, false)).toBe(false);
    expect(mayRefresh({ ...ok, current: cmd("menu-bar", LaunchType.Background) }, true)).toBe(false);
    expect(mayRefresh({ ...ok, current: cmd("menu-bar", LaunchType.UserInitiated) }, false)).toBe(false);
    expect(mayRefresh({ ...ok, current: cmd("menu-bar", LaunchType.UserInitiated) }, true)).toBe(true);
    // `self` is the menu bar's alone.
    expect(mayRefresh({ ...ok, current: cmd("index") }, true)).toBe(false);
  });
});

describe("createRefresher", () => {
  it("launches at once, and folds calls within the gap into one more launch at its end", async () => {
    const { refresh, launches, advance } = setup();
    await refresh();
    expect(launches).toHaveLength(1);
    await refresh();
    await refresh();
    await refresh();
    expect(launches).toHaveLength(1);
    await advance(REFRESH_GAP_MS);
    expect(launches).toHaveLength(2);
    await advance(REFRESH_GAP_MS * 5);
    expect(launches).toHaveLength(2);
  });
  it("asks for one more launch when called while one is under way", async () => {
    let release: () => void = () => undefined;
    const t = setup({
      launch: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    });
    const first = t.refresh();
    void t.refresh();
    void t.refresh();
    release();
    await first;
    // The follow-up waits for the gap.
    expect(t.timers).toHaveLength(1);
  });
  it("swallows a launch that throws, and still launches later", async () => {
    let calls = 0;
    const t = setup({
      launch: () => {
        calls++;
        throw new Error("Command not enabled");
      },
    });
    await expect(t.refresh()).resolves.toBeUndefined();
    await t.advance(REFRESH_GAP_MS);
    await expect(t.refresh()).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });
  it("swallows a rejected launch", async () => {
    const t = setup({ launch: () => Promise.reject(new Error("No such command")) });
    await expect(t.refresh()).resolves.toBeUndefined();
  });
  it("launches the request still waiting for its turn at once when flushed, and waits for it", async () => {
    const t = setup();
    await t.refresh();
    // The end of a short download, within the gap: left for later.
    await t.refresh();
    expect(t.launches).toHaveLength(1);
    await t.refresh.flush();
    expect(t.launches).toHaveLength(2);
    // The timer it overtook launches nothing more.
    await t.advance(REFRESH_GAP_MS);
    expect(t.launches).toHaveLength(2);
  });
  it("waits on flush for a launch under way and the one asked for after it", async () => {
    const releases: (() => void)[] = [];
    let launched = 0;
    const t = setup({
      launch: () =>
        new Promise<void>((resolve) => {
          launched++;
          releases.push(resolve);
        }),
    });
    void t.refresh();
    void t.refresh();
    const flushed = t.refresh.flush(10_000);
    let done = false;
    void flushed.then(() => (done = true));
    releases.shift()?.();
    await new Promise((r) => setTimeout(r, 0));
    expect(launched).toBe(2);
    expect(done).toBe(false);
    releases.shift()?.();
    await flushed;
    expect(launched).toBe(2);
  });
  it("gives up on a flush after its cap, and resolves at once with nothing to do", async () => {
    const t = setup({ launch: () => new Promise<void>(() => undefined) });
    void t.refresh();
    const started = Date.now();
    await t.refresh.flush(50);
    expect(Date.now() - started).toBeLessThan(1000);
    await expect(setup().refresh.flush()).resolves.toBeUndefined();
  });
  it("does nothing where it may not refresh", async () => {
    const t = setup({ platform: "win32" });
    await t.refresh();
    expect(t.launches).toHaveLength(0);
    const bg = setup({ current: () => ({ name: "menu-bar", type: "command", launchType: LaunchType.Background }) });
    await bg.refresh({ self: true });
    expect(bg.launches).toHaveLength(0);
  });
});
