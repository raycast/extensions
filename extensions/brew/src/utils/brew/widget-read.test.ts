/**
 * The widget's read when one of its two brew commands fails or hangs, against
 * a stubbed `execBrew` that stops on its signal as the real one does.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const brew = vi.hoisted(() => ({
  outdated: '{"formulae":[],"casks":[]}' as string | Error,
  services: "[]" as string | Error,
  aborted: [] as string[],
}));

vi.mock("./commands", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  execBrew: (cmd: string, options?: { signal?: AbortSignal }) => {
    const reply = cmd.startsWith("outdated") ? brew.outdated : brew.services;
    if (reply instanceof Error) return Promise.reject(reply);
    if (reply !== "hang") return Promise.resolve({ stdout: reply, stderr: "" });
    return new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => {
        brew.aborted.push(cmd);
        reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" }));
      });
    });
  },
}));

const { readBrewSummary } = await import("./widget-read");
const { summarizeBrew } = await import("./widget-summary");

const RUNNING = '[{"name":"redis","status":"started","user":null,"file":"","exit_code":null}]';
const previous = { ...summarizeBrew({ formulae: [], casks: [] }, undefined, 5), services: { running: 2, total: 3 } };

describe("readBrewSummary", () => {
  beforeEach(() => {
    brew.outdated = '{"formulae":[],"casks":[]}';
    brew.services = RUNNING;
    brew.aborted = [];
  });

  it("is complete when both lists were read", async () => {
    const read = await readBrewSummary({ greedy: false, startedAt: 10, previous });
    expect(read).toMatchObject({ complete: true, summary: { services: { running: 1, total: 1 }, checkedAt: 10 } });
    expect(read.summary.servicesCheckedAt).toBeUndefined();
  });

  it("is complete when no service is installed", async () => {
    brew.services = "[]";
    const read = await readBrewSummary({ greedy: false, startedAt: 10, previous });
    expect(read.complete).toBe(true);
    expect(read.summary.services).toBeUndefined();
  });

  it("keeps the earlier services count and is incomplete when the services list times out", async () => {
    brew.services = "hang";
    const read = await readBrewSummary({ greedy: false, startedAt: 10, previous, timeoutMs: 20 });
    expect(read).toMatchObject({
      complete: false,
      summary: { services: { running: 2, total: 3 }, servicesCheckedAt: 5, checkedAt: 10 },
    });
    expect(brew.aborted).toEqual(["services list --json"]);
  });

  it("stops the services list and reports brew's own error when brew outdated fails early", async () => {
    brew.outdated = new Error("Another brew process is already running");
    brew.services = "hang";
    await expect(readBrewSummary({ greedy: false, startedAt: 10 })).rejects.toThrow(
      "Another brew process is already running",
    );
    expect(brew.aborted).toEqual(["services list --json"]);
  });

  it("reports a timeout of brew outdated as one", async () => {
    brew.outdated = "hang";
    await expect(readBrewSummary({ greedy: false, startedAt: 10, timeoutMs: 20 })).rejects.toThrow(
      "Homebrew took too long to answer",
    );
  });
});
