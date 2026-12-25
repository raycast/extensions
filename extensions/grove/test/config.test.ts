import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defaultConfigText, loadConfig, parseConfig } from "../src/core/config";
import { fakeAbsolute, TempDir } from "./helpers/temp";

const temps: TempDir[] = [];
function temp(): TempDir {
  const t = new TempDir();
  temps.push(t);
  return t;
}
afterEach(() => temps.splice(0).forEach((t) => t.dispose()));

/** A JSON string literal for a path that is absolute on this platform. */
const json = (p: string) => JSON.stringify(p);

describe("loadConfig", () => {
  it("creates the default file when it is missing", () => {
    const dir = temp().combine("Grove");

    const result = loadConfig(dir);

    expect(fs.existsSync(path.join(dir, "grove.json"))).toBe(true);
    expect(result.problems).toEqual([]);
    const config = result.config!;
    expect(config.catalog).toHaveLength(1);
    const entry = config.catalog[0];
    expect(entry.path).toBe(process.platform === "win32" ? "D:\\src" : path.join(os.homedir(), "src"));
    expect(entry.patterns).toBe("*.sln;*.slnx");
    expect(entry.depth).toBe(10);
    expect(entry.folders).toBe("repoRoots");
    expect(entry.exclude).toEqual([]);
    expect(config.skipFolderNames).toEqual(["bin", "obj", "node_modules", ".git", ".vs", "packages"]);
    expect(config.openWith[0]).toMatchObject({ pattern: "*.code-workspace", default: true });
  });

  it.each(["win32", "darwin"] as const)("writes a valid default for %s", (platform) => {
    const result = parseConfig(defaultConfigText(platform), { platform, env: {}, home: fakeAbsolute("home") });
    expect(result.problems).toEqual([]);
    expect(result.config!.openWith.length).toBeGreaterThan(0);
    if (platform === "win32") {
      expect(result.config!.openWith.map((r) => [r.pattern, r.command, r.args, r.default])).toEqual([
        ["*.code-workspace", "code", '"{path}"', true],
        ["*.ps1", "wt.exe", '-d "{dir}" pwsh -NoExit -File "{path}"', false],
      ]);
    }
  });

  it("reads an existing file without overwriting it", () => {
    const t = temp();
    const code = fakeAbsolute("code");
    const file = t.file("Grove/grove.json", `{ "catalog": [ { "path": ${json(code)}, "patterns": "*.ps1" } ] }`);
    const before = fs.readFileSync(file, "utf8");

    const result = loadConfig(t.combine("Grove"));

    expect(result.config!.catalog[0].path).toBe(code);
    expect(fs.readFileSync(file, "utf8")).toBe(before);
  });
});

