import { describe, expect, it } from "vitest";
import {
  buildKittyFocusWindowArgs,
  buildKittyGetTextArgs,
  buildKittySendKeyArgs,
  buildKittySendTextArgs,
  findKittyWindowForPid,
  parseKittyLs,
} from "../src/lib/kitty-control";

describe("parseKittyLs", () => {
  it("flattens OS windows, tabs, and foreground processes", () => {
    const listing = JSON.stringify([
      {
        tabs: [
          {
            windows: [
              { id: 6, pid: 100, title: "herdr", foreground_processes: [{ pid: 200 }, {}, { pid: "bad" }] },
              { id: "bad", pid: 100 },
            ],
          },
        ],
      },
      { tabs: [{ windows: [{ id: 7, pid: 101, foreground_processes: [{ pid: 300 }] }] }] },
    ]);
    expect(parseKittyLs(listing)).toEqual([
      { id: 6, pid: 100, title: "herdr", foregroundPids: [200] },
      { id: 7, pid: 101, title: undefined, foregroundPids: [300] },
    ]);
  });

  it("returns an empty list for invalid output", () => {
    expect(parseKittyLs("not json")).toEqual([]);
    expect(parseKittyLs("{}")).toEqual([]);
  });
});

describe("findKittyWindowForPid", () => {
  const windows = [
    { id: 1, pid: 100, foregroundPids: [200] },
    { id: 2, pid: 101, foregroundPids: [300] },
  ];

  it("matches either the window process or a foreground process", () => {
    expect(findKittyWindowForPid(windows, "100")?.id).toBe(1);
    expect(findKittyWindowForPid(windows, "300")?.id).toBe(2);
  });

  it("rejects invalid or missing pids", () => {
    expect(findKittyWindowForPid(windows, "nope")).toBeUndefined();
    expect(findKittyWindowForPid(windows, "999")).toBeUndefined();
  });
});

describe("kitty command builders", () => {
  it("targets the exact window id through the socket", () => {
    expect(buildKittySendKeyArgs("/tmp/kitty.sock", 6, ["ctrl+b", "g"])).toEqual([
      "@",
      "--to",
      "unix:/tmp/kitty.sock",
      "send-key",
      "--match",
      "id:6",
      "ctrl+b",
      "g",
    ]);
    // The builder accepts multiple keys, but the sender must issue one
    // invocation per key; kitty treats one invocation as one chord.
    expect(buildKittySendTextArgs("/tmp/kitty.sock", 6, "/mbpr")).toEqual([
      "@",
      "--to",
      "unix:/tmp/kitty.sock",
      "send-text",
      "--match",
      "id:6",
      "--",
      "/mbpr",
    ]);
    expect(buildKittyGetTextArgs("/tmp/kitty.sock", 6)).toEqual([
      "@",
      "--to",
      "unix:/tmp/kitty.sock",
      "get-text",
      "--match",
      "id:6",
      "--extent",
      "screen",
    ]);
    expect(buildKittyFocusWindowArgs("/tmp/kitty.sock", 6)).toEqual([
      "@",
      "--to",
      "unix:/tmp/kitty.sock",
      "focus-window",
      "--match",
      "id:6",
    ]);
  });
});
