import { describe, expect, it } from "vitest";
import type { Transfer } from "../src/api/types";
import { categorize, flattenTransfers, isCompleted, stateLabel, totalSpeed } from "../src/lib/transfers";

let nextId = 0;
function transfer(values: Partial<Transfer>): Transfer {
  return {
    id: `t${++nextId}`,
    username: "peer",
    direction: "Download",
    filename: "Music\\song.mp3",
    size: 100,
    state: "Queued, Locally",
    bytesTransferred: 0,
    averageSpeed: 0,
    percentComplete: 0,
    ...values,
  };
}

describe("flattenTransfers", () => {
  it.each([null, undefined, {}, "nope", 42])("returns [] for %j", (input) => {
    expect(flattenTransfers(input)).toEqual([]);
  });

  it("skips malformed users and directories", () => {
    expect(
      flattenTransfers([null, { username: "a" }, { username: "b", directories: [{ files: "nope" }, null] }]),
    ).toEqual([]);
  });

  it("flattens users and directories, drops removed transfers and sorts newest first", () => {
    const old = transfer({ requestedAt: "2026-01-01T00:00:00Z" });
    const started = transfer({ startedAt: "2026-01-03T00:00:00Z", requestedAt: "2025-01-01T00:00:00Z" });
    const ended = transfer({ endedAt: "2026-01-05T00:00:00Z", startedAt: "2026-01-01T00:00:00Z" });
    const removed = transfer({ endedAt: "2026-02-01T00:00:00Z", removed: true });
    const undated = transfer({});

    const result = flattenTransfers([
      { username: "a", directories: [{ directory: "x", fileCount: 2, files: [old, removed] }] },
      { username: "b", directories: [{ directory: "y", fileCount: 1, files: [started] }] },
      { username: "c", directories: [{ directory: "z", fileCount: 2, files: [undated, ended] }] },
    ]);

    expect(result.map((t) => t.id)).toEqual([ended.id, started.id, old.id, undated.id]);
  });
});

describe("categorize", () => {
  it.each([
    ["Completed, Succeeded", "succeeded"],
    ["Completed, Errored", "failed"],
    ["Completed, Cancelled", "failed"],
    ["Completed, TimedOut", "failed"],
    ["Completed, Rejected", "failed"],
    ["Completed, Aborted", "failed"],
    ["InProgress", "active"],
    ["Queued, Remotely", "queued"],
    ["Queued, Locally", "queued"],
    ["Requested", "queued"],
    ["Initializing", "queued"],
  ])("%s → %s", (state, category) => {
    expect(categorize(transfer({ state }))).toBe(category);
  });

  it("detects completion", () => {
    expect(isCompleted(transfer({ state: "Completed, Succeeded" }))).toBe(true);
    expect(isCompleted(transfer({ state: "InProgress" }))).toBe(false);
  });
});

describe("stateLabel", () => {
  it.each([
    ["Completed, Succeeded", "Succeeded"],
    ["Completed, Cancelled", "Canceled"],
    ["Completed, TimedOut", "Timed Out"],
    ["InProgress", "In Progress"],
    ["Queued, Remotely", "Queued Remotely"],
  ])("%s → %s", (state, label) => {
    expect(stateLabel(state)).toBe(label);
  });
});

describe("totalSpeed", () => {
  it("adds up only transfers in progress", () => {
    const transfers = [
      transfer({ state: "InProgress", averageSpeed: 1000 }),
      transfer({ state: "InProgress", averageSpeed: 500 }),
      transfer({ state: "Completed, Succeeded", averageSpeed: 9999 }),
      transfer({ state: "Queued, Remotely", averageSpeed: 9999 }),
    ];
    expect(totalSpeed(transfers)).toBe(1500);
  });

  it("is zero with no transfers", () => {
    expect(totalSpeed([])).toBe(0);
  });
});
