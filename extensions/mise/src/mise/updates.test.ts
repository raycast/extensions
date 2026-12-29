import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  dropUpdates,
  FRESH_MS,
  isDue,
  readUpdates,
  RETRY_MS,
  saveUpdates,
  summarize,
  updatesKey,
  type Check,
  type OutdatedCounts,
  type Updates,
} from "./updates";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const failure = { message: "GitHub rate limit exceeded" };

function counted<T>(value: T, at = NOW): Check<T> {
  return { triedAt: at, last: { at, value } };
}
const updates = (outdated: number, unchecked = 0, vulnerable?: number): Updates => ({
  outdated: counted({ outdated, unchecked }),
  vulnerable: vulnerable === undefined ? undefined : counted(vulnerable),
});

function memoryStorage() {
  const data = new Map<string, string>();
  return { get: (key: string) => data.get(key), set: (key: string, value: string) => void data.set(key, value) };
}

describe("isDue", () => {
  const old = { at: NOW - FRESH_MS, value: 1 };
  const offline = { outdated: 0, unchecked: 3 };
  it.each<[string, Check<number | OutdatedCounts> | undefined, boolean]>([
    ["never checked", undefined, true],
    ["just checked", counted(1), false],
    ["checked just under an hour ago", counted(1, NOW - FRESH_MS + 1), false],
    ["checked an hour ago", counted(1, NOW - FRESH_MS), true],
    ["failed just now", { triedAt: NOW - 1, failure }, false],
    ["failed just now over an older count", { triedAt: NOW - 1, failure, last: old }, false],
    ["failed five minutes ago", { triedAt: NOW - RETRY_MS, failure }, true],
    ["cut off just now, with an older count to show", { triedAt: NOW - 1, last: old }, false],
    ["cut off five minutes ago", { triedAt: NOW - RETRY_MS, last: old }, true],
    ["cut off just now, with nothing to show", { triedAt: NOW - 1 }, true],
    ["left tools unchecked just now", counted(offline, NOW - RETRY_MS + 1), false],
    ["left tools unchecked five minutes ago", counted(offline, NOW - RETRY_MS), true],
    ["checked every tool five minutes ago", counted({ outdated: 3, unchecked: 0 }, NOW - RETRY_MS), false],
    [
      "failed on config syntax, which fails before any request and is fixed by an edit",
      { triedAt: NOW - 1, failure: { ...failure, removedConfig: { configFile: "/c", forms: [] } } },
      true,
    ],
  ])("%s", (_, check, due) => expect(isDue(check, NOW)).toBe(due));
});

describe("stored updates", () => {
  it("come back only for the key they were saved under", () => {
    const storage = memoryStorage();
    expect(readUpdates(storage, "a")).toBeUndefined();
    saveUpdates(storage, "a", NOW, updates(2, 0, 1));
    expect(readUpdates(storage, "a")).toEqual(updates(2, 0, 1));
    expect(readUpdates(storage, "b")).toBeUndefined();
  });

  it("are gone once the installed tools change, even when a run that began earlier saves afterwards", () => {
    const storage = memoryStorage();
    saveUpdates(storage, "a", NOW, updates(2));
    dropUpdates(storage, NOW + 10);
    expect(readUpdates(storage, "a")).toBeUndefined();
    saveUpdates(storage, "a", NOW + 5, updates(2));
    expect(readUpdates(storage, "a")).toBeUndefined();
    saveUpdates(storage, "a", NOW + 11, updates(0));
    expect(readUpdates(storage, "a")).toEqual(updates(0));
  });

  it("are ignored when they can't be parsed", () => {
    const storage = { get: () => '{"key":"a","upd', set: () => {} };
    expect(readUpdates(storage, "a")).toBeUndefined();
  });
});

