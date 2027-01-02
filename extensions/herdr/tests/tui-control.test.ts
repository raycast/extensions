import { describe, expect, it, vi } from "vitest";

vi.mock("@raycast/api", () => import("./helpers/raycast-api-for-tui"));

import { activateEndpointInExistingTui, findKittyTui, matchKittyTui } from "../src/lib/tui-control";
import { navigatorSearchFocused } from "../src/lib/herdr-navigator";
import type { HerdrTarget } from "../src/lib/types";

const target: HerdrTarget = {
  kind: "machine",
  key: "machine:m1",
  label: "mbpr",
  session: "default",
  machineId: "m1",
  machineTarget: "mbpr",
};

function screen(rows: string[], query = "mbpr"): string {
  return [
    "          ┌─ Go to ───────────────────────────────────────────────────────────────┐           ",
    `          │ / ${query}                                                  2 terminals│           `,
    "          │──────────────────────────────────────────────────────────────────────│           ",
    ...rows.map((row) => `          │${row.padEnd(69)}│           `),
    "          │                                                                      │           ",
    "          │                                                                      │           ",
    "          │ home / 1 / w1:p1                                                     │           ",
    "          │ /Users/sam                                                           │           ",
    "          │ search type · move ↑↓/ctrl+n/p · open enter · back esc                │           ",
    "          └──────────────────────────────────────────────────────────────────────┘           ",
  ].join("\n");
}

const tui = {
  socket: "/tmp/kitty-test.sock",
  window: { id: 6, pid: 100, foregroundPids: [200], title: "herdr" },
};

interface Call {
  args: string[];
}

function scriptedCapture(handler: (args: string[], call: number) => string | undefined) {
  const calls: Call[] = [];
  const capture = async (_path: string, args: string[]) => {
    calls.push({ args });
    const result = handler(args, calls.length - 1);
    if (result === undefined) throw new Error("failed");
    return result;
  };
  return { calls, capture };
}

describe("findKittyTui", () => {
  it("selects the kitty window running the local TUI pid", async () => {
    const listing = JSON.stringify([
      {
        tabs: [
          {
            windows: [
              { id: 1, pid: 10, foreground_processes: [{ pid: 11 }] },
              { id: 6, pid: 100, foreground_processes: [{ pid: 200 }] },
            ],
          },
        ],
      },
    ]);
    const { capture } = scriptedCapture(() => listing);
    const found = await findKittyTui("/kitty", [{ pid: "200", tty: "/dev/ttys001" }], ["s"], capture);
    expect(found).toMatchObject({ socket: "s", window: { id: 6 } });
  });

  it("returns undefined when no local TUI is in any kitty window", async () => {
    const { capture } = scriptedCapture(() => JSON.stringify([{ tabs: [] }]));
    expect(await findKittyTui("/kitty", [{ pid: "200", tty: "/dev/ttys001" }], ["s"], capture)).toBeUndefined();
  });
});

describe("matchKittyTui", () => {
  it("matches the first local client found in kitty", () => {
    const windows = [
      { id: 1, pid: 10, foregroundPids: [11] },
      { id: 2, pid: 20, foregroundPids: [21] },
    ];
    expect(matchKittyTui(windows, ["21", "11"])).toEqual({ window: windows[1], pid: "21" });
    expect(matchKittyTui(windows, ["99"])).toBeUndefined();
  });
});

describe("navigatorSearchFocused", () => {
  it("reads the search footer", () => {
    expect(navigatorSearchFocused(screen([" mbpr"]))).toBe(true);
    expect(navigatorSearchFocused("ordinary pane")).toBe(false);
  });
});

describe("activateEndpointInExistingTui", () => {
  const configPath = "/does/not/exist";

  it("opens the navigator, searches, moves to the machine row, and accepts", async () => {
    const navigator = screen([
      " Local",
      "   notes",
      "   └─ ◆ · notes                                              terminal    shell",
      " mbpr                                                                    ● online",
      "   remote",
      "   └─ ◆ · remote                                             omp         working",
    ]);
    const captureCalls: Call[] = [];
    let getTextCount = 0;
    const { capture } = scriptedCapture((args) => {
      if (args.includes("machine") && args.includes("list")) {
        return JSON.stringify([
          { id: "m1", label: "mbpr", target: "mbpr", session: "default", enabled: true, selected: true },
        ]);
      }
      if (args.includes("get-text")) {
        getTextCount += 1;
        if (getTextCount === 1)
          return screen([
            " Local",
            "   notes",
            "   └─ ◆ · notes                                              terminal    shell",
          ]);
        if (getTextCount === 2) return screen([" Local"], "");
        return navigator;
      }
      return "";
    });
    const wrapped = async (path: string, args: string[]) => {
      captureCalls.push({ args });
      return capture(path, args);
    };

    const result = await activateEndpointInExistingTui({
      target,
      kittyPath: "/kitty",
      configPath,
      tui,
      capture: wrapped,
    });

    expect(result).toBe("switched");
    const sentKeys = captureCalls.filter((call) => call.args.includes("send-key")).map((call) => call.args);
    expect(sentKeys).toContainEqual(expect.arrayContaining(["ctrl+b"]));
    expect(sentKeys).toContainEqual(expect.arrayContaining(["g"]));
    expect(sentKeys).toContainEqual(expect.arrayContaining(["down"]));
    expect(sentKeys.at(-1)).toContain("enter");
    // Regression: kitty sends one invocation as a chord. Prefix bindings must
    // be separate invocations so ctrl+b is pressed/released before `g`.
    expect(
      sentKeys.every((args) => {
        const keyArgs = args.slice(args.indexOf("id:6") + 1);
        return keyArgs.length === 1;
      }),
    ).toBe(true);
    const texts = captureCalls.filter((call) => call.args.includes("send-text")).map((call) => call.args.at(-1));
    expect(texts).toEqual(["/", "mbpr"]);
  });

  it("returns unavailable and closes the navigator when the target is missing", async () => {
    const { calls, capture } = scriptedCapture((args) => {
      if (args.includes("get-text"))
        return screen([
          " Local",
          "   notes",
          "   └─ ◆ · notes                                              terminal    shell",
        ]);
      return "";
    });

    const result = await activateEndpointInExistingTui({
      target,
      kittyPath: "/kitty",
      configPath,
      tui,
      capture,
    });

    expect(result).toBe("unavailable");
    const sentKeys = calls.filter((call) => call.args.includes("send-key")).map((call) => call.args);
    expect(sentKeys.filter((args) => args.includes("escape")).length).toBeGreaterThanOrEqual(3);
  });

  it("returns unavailable if the navigator never opens", async () => {
    const { capture } = scriptedCapture((args) => (args.includes("get-text") ? "plain pane" : ""));
    const result = await activateEndpointInExistingTui({
      target,
      kittyPath: "/kitty",
      configPath,
      tui,
      capture,
    });
    expect(result).toBe("unavailable");
  });
});
