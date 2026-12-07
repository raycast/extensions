import { describe, expect, it } from "vitest";
import { schemaAt } from "../src/lib/schema";
import {
  editorFor,
  formatStringMap,
  humanizeKey,
  joinCommand,
  parseNumberInput,
  parseStringList,
  parseStringMap,
  previewValue,
  splitCommand,
} from "../src/lib/values";
import { loadBundledSchema } from "./helpers";

const schema = loadBundledSchema("config");
const cli = loadBundledSchema("cli");
const editor = (s: typeof schema, key: string, value?: unknown) => editorFor(s, s.properties![key], value);

describe("editorFor", () => {
  it("picks native editors for simple settings", () => {
    expect(editor(schema, "snapshots").kind).toBe("boolean");
    expect(editor(schema, "share").kind).toBe("enum");
    expect(editor(schema, "shell").kind).toBe("text");
    expect(editor(schema, "instructions").kind).toBe("string-list");
  });

  it("lists nested settings as fields", () => {
    expect(editor(schema, "compaction").kind).toBe("fields");
    expect(editor(cli, "theme").kind).toBe("fields");
    expect(editor(cli, "session").kind).toBe("fields");
  });

  it("follows the current value in unions", () => {
    expect(editor(schema, "model", "a/b").kind).toBe("text");
    expect(editor(schema, "formatter", true)).toMatchObject({ kind: "boolean", hasAlternatives: true });
    expect(editor(schema, "formatter", { prettier: { disabled: true } }).kind).toBe("entries");
    expect(editor(schema, "formatter", true).alternatives).toContain("entries");
  });

  it("lists maps as entries and string maps as text", () => {
    expect(editor(schema, "providers").kind).toBe("entries");
    expect(editor(schema, "agents").kind).toBe("entries");
    expect(editor(schema, "commands").kind).toBe("entries");
    const servers = schemaAt(schema, ["mcp", "servers"], {});
    expect(servers && editorFor(schema, servers, undefined).kind).toBe("entries");
    const env = schemaAt(schema, ["mcp", "servers", "x", "environment"], {
      mcp: { servers: { x: { type: "local" } } },
    });
    expect(env && editorFor(schema, env, undefined).kind).toBe("string-map");
  });

  it("recognizes permission rules and other lists", () => {
    expect(editor(schema, "permissions").kind).toBe("rules");
    expect(editor(schema, "policies").kind).toBe("rules");
    expect(editor(schema, "plugins").kind).toBe("items");
  });

  it("handles nullable leaves inside nested objects", () => {
    const node = schemaAt(cli, ["theme", "mode"], {});
    expect(node && editorFor(cli, node, undefined).kind).toBe("enum");
  });
});

describe("display helpers", () => {
  it("humanizes keys", () => {
    expect(humanizeKey("tool_output")).toBe("Tool Output");
    expect(humanizeKey("mcp")).toBe("MCP");
    expect(humanizeKey("logLevel")).toBe("Log Level");
    expect(humanizeKey("app.exit")).toBe("app.exit");
  });

  it("previews values on one line", () => {
    expect(previewValue(undefined)).toBe("Not set");
    expect(previewValue(true)).toBe("On");
    expect(previewValue(["a", "b"])).toBe("a, b");
    expect(previewValue([{}, {}])).toBe("2 items");
    expect(previewValue({ a: 1 })).toBe("1 setting");
    expect(previewValue("x".repeat(100)).length).toBe(48);
  });
});

describe("input parsing", () => {
  it("parses one entry per line", () => {
    expect(parseStringList(" a \n\n b\n")).toEqual(["a", "b"]);
    expect(parseStringList("  \n")).toBeUndefined();
  });

  it("checks number bounds", () => {
    expect(parseNumberInput("", {}, true)).toEqual({ value: undefined });
    expect(parseNumberInput("1.5", {}, true).error).toMatch(/whole/);
    expect(parseNumberInput("0", { exclusiveMinimum: 0 }, true).error).toMatch(/greater than 0/);
    expect(parseNumberInput("12", { maximum: 10 }, false).error).toMatch(/at most 10/);
    expect(parseNumberInput(" 42 ", {}, true)).toEqual({ value: 42 });
  });
});

describe("union branch choice", () => {
  const keybind = (value?: unknown) => {
    const node = schemaAt(cli, ["keybinds", "app.exit"], { keybinds: {} });
    return editorFor(cli, node!, value).kind;
  };

  it("prefers a general text editor over single-value shorthands", () => {
    expect(editor(schema, "model").kind).toBe("text");
    expect(keybind()).toBe("text");
    expect(keybind("none")).toBe("text");
    expect(keybind(false)).toBe("enum");
    expect(keybind(["ctrl+c", "ctrl+d"])).toBe("items");
  });

  it("prefers nested fields over a lone constant", () => {
    expect(editor(schema, "websearch").kind).toBe("fields");
    expect(editor(schema, "websearch", false).kind).toBe("enum");
  });
});

describe("string maps and commands", () => {
  it("round-trips NAME=value lines", () => {
    const value = { A: "1", TOKEN: "{env:T}" };
    expect(parseStringMap(formatStringMap(value))).toEqual({ value });
    expect(parseStringMap("X-Org: 1", ":")).toEqual({ value: { "X-Org": "1" } });
    expect(parseStringMap("nonsense").error).toBeDefined();
    expect(parseStringMap("  ")).toEqual({ value: undefined });
  });

  it("splits and joins command lines", () => {
    expect(splitCommand(`bunx @playwright/mcp --flag "a b" 'c d' e\\ f ""`)).toEqual([
      "bunx",
      "@playwright/mcp",
      "--flag",
      "a b",
      "c d",
      "e f",
      "",
    ]);
    for (const args of [["npx", "-y", "it's here", 'say "hi"', ""], ["single"]]) {
      expect(splitCommand(joinCommand(args))).toEqual(args);
    }
  });
});

describe("editors for object unions", () => {
  const config = loadBundledSchema("config");
  it("edits a local reference with the local reference fields", () => {
    const refs = config.properties!.references as { additionalProperties: never };
    const ed = editorFor(config, refs.additionalProperties, { path: "./docs" });
    expect(JSON.stringify(ed.info.node)).toContain('"path"');
    expect(JSON.stringify(ed.info.node)).not.toContain('"repository"');
  });
});
