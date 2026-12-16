import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as exec from "./exec";
import type { MiseLocation } from "./locate";
import {
  parseRemovedConfigError,
  parseToolRequest,
  readToolRequest,
  removedBackendTools,
  removedConfigSummary,
  switchToGithub,
  ubiRemoved,
} from "./removed";

const location: MiseLocation = { path: "/bin/sh", env: { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1" } };
const ripgrep = {
  name: "ubi:BurntSushi/ripgrep",
  configFile: "/Users/me/.config/mise/config.toml",
  replacement: "github:BurntSushi/ripgrep",
};

describe("ubiRemoved", () => {
  it("is true from mise 2026.11.15 and false before it or when the version is unknown", () => {
    expect(ubiRemoved({ ...location, version: { version: "2026.11.15" } })).toBe(true);
    expect(ubiRemoved({ ...location, version: { version: "2026.11.14" } })).toBe(false);
    expect(ubiRemoved(location)).toBe(false);
  });
});

describe("removedBackendTools", () => {
  it("finds every ubi: tool in each config file and names its github: replacement", () => {
    expect(
      removedBackendTools([
        { path: ripgrep.configFile, tools: ["jq", "ubi:BurntSushi/ripgrep"] },
        { path: "/Users/me/.config/mise/conf.d/cli.toml", tools: ["ubi:sharkdp/fd", "github:cli/cli"] },
      ]),
    ).toEqual([
      ripgrep,
      {
        name: "ubi:sharkdp/fd",
        configFile: "/Users/me/.config/mise/conf.d/cli.toml",
        replacement: "github:sharkdp/fd",
      },
    ]);
  });
});

describe("parseToolRequest", () => {
  // Both read from `mise config get` 2026.12.5.
  it("reads a bare version", () => {
    expect(parseToolRequest("latest\n")).toEqual({ version: "latest" });
    expect(parseToolRequest("14\n")).toEqual({ version: "14" });
  });

  it("treats a table with options as something to move by hand", () => {
    expect(parseToolRequest('version = "14"\nexe = "rg"\n\n')).toEqual({ options: 'version = "14"\nexe = "rg"' });
    expect(parseToolRequest('["14", "15"]\n')).toEqual({ options: '["14", "15"]' });
  });
});

describe("readToolRequest", () => {
  it("reads the entry from the file that declares it, quoting the key", async () => {
    const runMise = vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "14\n", stderr: "" });
    expect(await readToolRequest(location, ripgrep)).toEqual({ version: "14" });
    expect(runMise).toHaveBeenCalledWith(location, [
      "config",
      "get",
      "--file",
      ripgrep.configFile,
      'tools."ubi:BurntSushi/ripgrep"',
    ]);
  });

  it("fails with mise's error", async () => {
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 1, stdout: "", stderr: "mise ERROR Key not found" });
    await expect(readToolRequest(location, ripgrep)).rejects.toThrow("Key not found");
  });
});

describe("switchToGithub", () => {
  it("adds the github: tool at the same version before removing the ubi: one from the same file", () => {
    expect(switchToGithub(ripgrep, "14")).toMatchObject({
      args: ["use", "--path", ripgrep.configFile, "github:BurntSushi/ripgrep@14"],
      andThen: [["unuse", "--path", ripgrep.configFile, "ubi:BurntSushi/ripgrep"]],
    });
  });
});

// Each fixture is the stderr of `mise ls --json` 2026.12.8 with NO_COLOR=1, run against
// ~/.config/mise/config.toml holding the config beside it.
const stderrOf = (name: string) => readFileSync(join(__dirname, "fixtures", `config-${name}-stderr.txt`), "utf8");
const home = "/Users/me";
const configFile = "/Users/me/.config/mise/config.toml";
const unreadable = () => undefined;
const valueForm = { removed: "_.file = { value = … }", replacement: "_.file = { path = … }" };
const valuesForm = { removed: "_.file = { values = […] }", replacement: "_.file = { path = […] }" };