describe("updatesKey", () => {
  it("changes with the preferences, the path and the binary behind it", () => {
    const dir = mkdtempSync(join(tmpdir(), "mise-updates-"));
    try {
      const [mise, other] = [join(dir, "mise"), join(dir, "other")];
      for (const path of [mise, other]) writeFileSync(path, "1");
      const off = { upgradeBump: false, includeInactive: false };
      const key = updatesKey(mise, off);
      expect(updatesKey(mise, off)).toBe(key);
      const changed = [
        updatesKey(other, off),
        updatesKey(mise, { ...off, upgradeBump: true }),
        updatesKey(mise, { ...off, includeInactive: true }),
      ];
      writeFileSync(mise, "a newer mise");
      changed.push(updatesKey(mise, off));
      expect(new Set([key, ...changed]).size).toBe(5);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("summarize", () => {
  const shown = (value: Updates) => summarize(value, NOW).stats.map((stat) => [stat.title, stat.value]);

  it("puts vulnerable tools first, then outdated ones, then the ones mise couldn't check", () => {
    expect(shown(updates(5, 1, 2))).toEqual([
      ["Vulnerable", "2"],
      ["Outdated", "5"],
      ["Couldn't Check", "1"],
    ]);
  });

  it("moves a zero behind the counts that need attention, since a narrow card shows one", () => {
    expect(shown(updates(5, 0, 0))).toEqual([
      ["Outdated", "5"],
      ["Vulnerable", "0"],
    ]);
    expect(shown(updates(0, 3, 0))[0]).toEqual(["Couldn't Check", "3"]);
  });

  it("leaves Vulnerable out when mise can't audit", () => {
    expect(shown(updates(5))).toEqual([["Outdated", "5"]]);
  });

  it("has nothing to show only when every count is a current zero", () => {
    expect(summarize(updates(0, 0, 0), NOW)).toEqual({ stats: [] });
    expect(summarize(updates(0), NOW)).toEqual({ stats: [] });
  });

  it("shows a failed audit as unknown, never as zero", () => {
    const failed = { triedAt: NOW, failure };
    expect(summarize({ ...updates(5), vulnerable: failed }, NOW).stats).toEqual([
      expect.objectContaining({ title: "Outdated", value: "5" }),
      expect.objectContaining({ title: "Vulnerable", value: "?", tooltip: `Couldn't check: ${failure.message}` }),
    ]);
    expect(summarize({ ...updates(0), vulnerable: failed }, NOW)).toEqual({
      stats: [],
      problem: { title: "Couldn't check vulnerabilities", failure },
    });
  });

  it("reports a failed outdated check, beside the vulnerable tools when there are any", () => {
    const failed = { triedAt: NOW, failure };
    const problem = { title: "Couldn't check outdated tools", failure };
    expect(summarize({ outdated: failed }, NOW)).toEqual({ stats: [], problem });
    expect(summarize({ outdated: failed, vulnerable: failed }, NOW)).toEqual({ stats: [], problem });
    expect(summarize({ outdated: failed, vulnerable: counted(0) }, NOW)).toEqual({ stats: [], problem });
    expect(shown({ outdated: failed, vulnerable: counted(2) })).toEqual([
      ["Vulnerable", "2"],
      ["Outdated", "?"],
    ]);
  });

  it("marks an older count as stale and says how old it is and why", () => {
    const at = (minutes: number) => NOW - minutes * MINUTE;
    const outdated = { ...counted({ outdated: 0, unchecked: 0 }, at(10)), triedAt: NOW, failure };
    expect(summarize({ outdated, vulnerable: counted(0, at(180)) }, NOW).stats).toEqual([
      expect.objectContaining({ title: "Vulnerable", value: "0", isStale: true, tooltip: "Last checked 3 hours ago" }),
      expect.objectContaining({
        title: "Outdated",
        value: "0",
        isStale: true,
        tooltip: `Last checked 10 minutes ago. Couldn't refresh: ${failure.message}`,
      }),
    ]);
    const justNow = { ...counted({ outdated: 0, unchecked: 0 }), failure };
    expect(summarize({ outdated: justNow }, NOW).stats[0].tooltip).toBe(
      `Last checked this minute. Couldn't refresh: ${failure.message}`,
    );
    const tooltip = (minutes: number) =>
      summarize({ outdated: counted({ outdated: 1, unchecked: 0 }, at(minutes)) }, NOW);
    expect(tooltip(59).stats[0]).toMatchObject({ isStale: false, tooltip: undefined });
    expect(tooltip(60).stats[0].tooltip).toBe("Last checked 1 hour ago");
    expect(tooltip(3 * 24 * 60).stats[0].tooltip).toBe("Last checked 3 days ago");
  });

  it("gives every stat its own id", () => {
    const ids = summarize(updates(5, 1, 2), NOW).stats.map((stat) => stat.id);
    expect(ids).toEqual(["vulnerable", "outdated", "unchecked"]);
  });
});
