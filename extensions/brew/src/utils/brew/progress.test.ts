/**
 * execBrewWithProgress — the streaming runner behind upgrades, installs and
 * adoptions. Only what it touches off-process is stubbed: `spawn` (recorded,
 * never run) and `execBrewEnv` (which would chmod a script under assetsPath).
 */

import { EventEmitter } from "events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const spawned = vi.hoisted(() => ({
  calls: [] as { args: string[]; env: NodeJS.ProcessEnv }[],
  /** Written one chunk at a time, then the process exits 0. */
  output: [] as { source: "stdout" | "stderr"; text: string }[],
}));

vi.mock("child_process", () => ({
  spawn: (_bin: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
    spawned.calls.push({ args, env: options.env });
    // A process that writes `spawned.output` and exits 0 on the next tick.
    const proc = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: () => true,
    });
    setTimeout(() => {
      for (const { source, text } of spawned.output) proc[source].emit("data", Buffer.from(text));
      proc.emit("close", 0);
    }, 0);
    return proc;
  },
}));

// Resolves on a later tick, so a cancel can land while it is being awaited —
// the window the bug lived in.
const envReady = vi.hoisted(() => ({ gate: undefined as undefined | (() => void) }));
vi.mock("./commands", () => ({
  execBrewEnv: () =>
    new Promise<NodeJS.ProcessEnv>((resolve) => {
      envReady.gate = () => resolve({ PATH: "/usr/bin" });
    }),
}));
vi.mock("./paths", () => ({ brewExecutable: () => "/opt/homebrew/bin/brew" }));

import { execBrewWithProgress, LineSplitter, type BrewProgress } from "./progress";

beforeEach(() => {
  spawned.calls.length = 0;
  spawned.output = [];
  envReady.gate = undefined;
});

describe("execBrewWithProgress", () => {
  it("never starts brew when Cancel lands while the environment is prepared", async () => {
    // The abort listener used to be attached AFTER this await, so an abort that
    // fired during it was already spent and never ran: the user pressed Cancel
    // and the adoption happened anyway.
    const controller = new AbortController();
    const run = execBrewWithProgress("install --adopt --cask foo", undefined, controller.signal);
    controller.abort();
    envReady.gate?.();
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    expect(spawned.calls).toEqual([]);
  });

  it("layers per-invocation env over the shared environment", async () => {
    const run = execBrewWithProgress("install --adopt --cask foo", undefined, undefined, {
      env: { BREW_ASKPASS_MARKER: "/tmp/marker" },
    });
    envReady.gate?.();
    await run;
    expect(spawned.calls).toHaveLength(1);
    expect(spawned.calls[0].env).toMatchObject({ PATH: "/usr/bin", BREW_ASKPASS_MARKER: "/tmp/marker" });
    expect(spawned.calls[0].args).toEqual(["install", "--adopt", "--cask", "foo"]);
  });

  it("spawns an argument array as given, never splitting a path on its spaces", async () => {
    const run = execBrewWithProgress(["install", "--appdir=/Users/me/My Apps", "foo"]);
    envReady.gate?.();
    await run;
    expect(spawned.calls[0].args).toEqual(["install", "--appdir=/Users/me/My Apps", "foo"]);
  });
});

describe("execBrewWithProgress output", () => {
  async function progressFor(output: typeof spawned.output): Promise<string[]> {
    spawned.output = output;
    const seen: BrewProgress[] = [];
    const run = execBrewWithProgress("install foo", (progress) => seen.push(progress));
    envReady.gate?.();
    await run;
    return seen.map((progress) => progress.message).filter((message) => !/^Running|completed/.test(message));
  }

  it("reads a line split across two chunks as one line", async () => {
    const messages = await progressFor([
      { source: "stdout", text: "==> Downl" },
      { source: "stdout", text: "oading https://example.com/foo.tar.gz\n" },
    ]);
    expect(messages).toEqual(["Downloading https://example.com/foo.tar.gz"]);
  });

  it("reports a percentage redrawn with a carriage return without waiting for a newline", async () => {
    const messages = await progressFor([
      { source: "stderr", text: "#####   50.0%\r==> Pouring foo--1.0.bottle.tar.gz\n" },
    ]);
    expect(messages).toEqual(["Downloading... 50.0%", "Pouring foo--1.0.bottle.tar.gz"]);
  });

  it("still reads a last line that has no newline", async () => {
    const messages = await progressFor([{ source: "stdout", text: "==> Pouring foo--1.0.bottle.tar.gz" }]);
    expect(messages).toEqual(["Pouring foo--1.0.bottle.tar.gz"]);
  });

  it("keeps stdout and stderr apart when both are mid-line", async () => {
    const messages = await progressFor([
      { source: "stdout", text: "==> Pour" },
      { source: "stderr", text: "==> Verif" },
      { source: "stdout", text: "ing foo--1.0.bottle.tar.gz\n" },
      { source: "stderr", text: "ying checksum\n" },
    ]);
    expect(messages).toEqual(["Pouring foo--1.0.bottle.tar.gz", "Verifying checksum"]);
  });
});

describe("LineSplitter", () => {
  it("holds a line split across chunks until it is whole", () => {
    const lines: string[] = [];
    const splitter = new LineSplitter((line) => lines.push(line));
    splitter.push("Removing: /a... (1");
    splitter.push("KB)\nRemoving: /b... (2KB)\nRem");
    expect(lines).toEqual(["Removing: /a... (1KB)", "Removing: /b... (2KB)"]);
    splitter.flush();
    expect(lines).toEqual(["Removing: /a... (1KB)", "Removing: /b... (2KB)", "Rem"]);
  });
});