describe("parseConfig", () => {
  it("accepts comments and trailing commas", () => {
    const result = parseConfig(`
// leading comment
{
  "catalog": [
    { "path": ${json(fakeAbsolute("a"))}, "patterns": "*.sln", /* inline */ },
  ],
}
`);
    expect(result.problems).toEqual([]);
    expect(result.config!.catalog).toHaveLength(1);
  });

  it("reports the line and column of syntax errors", () => {
    const result = parseConfig(`{
  "catalog": [
    { "path": "a" "patterns": "*.sln" }
  ]
}`);
    expect(result.config).toBeNull();
    expect(result.problems).toEqual([
      `grove.json line 3, column 19: Unexpected '"' where ',' or '}' was expected after a property value.`,
    ]);
  });

  it("explains a single backslash in a Windows path", () => {
    const result = parseConfig(`{ "catalog": [ { "path": "D:\\src" } ] }`);
    expect(result.problems[0]).toMatch(/^grove.json line 1, column 29: Invalid escape "\\s" in a string/);
  });

  it("rejects unknown properties so typos are noticed", () => {
    const result = parseConfig(`{ "catalog": [ { "path": "a", "patern": "*.sln" } ] }`);
    expect(result.config).toBeNull();
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatch(
      /^grove.json line 1, column 31 \(at \$\.catalog\[0\]\.patern\): Unknown property "patern"\./,
    );
  });

  it("reports values of the wrong type with their location", () => {
    expect(parseConfig(`{ "catalog": [ { "path": "a", "depth": "3" } ] }`).problems).toEqual([
      "grove.json line 1, column 40 (at $.catalog[0].depth): Expected a whole number.",
    ]);
    expect(parseConfig(`{ "catalog": [ { "path": "a", "folders": "some" } ] }`).problems[0]).toContain(
      'Expected "none", "repoRoots" or "all".',
    );
    expect(parseConfig(`{ "catalog": {} }`).problems[0]).toContain("(at $.catalog): Expected a list");
  });

  it("drops invalid entries and keeps the rest", () => {
    const result = parseConfig(`
{
  "catalog": [
    { "path": "", "patterns": "*.sln" },
    { "path": ${json(fakeAbsolute("ok"))}, "patterns": "*.sln" },
    { "path": ${json(fakeAbsolute("neg"))}, "patterns": "*.sln", "depth": -1 },
    { "path": ${json(fakeAbsolute("nopatterns"))}, "patterns": " ; " },
    null
  ],
  "openWith": [
    { "pattern": "*.ps1", "command": "" },
    { "pattern": "*.txt", "command": "notepad.exe" }
  ]
}`);
    expect(result.config!.catalog.map((e) => e.path)).toEqual([fakeAbsolute("ok")]);
    expect(result.config!.openWith).toHaveLength(1);
    expect(result.config!.openWith[0].name).toBe("Open with notepad");
    expect(result.problems).toEqual([
      'catalog[0]: "path" is missing.',
      'catalog[2]: "depth" must be 0 or more.',
      'catalog[3]: "patterns" is missing.',
      "catalog[4]: entry is empty",
      'openWith[0]: "command" is missing.',
    ]);
  });

  it("allows no patterns when all folders are results", () => {
    const result = parseConfig(`{ "catalog": [ { "path": ${json(fakeAbsolute("a"))}, "folders": "all" } ] }`);
    expect(result.problems).toEqual([]);
    expect(result.config!.catalog[0].folders).toBe("all");
  });

  it.each(["none", "repoRoots", "all"])("reads folder mode %s", (mode) => {
    const result = parseConfig(
      `{ "catalog": [ { "path": ${json(fakeAbsolute("a"))}, "patterns": "*", "folders": "${mode}" } ] }`,
    );
    expect(result.config!.catalog[0].folders).toBe(mode);
  });

  it("fills in defaults for omitted fields", () => {
    const result = parseConfig(`{ "catalog": [ { "path": ${json(fakeAbsolute("a"))}, "patterns": "*" } ] }`);
    expect(result.config).toEqual({
      catalog: [{ path: fakeAbsolute("a"), patterns: "*", depth: 4, folders: "repoRoots", exclude: [] }],
      skipFolderNames: [],
      openWith: [],
    });
  });

  it("expands environment variables and normalizes paths", () => {
    const home = fakeAbsolute("Users", "someone");
    const result =
      process.platform === "win32"
        ? parseConfig(
            `{ "catalog": [ { "path": "%USERPROFILE%/source/", "patterns": "*.sln", "exclude": ["%USERPROFILE%\\\\source\\\\big\\\\", " "] } ] }`,
            { env: { USERPROFILE: home } },
          )
        : parseConfig(
            `{ "catalog": [ { "path": "~/source/", "patterns": "*.sln", "exclude": ["$HOME/source/big/", " "] } ] }`,
            { env: { HOME: home }, home },
          );
    const entry = result.config!.catalog[0];
    expect(entry.path).toBe(path.join(home, "source"));
    expect(entry.exclude).toEqual([path.join(home, "source", "big")]);
  });

  it("trims skipped folder names and drops blank ones", () => {
    const result = parseConfig(`{ "skipFolderNames": [" bin ", "", null, "obj"] }`);
    expect(result.config!.skipFolderNames).toEqual(["bin", "obj"]);
  });

  it("treats a null document as empty", () => {
    expect(parseConfig("null")).toEqual({ config: null, problems: ["grove.json is empty."] });
    expect(parseConfig("  // nothing\n").problems[0]).toMatch(
      /^grove.json line 2, column 1: The file has no JSON value/,
    );
  });
});
