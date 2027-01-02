import { describe, expect, it } from "vitest";
import {
  kittyKeySequence,
  navigatorMovement,
  navigatorSearchFocused,
  navigatorShowsQuery,
  parseHerdrKeys,
  parseNavigatorScreen,
} from "../src/lib/herdr-navigator";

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
    "          │ ↑↓/j/k rows · ←→ workspace · / search · a/b/w/i/d filter · enter open │           ",
    "          └──────────────────────────────────────────────────────────────────────┘           ",
  ].join("\n");
}

describe("parseNavigatorScreen", () => {
  it("handles CRLF and extra spaces around the keys table", () => {
    expect(parseHerdrKeys('[keys]\r\n  prefix  =  "ctrl+b"  \r\ngoto = "prefix+g"\r\n')).toEqual({
      prefix: "ctrl+b",
      goto: "prefix+g",
    });
  });

  it("reads machine, workspace, and pane rows from the rendered navigator", () => {
    const model = parseNavigatorScreen(
      screen([
        " Local",
        "   home",
        "   └─ ◆ · home                                              terminal    shell",
        " mbpr                                                                    ● online",
        "   remote",
        "   └─ ◆ · remote                                            omp         working",
      ]),
      "mbpr",
    );

    expect(model.rows).toEqual([
      { kind: "machine", label: "Local" },
      { kind: "workspace", label: "home" },
      { kind: "pane", label: "◆ · home" },
      { kind: "machine", label: "mbpr" },
      { kind: "workspace", label: "remote" },
      { kind: "pane", label: "◆ · remote" },
    ]);
    expect(model.defaultSelectedIndex).toBe(2);
    expect(model.targetIndex).toBe(3);
    expect(navigatorMovement(model)).toEqual({ direction: "down", count: 1 });
  });

  it("navigates up to a target machine above the first pane", () => {
    const model = parseNavigatorScreen(
      screen([" Local", "   notes", "   └─ ◆ · notes                                              terminal    shell"]),
      "Local",
    );

    expect(model.rows).toEqual([
      { kind: "machine", label: "Local" },
      { kind: "workspace", label: "notes" },
      { kind: "pane", label: "◆ · notes" },
    ]);
    expect(model.defaultSelectedIndex).toBe(2);
    expect(model.targetIndex).toBe(0);
    expect(navigatorMovement(model)).toEqual({ direction: "up", count: 2 });
  });

  it("does not target duplicate machine labels", () => {
    const model = parseNavigatorScreen(
      screen([" mbpr", " mbpr", "   └─ ◆ · remote                                             omp         working"]),
      "mbpr",
    );
    expect(model.targetIndex).toBeUndefined();
    expect(navigatorMovement(model)).toBeUndefined();
  });

  it("ignores non-navigator screens", () => {
    expect(parseNavigatorScreen("shell prompt", "mbpr").rows).toEqual([]);
    expect(navigatorMovement(parseNavigatorScreen("shell prompt", "mbpr"))).toBeUndefined();
  });
});

describe("navigator state", () => {
  it("detects the search-focused footer", () => {
    expect(navigatorSearchFocused(" search type · move ↑↓/ctrl+n/p")).toBe(true);
    expect(navigatorSearchFocused("↑↓/j/k rows · ←→ workspace")).toBe(false);
  });

  it("detects the query on the search line", () => {
    expect(navigatorShowsQuery(screen([" mbpr"], "mbpr"), "mbpr")).toBe(true);
    expect(navigatorShowsQuery(screen([" mbpr"], "other"), "mbpr")).toBe(false);
  });
});

describe("parseHerdrKeys", () => {
  it("reads prefix and goto, including arrays", () => {
    const keys = parseHerdrKeys(`
[keys]
prefix = ["ctrl+b", "f12"]
goto = "prefix+g"
`);
    expect(keys).toEqual({ prefix: "ctrl+b", goto: "prefix+g" });
  });

  it("uses Herdr's defaults when the keys section omits them", () => {
    expect(parseHerdrKeys('[keys]\nfocus_agent = "prefix+alt+1..9"\n')).toEqual({
      prefix: "ctrl+b",
      goto: "prefix+g",
    });
    expect(parseHerdrKeys("")).toEqual({ prefix: "ctrl+b", goto: "prefix+g" });
  });
});

describe("kittyKeySequence", () => {
  it("splits a prefix binding into two key presses", () => {
    expect(kittyKeySequence("prefix+g", "ctrl+b")).toEqual(["ctrl+b", "g"]);
  });

  it("supports direct modified bindings", () => {
    expect(kittyKeySequence("alt+shift+1", "ctrl+b")).toEqual(["alt+shift+1"]);
  });

  it("rejects bindings it cannot address safely", () => {
    expect(kittyKeySequence("prefix+1..9", "ctrl+b")).toBeUndefined();
    expect(kittyKeySequence("prefix+madeup", "ctrl+b")).toBeUndefined();
  });
});
