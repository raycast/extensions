/**
 * The widget's brew reads pass their environment through `brewFetchOutdated`
 * and `brewFetchServices` to `execBrew`, checked against a stubbed `execBrew`.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const brew = vi.hoisted(() => ({
  calls: [] as { cmd: string; options?: { signal?: AbortSignal; env?: NodeJS.ProcessEnv } }[],
}));

vi.mock("./commands", () => ({
  execBrew: async (cmd: string, options?: { signal?: AbortSignal; env?: NodeJS.ProcessEnv }) => {
    brew.calls.push({ cmd, options });
    return { stdout: cmd.startsWith("outdated") ? '{"formulae":[],"casks":[]}' : "[]", stderr: "" };
  },
}));

const { brewFetchOutdated } = await import("./fetch");
const { brewFetchServices } = await import("./services");
const { WIDGET_BREW_ENV } = await import("./widget-summary");

describe("widget brew environment", () => {
  beforeEach(() => {
    brew.calls = [];
  });

  it("turns off auto-update and analytics", () => {
    expect(WIDGET_BREW_ENV).toEqual({ HOMEBREW_NO_AUTO_UPDATE: "1", HOMEBREW_NO_ANALYTICS: "1" });
  });

  it("reaches brew outdated, without an update first", async () => {
    const signal = new AbortController().signal;
    await brewFetchOutdated(true, signal, true, WIDGET_BREW_ENV);
    expect(brew.calls).toEqual([{ cmd: "outdated --json=v2 --greedy", options: { signal, env: WIDGET_BREW_ENV } }]);
  });

  it("reaches brew services list", async () => {
    const signal = new AbortController().signal;
    await brewFetchServices(signal, WIDGET_BREW_ENV);
    expect(brew.calls).toEqual([{ cmd: "services list --json", options: { signal, env: WIDGET_BREW_ENV } }]);
  });

  it("leaves the existing callers' runs as they were", async () => {
    await brewFetchServices();
    await brewFetchOutdated(false, undefined, true);
    expect(brew.calls).toEqual([
      { cmd: "services list --json", options: undefined },
      { cmd: "outdated --json=v2", options: { signal: undefined, env: undefined } },
    ]);
  });
});
