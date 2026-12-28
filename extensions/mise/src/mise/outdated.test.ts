import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as exec from "./exec";
import { MiseOutputError } from "./exec";
import {
  listOutdated,
  outdatedSubtitle,
  outdatedVersions,
  parseDeprecated,
  parseOutdated,
  parseUnchecked,
} from "./outdated";
import fixture from "./fixtures/outdated.json";
import inactiveFixture from "./fixtures/outdated-inactive.json";
import notInstalledFixture from "./fixtures/outdated-not-installed.json";

// mise 2026.11.0's stderr from `mise outdated --json` when two asdf plugins' list-all failed.
const uncheckedStderr = readFileSync(join(__dirname, "fixtures/outdated-unchecked-stderr.txt"), "utf8");
// mise 2026.12.21's stderr from `mise outdated --global --json` with three deprecated tools, and a
// config that also uses [alias] and env_file.
const deprecatedStderr = readFileSync(join(__dirname, "fixtures/outdated-deprecated-stderr.txt"), "utf8");

describe("parseOutdated", () => {
  const { tools } = parseOutdated(fixture);

  it("keeps the tool names as mise outdated keys, backend prefixes included", () => {
    expect(tools.map((t) => t.name)).toEqual(["gh", "npm:wrangler", "opencode", "usage"]);
  });

  it("maps requested, current, latest, release URL and source path", () => {
    expect(tools[0]).toEqual({
      name: "gh",
      requested: "latest",
      current: "2.100.0",
      latest: "2.101.0",
      releaseUrl: "https://github.com/cli/cli/releases/tag/v2.101.0",
      sourcePath: "/Users/me/.config/mise/config.local.toml",
    });
  });

  it("leaves releaseUrl out when a backend does not report it", () => {
    const wrangler = tools.find((t) => t.name === "npm:wrangler");
    expect(wrangler).toMatchObject({ latest: "4.131.2" });
    expect(wrangler).not.toHaveProperty("releaseUrl");
  });

  it("leaves sourcePath out for the inactive installs --inactive adds, whose source is unknown", () => {
    const [gh, jq] = parseOutdated(inactiveFixture).tools;
    expect(gh).toEqual({
      name: "gh",
      requested: "2.99.0",
      current: "2.99.0",
      latest: "2.101.0",
      releaseUrl: "https://github.com/cli/cli/releases/tag/v2.101.0",
    });
    expect(jq).not.toHaveProperty("sourcePath");
  });

  it("leaves current out when mise reports null because the requested version is not installed", () => {
    expect(parseOutdated(notInstalledFixture).tools).toEqual([
      {
        name: "jq",
        requested: "1.7",
        latest: "1.7",
        releaseUrl: "https://github.com/jqlang/jq/releases/tag/jq-1.7",
        sourcePath: "/tmp/mise-issue7/config/config.toml",
      },
      { name: "node", requested: "lts", latest: "26.13.0", sourcePath: "/tmp/mise-issue7/config/config.toml" },
    ]);
  });

  it("returns empty lists when nothing is outdated and mise warned about nothing", () => {
    expect(parseOutdated({}, "")).toEqual({ tools: [], unchecked: [], deprecated: [] });
  });

  it("reports the tools named in the stderr warning even though the JSON is empty", () => {
    expect(parseOutdated({}, uncheckedStderr)).toEqual({
      tools: [],
      unchecked: [
        { name: "asdf:unreachable", version: "1.0.0" },
        { name: "asdf:broken", version: "1.0.0" },
      ],
      deprecated: [],
    });
  });

  it("reports the deprecated tools named on stderr even though none is outdated", () => {
    const { tools, deprecated } = parseOutdated({}, deprecatedStderr);
    expect(tools).toEqual([]);
    expect(deprecated?.map((t) => t.name)).toEqual(["actionlint", "jactionlint", "localstack"]);
  });

  it("keeps a malformed entry by name, logs it, and still parses the rest", () => {
    const [gh] = parseOutdated(fixture).tools;
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const raw = { gh: fixture.gh, broken: { name: "broken", current: "1" }, nosource: { requested: "1", latest: "2" } };
    expect(parseOutdated(raw).tools).toEqual([
      gh,
      { name: "broken", malformed: true },
      { name: "nosource", malformed: true },
    ]);
    expect(log.mock.calls.map(([message]) => message)).toEqual([
      "mise outdated: broken is malformed",
      "mise outdated: nosource is malformed",
    ]);
  });

  it("throws MiseOutputError when the output is not an object keyed by tool", () => {
    expect(() => parseOutdated([])).toThrow(MiseOutputError);
    expect(() => parseOutdated(null)).toThrow(MiseOutputError);
  });
});