describe("parseRemovedConfigError", () => {
  it.each([
    ["env-mise", '[env]\nmise.file = "a.env"\n', { removed: "env.mise.*", replacement: "env._.*" }],
    ["vars-mise", '[vars]\nmise.file = "a.env"\n', { removed: "vars.mise.*", replacement: "vars._.*" }],
    ["env-value", '[env]\n_.file = { value = "a.env" }\n', valueForm],
    ["env-values", '[env]\n_.file = { values = ["a.env", "b.env"] }\n', valuesForm],
    ["vars-value", '[vars]\n_.file = { value = "a.env" }\n', valueForm],
    ["vars-values", '[vars]\n_.file = { values = ["a.env", "b.env"] }\n', valuesForm],
    [
      "env-source-table",
      '[env._.source]\nvalue = "a.sh"\nredact = true\n',
      { removed: "_.source = { value = … }", replacement: "_.source = { path = … }" },
    ],
  ])("names the file and the removed form in the %s report", (name, config, form) => {
    const read = vi.fn((path: string) => (path === configFile ? config : undefined));
    expect(parseRemovedConfigError(stderrOf(name), home, read)).toEqual({ configFile, forms: [form] });
  });

  it("reads the key from the report's excerpt when it shows it, and from the file otherwise", () => {
    expect(parseRemovedConfigError(stderrOf("env-values"), home, unreadable)).toEqual({
      configFile,
      forms: [valuesForm],
    });
    // A [vars] report points at the table header; this one is short enough to show the next line too.
    const headerOnly = stderrOf("vars-value").replace(/^ 2 │.*$/m, "");
    expect(parseRemovedConfigError(headerOnly, home, unreadable)).toBeUndefined();
    expect(parseRemovedConfigError(headerOnly, home, () => '[vars]\n_.file = { value = "a.env" }\n')).toEqual({
      configFile,
      forms: [valueForm],
    });
  });

  it("finds the directive deep in a table, among ordinary variables, and keeps a path outside home", () => {
    const stderr = stderrOf("vars-value")
      .replace("~/.config/mise/config.toml", "/etc/mise/config.toml")
      .replace(/^ 2 │.*$/m, "");
    const config = [
      "[env]",
      'SECRET = { value = "s3cret", redact = true }',
      '_.path = { path = "bin" }',
      '_.file = [{ path = "a.env" }, { value = "b.env" }]',
      "[[vars._.source]]",
      'values = ["a.sh"]',
    ].join("\n");
    expect(parseRemovedConfigError(stderr, home, () => config)).toEqual({
      configFile: "/etc/mise/config.toml",
      forms: [valueForm, { removed: "_.source = { values = […] }", replacement: "_.source = { path = […] }" }],
    });
  });

  it("ignores an unrelated parse error", () => {
    expect(parseRemovedConfigError(stderrOf("unclosed-table"), home, () => '[tools\njq = "1"\n')).toBeUndefined();
  });

  it("ignores a directive table that mise rejects for another key", () => {
    const config = '[env]\n_.file = { bogus = "a.env" }\n';
    expect(parseRemovedConfigError(stderrOf("unknown-directive-field"), home, () => config)).toBeUndefined();
  });

  it("does not flag value in an ordinary variable table, which still parses", () => {
    // mise 2026.12.8 exits 0 with empty stderr on this config.
    const config = '[env]\nSECRET = { value = "s3cret", redact = true }\n';
    expect(parseRemovedConfigError("", home, () => config)).toBeUndefined();
    const stderr = stderrOf("unknown-directive-field");
    expect(parseRemovedConfigError(stderr, home, () => `${config}_.file = { bogus = "a.env" }\n`)).toBeUndefined();
  });

  it("ignores mise 2026.11's deprecation warnings", () => {
    const warning =
      "mise WARN  deprecated [config.directive.value]: `value` in built-in `file`, `path`, and `source` directive objects is deprecated. Use `path` instead. This will be removed in mise 2026.12.0.";
    expect(parseRemovedConfigError(warning, home, () => '[env]\n_.file = { value = "a.env" }\n')).toBeUndefined();
  });
});

describe("removedConfigSummary", () => {
  it("shortens the home directory and lists each replacement", () => {
    expect(removedConfigSummary({ configFile, forms: [valueForm, valuesForm] }, home)).toBe(
      "~/.config/mise/config.toml: replace _.file = { value = … } with _.file = { path = … }; replace _.file = { values = […] } with _.file = { path = […] }",
    );
  });
});