describe("parseOutdated skills", () => {
  it("leaves out the skills mise 2026.12.4 lists next to tools, since upgrade can't take them by name", () => {
    const skill = { name: "review", requested: "main", current: null, bump: null, latest: "v2", source: {} };
    const { tools } = parseOutdated({
      jq: { ...fixture.gh, name: "jq" },
      "skill:review": skill,
      "skill:review:global": skill,
    });
    expect(tools.map((t) => t.name)).toEqual(["jq"]);
  });

  it("leaves out the bootstrap plugins mise 2026.12.17 lists next to tools", () => {
    const plugin = { name: "vfox-npm", requested: "1.0.0", current: "1.0.0", bump: null, latest: "1.1.0", source: {} };
    const { tools } = parseOutdated({ jq: { ...fixture.gh, name: "jq" }, "plugin:vfox-npm": plugin });
    expect(tools.map((t) => t.name)).toEqual(["jq"]);
  });
});

describe("outdatedVersions", () => {
  it("reads current → latest", () => {
    expect(outdatedVersions(parseOutdated(fixture).tools[0])).toBe("2.100.0 → 2.101.0");
  });

  it("reads not installed → latest when the requested version is not installed", () => {
    expect(outdatedVersions(parseOutdated(notInstalledFixture).tools[1])).toBe("not installed → 26.13.0");
  });

  it("says the entry could not be read when it is malformed", () => {
    expect(outdatedVersions({ name: "broken", malformed: true })).toBe("unreadable mise outdated entry");
  });
});

describe("parseUnchecked", () => {
  it("ignores the per-tool lookup errors and reads only the summary warning", () => {
    expect(parseUnchecked(uncheckedStderr).map((t) => t.name)).toEqual(["asdf:unreachable", "asdf:broken"]);
  });

  it("reads the singular form mise prints for one tool", () => {
    expect(parseUnchecked("mise WARN  Could not check 1 tool for updates: pypi:pre-commit@4.7.0\n")).toEqual([
      { name: "pypi:pre-commit", version: "4.7.0" },
    ]);
  });

  it("splits the version off at the last @, keeping a scoped npm package's name", () => {
    expect(parseUnchecked("mise WARN  Could not check 1 tool for updates: npm:@biomejs/biome@2.1.0")).toEqual([
      { name: "npm:@biomejs/biome", version: "2.1.0" },
    ]);
  });

  it("finds nothing in the stderr of an older mise, which prints no summary", () => {
    expect(parseUnchecked("")).toEqual([]);
    expect(
      parseUnchecked("mise WARN  Error getting latest version for gh: error sending request: client error (Connect)\n"),
    ).toEqual([]);
  });
});

describe("parseDeprecated", () => {
  it("reads each tool's reason and replacement, not the warnings about config keys", () => {
    expect(parseDeprecated(deprecatedStderr)).toEqual([
      {
        name: "actionlint",
        reason:
          "arbitre is an actively maintained fork of actionlint with upstream fixes merged. Run `mise use arbitre` instead.",
        replacement: "arbitre",
      },
      {
        name: "jactionlint",
        reason:
          "jactionlint was renamed to arbitre. Run `mise packslip forget github.com/jdx/jactionlint`, then `mise use arbitre` instead.",
        replacement: "arbitre",
      },
      {
        name: "localstack",
        reason: "the LocalStack CLI has been superseded by lstk. Run `mise use lstk` instead.",
        replacement: "lstk",
      },
    ]);
  });

  it("keeps a reason with colons whole, and has no replacement when it names none", () => {
    expect(parseDeprecated("mise WARN  foo is deprecated: archived upstream: see https://example.com/foo\n")).toEqual([
      { name: "foo", reason: "archived upstream: see https://example.com/foo" },
    ]);
  });

  it("reads a backend-prefixed replacement but no flag as one", () => {
    const replacement = (command: string) =>
      parseDeprecated(`mise WARN  foo is deprecated: Run \`${command}\` instead.`)[0].replacement;
    expect(replacement("mise use npm:@scope/foo@2")).toBe("npm:@scope/foo@2");
    expect(replacement("mise use --help")).toBeUndefined();
  });

  it.each([
    ["verbose = true", "WARN  "],
    ['log_level = "trace"', "WARN   1 [src/cli/outdated.rs:292] "],
  ])("reads the warning as mise prints it with %s", (_setting, prefix) => {
    expect(parseDeprecated(`${prefix}foo is deprecated: archived upstream\n`)).toEqual([
      { name: "foo", reason: "archived upstream" },
    ]);
  });

  it("finds nothing in the stderr of an older mise, which prints no such warning", () => {
    expect(parseDeprecated(uncheckedStderr)).toEqual([]);
  });
});

describe("listOutdated", () => {
  const location = { path: "/bin/false", env: { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1" } } as const;

  it("checks only configured tools by default", async () => {
    const miseJson = vi.spyOn(exec, "miseJson").mockResolvedValue({ tools: [], unchecked: [] });
    await listOutdated(location);
    expect(miseJson).toHaveBeenCalledExactlyOnceWith(location, ["outdated"], parseOutdated);
  });

  it("keeps configured updates, skips installed targets and reads inactive versions from mise ls", async () => {
    const install = (version: string, active = false, suffix = "") => ({
      version,
      active,
      install_path: `/tools/${version}${suffix}`,
    });
    const suffix = "~uv~cc181c8e36d30ecd";
    const miseJson = vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, args, parse) => {
      if (args[0] === "ls")
        return parse(
          {
            gh: [install("2.99.0"), install("2.100.0", true), install("2.101.0")],
            jq: [install("1.8.1"), install("1.8.2")],
            "pipx:demo": [install("1.4.0", false, suffix)],
          },
          "",
        );
      if (args.includes("--inactive"))
        return parse(
          {
            ...inactiveFixture,
            "pipx:demo": {
              current: `1.4.0${suffix}`,
              requested: `1.4.0${suffix}`,
              latest: "1.7.0",
              source: { type: "unknown" },
            },
          },
          "mise WARN  Could not check 1 tool for updates: asdf:gone@1",
        );
      return parse({ gh: fixture.gh }, "");
    });
    const result = await listOutdated(location, { global: true, bump: true, inactive: true });
    expect(miseJson).toHaveBeenCalledWith(location, ["outdated", "--global", "--bump"], parseOutdated);
    expect(miseJson).toHaveBeenCalledWith(location, ["outdated", "--inactive", "--", "jq", "pipx:demo"], parseOutdated);
    expect(result.tools).toMatchObject([
      { name: "gh", current: "2.100.0", latest: "2.101.0", sourcePath: fixture.gh.source.path },
      { name: "pipx:demo", current: "1.4.0", requested: "1.4.0", latest: "1.7.0", inactive: true },
    ]);
    expect(result.unchecked).toEqual([{ name: "asdf:gone", version: "1", inactive: true }]);
  });

  it("lists a deprecated tool once when the configured and the inactive call both warn about it", async () => {
    vi.spyOn(exec, "miseJson").mockImplementation(async (_loc, args, parse) =>
      args[0] === "ls"
        ? parse({ actionlint: [{ version: "1.7.6", active: false, install_path: "/tools/1.7.6" }] }, "")
        : parse({}, deprecatedStderr),
    );
    const { deprecated } = await listOutdated(location, { global: true, inactive: true });
    expect(deprecated?.map((t) => t.name)).toEqual(["actionlint", "jactionlint", "localstack"]);
  });

  it("adds --global when asked", async () => {
    const miseJson = vi.spyOn(exec, "miseJson").mockResolvedValue([]);
    await listOutdated(location, { global: true, bump: true });
    expect(miseJson).toHaveBeenLastCalledWith(location, ["outdated", "--global", "--bump"], parseOutdated);
  });
});

describe("outdatedSubtitle", () => {
  const unchecked = [{ name: "asdf:unreachable", version: "1.0.0" }];

  it("reads 'All up to date' only when nothing is outdated and every tool was checked", () => {
    expect(outdatedSubtitle({ tools: [], unchecked: [] })).toBe("All up to date");
    expect(outdatedSubtitle({ tools: [], unchecked })).toBe("1 unchecked");
  });

  it("counts outdated tools, and unchecked ones beside them", () => {
    const { tools } = parseOutdated(fixture);
    expect(outdatedSubtitle({ tools: tools.slice(0, 1), unchecked: [] })).toBe("1 outdated");
    expect(outdatedSubtitle({ tools, unchecked: [] })).toBe("4 outdated");
    expect(outdatedSubtitle({ tools, unchecked })).toBe("4 outdated, 1 unchecked");
  });

  it("leaves deprecated tools out of the count", () => {
    expect(outdatedSubtitle(parseOutdated({}, deprecatedStderr))).toBe("All up to date");
  });
});
