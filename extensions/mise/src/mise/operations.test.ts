import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addGlobally,
  addTask,
  clearCache,
  deleteTask,
  editTask,
  failureMessage,
  parseProgressLine,
  prune,
  remove,
  runTask,
  uninstall,
  upgrade,
  upgradeAll,
  upgradeVulnerable,
} from "./operations";

const useStderr = readFileSync(join(__dirname, "fixtures/use-stderr.txt"), "utf8");
const uninstallStderr = readFileSync(join(__dirname, "fixtures/uninstall-stderr.txt"), "utf8");
const lowDownloadsStderr = readFileSync(join(__dirname, "fixtures/use-low-downloads-stderr.txt"), "utf8");
const outOfRangeStderr = readFileSync(join(__dirname, "fixtures/upgrade-vulnerable-out-of-range-stderr.txt"), "utf8");
const setMissingStderr = readFileSync(join(__dirname, "fixtures/tasks-set-missing-stderr.txt"), "utf8");
const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", `${name}-stderr.txt`), "utf8");

it("names unchecked inactive tools even when only the configured step runs", () => {
  const unchecked = [{ name: "asdf:unreachable", version: "1", inactive: true as const }];
  const op = upgradeAll({ global: true }, { tools: [], unchecked });
  expect(op.caveat?.("")).toMatchObject({ title: "Upgrade finished. Couldn't check asdf:unreachable", failed: true });
  expect(op.args).toEqual(["upgrade", "--global"]);
  expect(op.andThen).toBeUndefined();
});

describe("addGlobally", () => {
  it("builds mise use -g <tool>@latest by default", () => {
    expect(addGlobally("jq")).toMatchObject({
      args: ["use", "-g", "jq@latest"],
      title: "Adding jq…",
      successTitle: "jq added",
      failureTitle: "Adding jq failed",
    });
    expect(addGlobally("jq", "1.7.1").args).toEqual(["use", "-g", "jq@1.7.1"]);
  });

  it("writes to one config file with --path instead of -g when a file is given", () => {
    const op = addGlobally("jq", "1.7.1", { configFile: "/Users/me/.config/mise/conf.d/tools.toml" });
    expect(op.args).toEqual(["use", "--path", "/Users/me/.config/mise/conf.d/tools.toml", "jq@1.7.1"]);
    expect(op.successTitle).toBe("jq added");
  });

  it("passes the parallel job count as -j before the spec", () => {
    expect(addGlobally("jq", "latest", { jobs: 4 }).args).toEqual(["use", "-g", "-j", "4", "jq@latest"]);
    expect(addGlobally("jq", "latest", { configFile: "/tmp/mise.toml", jobs: 2 }).args).toEqual([
      "use",
      "--path",
      "/tmp/mise.toml",
      "-j",
      "2",
      "jq@latest",
    ]);
  });
});

describe("addGlobally retry", () => {
  it("offers to allow low downloads when mise refuses an npm package for that reason", () => {
    const retry = addGlobally("npm:agent-peek").retry?.(lowDownloadsStderr);
    expect(retry?.title).toBe("Allow Low Downloads and Retry");
    expect(retry?.op.args).toEqual(["use", "-g", "--tool-option", "allow_low_downloads=true", "npm:agent-peek@latest"]);
  });

  it("keeps the config file and does not offer the retry again once the option is set", () => {
    const op = addGlobally("npm:agent-peek", "latest", { configFile: "/cfg/tools.toml" });
    const retry = op.retry?.(lowDownloadsStderr);
    expect(retry?.op.args.slice(0, 3)).toEqual(["use", "--path", "/cfg/tools.toml"]);
    expect(retry?.op.retry?.(lowDownloadsStderr)).toBeUndefined();
  });

  it("offers nothing for other failures", () => {
    expect(addGlobally("jq").retry?.("mise ERROR no such tool")).toBeUndefined();
  });
});

describe("failureMessage", () => {
  it("prefers mise's own error line over the trailing boilerplate", () => {
    expect(failureMessage(lowDownloadsStderr)).toBe(
      "Failed to install npm:agent-peek@latest: aube install failed: refusing to add agent-peek: only 17 weekly downloads (threshold: 1000)",
    );
  });

  it("names the problem in a config mise can't parse, not the drawing that ends the report", () => {
    const stderr = readFileSync(join(__dirname, "fixtures/config-unclosed-table-stderr.txt"), "utf8");
    expect(failureMessage(stderr)).toBe("Invalid TOML in config file");
    expect(failureMessage("× a backend's own error\nmise ERROR install failed")).toBe("install failed");
  });

  it("falls back to the last line when there is no mise ERROR line", () => {
    expect(failureMessage("first\nlast")).toBe("last");
  });
});

describe("upgrade", () => {
  it("upgrades one tool within its configured range, never bumping the config", () => {
    expect(upgrade("jq")).toEqual({
      args: ["upgrade", "jq"],
      title: "Upgrading jq…",
      successTitle: "jq upgraded",
      failureTitle: "Upgrading jq failed",
      caveat: expect.any(Function),
    });
  });

  it("says a tool no config asks for was not upgraded, with mise's hint when it has one", () => {
    const { caveat } = upgrade("jq", { global: true });
    expect(caveat?.(fixture("upgrade-not-configured"))).toEqual({
      title: "jq not upgraded",
      message: "not in your global config, so it was not checked for updates",
      failed: true,
    });
    expect(
      caveat?.(
        "mise WARN  jq is not configured here, so it was not checked for updates; did you mean `github:jqlang/jq`?\n",
      )?.message,
    ).toBe("not in your global config, so it was not checked for updates; did you mean `github:jqlang/jq`?");
  });

  it("says when there was nothing to upgrade, or only a version outside the configured range", () => {
    const { caveat } = upgrade("jq", { global: true });
    expect(caveat?.(fixture("upgrade-up-to-date"))).toEqual({
      title: "Nothing to upgrade for jq",
      message: "mise reports it is up to date",
    });
    expect(caveat?.(fixture("upgrade-out-of-range"))).toEqual({
      title: "jq not upgraded",
      message: "1.8.2 is outside the configured range",
      failed: true,
    });
    expect(caveat?.(useStderr)).toBeUndefined();
  });

  it("says when mise couldn't check the tool", () => {
    const { caveat } = upgrade("jq", { global: true });
    expect(caveat?.("mise WARN  Could not check 1 tool for updates: aqua:jqlang/jq@1.7.1\n")).toEqual({
      title: "Couldn't check jq for updates",
      message: "mise could not look up its latest version",
      failed: true,
    });
  });

  it("says when an inactive tool's latest version was already installed; a bump to one still changes the config", () => {
    const stderr = fixture("upgrade-inactive-installed");
    expect(upgrade("jq", { inactive: true }).caveat?.(stderr)).toEqual({
      title: "Nothing to upgrade for jq",
      message: "the latest version is already installed",
    });
    expect(upgrade("jq", { global: true, bump: true }).caveat?.(stderr)).toBeUndefined();
  });

  it("reads the same lines without the mise prefix, as MISE_VERBOSE=1 prints them", () => {
    const { caveat } = upgrade("jq", { global: true });
    expect(caveat?.("WARN  jq is not configured here, so it was not checked for updates\n")?.title).toBe(
      "jq not upgraded",
    );
  });

  it("upgrades everything when no tool is given", () => {
    expect(upgrade()).toMatchObject({
      args: ["upgrade"],
      title: "Upgrading all tools…",
      successTitle: "All tools upgraded",
      failureTitle: "Upgrading all tools failed",
    });
  });

  it("names the skills mise could not upgrade after upgrading every tool", () => {
    const stderr = "mise ERROR could not upgrade skills: review, deploy\nmise ERROR Version: 2026.12.5 macos-arm64";
    expect(upgrade(undefined, { global: true }).partialFailure?.(stderr)).toEqual({
      title: "Skills not upgraded: review, deploy",
      message: "All tools were upgraded",
      failed: true,
    });
    expect(upgrade().partialFailure?.("mise ERROR jq: download failed")).toBeUndefined();
  });

  it("names the tools an upgrade of everything couldn't check, though mise exits 0", () => {
    const { caveat, partialFailure } = upgrade(undefined, { global: true });
    expect(caveat?.(fixture("upgrade-all-unchecked"))).toEqual({
      title: "Upgrade finished. Couldn't check 2 tools",
      message: "npm:cowsay, npm:lodash",
      failed: true,
    });
    // One tool's repository is gone; the other was upgraded.
    expect(caveat?.(fixture("upgrade-all-unresolved"))).toEqual({
      title: "Upgrade finished. Couldn't check github:nope-nope-nope/nothing-here",
      message: "mise could not look up its latest version",
      failed: true,
    });
    // It upgraded cowsay. For a tool on GitHub mise prints only its own warning then, without the backend.
    expect(caveat?.(fixture("upgrade-all-mixed"))).toMatchObject({
      title: "Upgrade finished. Couldn't check jqlang/jq",
      failed: true,
    });
    expect(caveat?.(useStderr)).toBeUndefined();
    const skills = "mise ERROR could not upgrade skills: review\n";
    expect(partialFailure?.(fixture("upgrade-all-unchecked") + skills)?.message).toBe(
      "Upgrade finished. Couldn't check 2 tools",
    );
  });

  it("adds the inactive tools an earlier check couldn't look up, once each and from both steps", () => {
    const unchecked = [{ name: "npm:lodash", version: "4.17.15", inactive: true as const }];
    const { caveat } = upgradeAll({ global: true }, { tools: [], unchecked });
    const second = "mise WARN  Could not check 1 tool for updates: asdf:unreachable@1.0.0\n";
    expect(caveat?.(`${fixture("upgrade-all-unchecked")}\n${second}`)?.message).toBe(
      "npm:lodash, npm:cowsay, asdf:unreachable",
    );
  });

  it("counts a tool on GitHub once when mise names it both with and without its backend", () => {
    const stderr = `${fixture("upgrade-all-mixed")}\nmise WARN  Could not check 1 tool for updates: aqua:jqlang/jq@1.7.1\n`;
    expect(upgrade().caveat?.(stderr)?.title).toBe("Upgrade finished. Couldn't check aqua:jqlang/jq");
  });

  it("leaves out a configured tool that only an earlier check couldn't look up", () => {
    const unchecked = [{ name: "npm:cowsay", version: "1.5.0" }];
    expect(upgradeAll({ global: true }, { tools: [], unchecked }).caveat?.(useStderr)).toBeUndefined();
  });

  it("does not call a tool up to date when mise couldn't find it, or blame it for another tool", () => {
    const stderr = fixture("upgrade-unresolved");
    expect(upgrade("github:nope-nope-nope/nothing-here").caveat?.(stderr)).toMatchObject({
      title: "Couldn't check github:nope-nope-nope/nothing-here for updates",
      failed: true,
    });
    // mise looks up every configured tool, also when the upgrade names one.
    expect(upgrade("cowsay").caveat?.(stderr)).toEqual({
      title: "Nothing to upgrade for cowsay",
      message: "mise reports it is up to date",
    });
  });

  it("treats every failure of a named tool as a failure, since naming a tool leaves skills alone", () => {
    expect(upgrade("jq").partialFailure).toBeUndefined();
  });

  it("adds each flag on its own", () => {
    expect(upgrade("jq", { global: true }).args).toEqual(["upgrade", "--global", "jq"]);
    expect(upgrade("jq", { bump: true }).args).toEqual(["upgrade", "--bump", "jq"]);
    expect(upgrade("jq", { inactive: true }).args).toEqual(["upgrade", "--inactive", "jq"]);
    expect(upgrade("jq", { jobs: 4 }).args).toEqual(["upgrade", "-j", "4", "jq"]);
    expect(upgrade(undefined, { prune: true }).args).toEqual(["upgrade", "--prune"]);
    expect(upgrade("jq", { bump: false, inactive: false, prune: false }).args).toEqual(["upgrade", "jq"]);
  });

  it("orders the flags --global --bump --inactive -j N --prune before the tool", () => {
    expect(upgrade("jq", { global: true, bump: true, inactive: true, jobs: 4, prune: true }).args).toEqual([
      "upgrade",
      "--global",
      "--bump",
      "--inactive",
      "-j",
      "4",
      "--prune",
      "jq",
    ]);
  });
});

describe("uninstall", () => {
  it("removes exactly one version", () => {
    expect(uninstall("jq", "1.7.1")).toEqual({
      args: ["uninstall", "jq@1.7.1"],
      title: "Uninstalling jq@1.7.1…",
      successTitle: "jq@1.7.1 uninstalled",
      failureTitle: "Uninstalling jq@1.7.1 failed",
    });
  });

  it("runs unuse on the config file with the request as written there when asked to remove the config entry", () => {
    const op = uninstall("node", "24.21.0", {
      unuse: { configFile: "/Users/me/.config/mise/conf.d/tools.toml", requested: "lts" },
    });
    expect(op.args).toEqual(["unuse", "--path", "/Users/me/.config/mise/conf.d/tools.toml", "node@lts"]);
    expect(op.title).toBe("Uninstalling node@24.21.0…");
    expect(op.successTitle).toBe("node@24.21.0 uninstalled and removed from config");
  });

  it("says what mise unuse left alone: the version, the config entry or both", () => {
    const { caveat } = uninstall("jq", "1.7.1", { unuse: { configFile: "/c.toml", requested: "1.7.1" } });
    expect(caveat?.(fixture("unuse-kept"))).toEqual({
      title: "jq@1.7.1 removed from config but still installed",
      message: "required by ~/src/app/mise.toml",
      failed: true,
    });
    expect(caveat?.(fixture("unuse-missing"))).toEqual({
      title: "jq@1.7.1 uninstalled",
      message: "no matching entry in ~/.config/mise/config.toml",
    });
    expect(caveat?.(fixture("unuse-missing-kept"))).toEqual({
      title: "jq@1.7.1 not uninstalled",
      message: "required by ~/src/app/mise.toml; no matching entry in ~/.config/mise/config.toml",
      failed: true,
    });
    expect(caveat?.(fixture("prune-hidden-processes"))?.message).toBe(
      "some of your running processes are hidden from mise",
    );
    expect(caveat?.(uninstallStderr)).toBeUndefined();
  });

  it("claims neither removal nor failure without a removal summary, which MISE_LOG_LEVEL=warn hides", () => {
    const { caveat } = uninstall("jq", "1.7.1", { unuse: { configFile: "/c.toml", requested: "1.7.1" } });
    const warning = "mise WARN  no matching tool request found in ~/.config/mise/config.toml; nothing was removed\n";
    expect(caveat?.(warning)?.title).toBe("jq@1.7.1 not found in config");
  });
});

describe("remove", () => {
  it("does not report a version unuse kept, since uninstall --all then deletes it", () => {
    expect(remove("jq", { configured: true }).caveat).toBeUndefined();
  });

  it("drops a configured tool from config, then deletes every installed version", () => {
    expect(remove("jq", { configured: true })).toEqual({
      args: ["unuse", "jq"],
      andThen: [["uninstall", "--all", "jq"]],
      title: "Removing jq…",
      successTitle: "jq removed",
      failureTitle: "Removing jq failed",
    });
  });

  it("deletes every installed version of a tool no config declares without running unuse", () => {
    expect(remove("jq", { configured: false })).toEqual({
      args: ["uninstall", "--all", "jq"],
      title: "Removing jq…",
      successTitle: "jq removed",
      failureTitle: "Removing jq failed",
    });
  });
});

describe("prune", () => {
  it("removes every installed version no config uses", () => {
    expect(prune()).toEqual({
      args: ["prune"],
      title: "Pruning unused versions…",
      successTitle: "Pruned unused versions",
      failureTitle: "Prune failed",
      caveat: expect.any(Function),
    });
  });

  it("names the one version mise kept and why, and whether it pruned others", () => {
    const { caveat } = prune();
    const message = "needed before by ~/src/other/mise.toml (not trusted)";
    expect(caveat?.(`mise jq@1.6 is kept: ${message}\n`)).toEqual({ title: "Kept jq@1.6", message });
    expect(caveat?.(`INFO  jq@1.6 is kept: ${message}\n`)).toEqual({ title: "Kept jq@1.6", message });
    expect(caveat?.(fixture("prune-removed-and-kept"))).toEqual({ title: "Pruned others, kept jq@1.6", message });
    expect(caveat?.(uninstallStderr)).toBeUndefined();
  });

  it("counts several kept versions and groups them by reason", () => {
    const { caveat } = prune();
    expect(caveat?.(fixture("prune-kept"))).toEqual({
      title: "Kept 2 versions",
      message: "jq@1.6 needed before by ~/src/other/mise.toml (not trusted); jq@1.7.1 still running as pid 38054 (jq)",
    });
    const reason = "needed before by ~/src/app/mise.toml (invalid)";
    expect(caveat?.(`mise jq@1.6 is kept: ${reason}\nmise npm:@scope/pkg@2.0.0 is kept: ${reason}\n`)).toEqual({
      title: "Kept 2 versions",
      message: `jq@1.6, npm:@scope/pkg@2.0.0 ${reason}`,
    });
  });

  it("says nothing was pruned when mise can't tell which versions are in use", () => {
    expect(prune().caveat?.(fixture("prune-hidden-processes"))).toEqual({
      title: "No versions pruned",
      message: "some of your running processes are hidden from mise",
      failed: true,
    });
  });

  it("narrows to tools or config links", () => {
    expect(prune("tools").args).toEqual(["prune", "--tools"]);
    expect(prune("configs")).toMatchObject({ args: ["prune", "--configs"], successTitle: "Pruned stale config links" });
  });
});

describe("clearCache", () => {
  it("deletes mise's cache files", () => {
    expect(clearCache()).toEqual({
      args: ["cache", "clear"],
      title: "Clearing cache…",
      successTitle: "Cache cleared",
      failureTitle: "Clearing cache failed",
    });
  });
});

describe("runTask", () => {
  it("runs one task by name", () => {
    expect(runTask("nvim:check", { global: false })).toEqual({
      args: ["run", "nvim:check"],
      title: "Running nvim:check…",
      successTitle: "nvim:check finished",
      failureTitle: "nvim:check failed",
    });
  });

  it("puts --global before the name, since mise passes everything after it to the task", () => {
    expect(runTask("nvim:check", { global: true }).args).toEqual(["run", "--global", "nvim:check"]);
  });
});

describe("addTask", () => {
  it("adds to the global config with the run words after --", () => {
    expect(addTask("greet", { description: "Say hello", run: ["echo", "hello there"] })).toEqual({
      args: ["tasks", "add", "--global", "--description=Say hello", "greet", "--", "echo", "hello there"],
      title: "Creating greet…",
      successTitle: "greet created",
      failureTitle: "Creating greet failed",
    });
  });

  it("leaves out an empty description and keeps one starting with - as a value", () => {
    expect(addTask("greet", { description: "", run: ["echo"] }).args).toEqual([
      "tasks",
      "add",
      "--global",
      "greet",
      "--",
      "echo",
    ]);
    expect(addTask("greet", { description: "-loud", run: ["echo"] }).args).toContain("--description=-loud");
  });
});

describe("editTask", () => {
  const greet = { name: "greet", source: "/Users/me/.config/mise/conf.d/tasks.toml" };

  it("sets only the changed fields, in the file that defines the task", () => {
    expect(editTask(greet, { description: "Say hello loudly", run: ["echo", "HELLO there"] })).toEqual({
      args: [
        "tasks",
        "set",
        "--path",
        greet.source,
        "--description=Say hello loudly",
        "greet",
        "--",
        "echo",
        "HELLO there",
      ],
      title: "Saving greet…",
      successTitle: "greet saved",
      failureTitle: "Saving greet failed",
    });
    expect(editTask(greet, { run: ["true"] }).args).toEqual([
      "tasks",
      "set",
      "--path",
      greet.source,
      "greet",
      "--",
      "true",
    ]);
    expect(editTask(greet, { description: "x" }).args).toEqual([
      "tasks",
      "set",
      "--path",
      greet.source,
      "--description=x",
      "greet",
    ]);
  });

  it("unsets the description when it is cleared", () => {
    expect(editTask(greet, { description: "" }).args).toEqual([
      "tasks",
      "set",
      "--path",
      greet.source,
      "--unset",
      "description",
      "greet",
    ]);
  });

  it("shows mise's reason when the task is no longer in the file", () => {
    expect(failureMessage(setMissingStderr)).toBe("no task named greet in /tmp/mise-iso5e/config/config.toml");
  });
});

describe("deleteTask", () => {
  it("removes the task from its file without mise's own prompt", () => {
    expect(deleteTask({ name: "greet", source: "/cfg/config.toml" })).toEqual({
      args: ["tasks", "rm", "--yes", "--path", "/cfg/config.toml", "greet"],
      title: "Deleting greet…",
      successTitle: "greet deleted",
      failureTitle: "Deleting greet failed",
    });
  });
});

describe("parseProgressLine", () => {
  it("turns the captured stderr of mise use -g jq@1.7.1 into progress then a summary", () => {
    const parsed = useStderr.split("\n").map(parseProgressLine);
    expect(parsed).toEqual([
      { kind: "progress", message: "installing 1 tool" },
      { kind: "progress", message: "✓ jq@1.7.1 613ms" },
      { kind: "summary", message: "installed 1 tool in 616ms" },
      undefined,
    ]);
  });

  it("ignores warnings, errors and lines not from mise", () => {
    expect(parseProgressLine("mise WARN  deprecated [idiomatic.go.mod.go-directive]: 1/2 · noise")).toBeUndefined();
    expect(parseProgressLine("mise ERROR failed to install jq@1.7.1")).toBeUndefined();
    expect(parseProgressLine("Downloading jq-macos-arm64")).toBeUndefined();
    expect(parseProgressLine("")).toBeUndefined();
  });

  it("turns the captured stderr of mise uninstall jq@1.7.1 into progress then a summary", () => {
    expect(uninstallStderr.split("\n").map(parseProgressLine)).toEqual([
      { kind: "progress", message: "removing 1 tool" },
      { kind: "progress", message: "✓ jq@1.7.1 0ms" },
      { kind: "summary", message: "removed 1 tool in 0ms" },
      undefined,
    ]);
  });
});

describe("upgradeVulnerable", () => {
  it("upgrades only the affected tools, with the flags upgrade takes", () => {
    expect(upgradeVulnerable()).toMatchObject({
      args: ["upgrade", "--vulnerable"],
      successTitle: "Vulnerable tools upgraded",
    });
    expect(upgradeVulnerable({ global: true, bump: true, inactive: true, jobs: 2, prune: true }).args).toEqual(
      upgrade(undefined, { global: true, bump: true, inactive: true, jobs: 2, prune: true }).args.flatMap((arg, i) =>
        i === 0 ? [arg, "--vulnerable"] : [arg],
      ),
    );
  });

  it("names the tools left without a newer version and offers the same run past the range", () => {
    const caveat = upgradeVulnerable({ global: true }).caveat?.(outOfRangeStderr);
    expect(caveat).toMatchObject({ title: "Still vulnerable: jq@1.8.1, npm:lodash@4.17.15", failed: true });
    expect(caveat?.next).toEqual({
      title: "Upgrade Past Range",
      op: expect.objectContaining({ args: ["upgrade", "--vulnerable", "--global", "--bump"] }),
    });
  });

  it("upgrades vulnerable inactive installs in a second, unscoped run named by tool, as mise rejects --global --inactive", () => {
    const row = (tool: string, inactive: boolean) => ({ tool, version: "1", advisories: [], inactive });
    const op = upgradeVulnerable({ global: true, bump: true, jobs: 2, prune: true }, [
      row("jq", false),
      row("jq", true),
      row("npm:lodash", true),
    ]);
    expect(op.args).toEqual(["upgrade", "--vulnerable", "--global", "--bump", "-j", "2", "--prune"]);
    expect(op.andThen).toEqual([
      ["upgrade", "--vulnerable", "--inactive", "-j", "2", "--prune", "--", "jq", "npm:lodash"],
    ]);
    expect(upgradeVulnerable({ global: true }, [row("jq", false)]).andThen).toBeUndefined();
  });

  it("offers nothing past the range when it already bumped, and nothing when mise did not warn", () => {
    expect(upgradeVulnerable({ bump: true }).caveat?.(outOfRangeStderr)?.next).toBeUndefined();
    expect(upgradeVulnerable().caveat?.("mise upgrade done\n")).toBeUndefined();
  });

  // Both lines are from mise 2026.12.21.
  it("names tools that stay vulnerable outside the configured range's own warning", () => {
    expect(
      upgradeVulnerable({ bump: true }).caveat?.(
        "mise WARN  known vulnerabilities, but no newer version: npm:request@2.88.2\n",
      ),
    ).toEqual({
      title: "Still vulnerable: npm:request@2.88.2",
      message: "mise found no fixed version it can use",
      failed: true,
    });
    expect(
      upgradeVulnerable().caveat?.(
        "mise WARN  upgrading to versions that still have known vulnerabilities: npm:lodash@3.10.1\n",
      ),
    ).toMatchObject({
      title: "Still vulnerable: npm:lodash@3.10.1",
      message: "No fixed version in the configured range",
    });
  });

  it("names tools that bump = false holds back", () => {
    const warning =
      "mise WARN  known vulnerabilities in tools with `bump = false`, which stay in the configured range: jq@1.8.1\n" +
      "Name the tool to upgrade past it, such as `mise upgrade --vulnerable --bump <tool>`.\n";
    expect(upgradeVulnerable({ bump: true }).caveat?.(warning)?.title).toBe("Still vulnerable: jq@1.8.1");
  });

  it("names what both runs left vulnerable, and offers a bump only when a configured tool can use it", () => {
    const stuck = (version: string) =>
      `mise WARN  known vulnerabilities, but no newer version in the configured range: ${version}\n`;
    const request = { tool: "npm:request", version: "2.88.2", advisories: [], inactive: true };
    const { caveat } = upgradeVulnerable({ global: true }, [request]);
    const inactiveOnly = caveat?.(stuck("npm:request@2.88.2"));
    expect(inactiveOnly?.title).toBe("Still vulnerable: npm:request@2.88.2");
    expect(inactiveOnly?.next).toBeUndefined();
    const both = caveat?.(stuck("jq@1.8.1") + stuck("npm:request@2.88.2"));
    expect(both?.title).toBe("Still vulnerable: jq@1.8.1, npm:request@2.88.2");
    expect(both?.next?.title).toBe("Upgrade Past Range");
  });

  it("says replaced inactive versions stay until mise prunes them, as the audit still lists them", () => {
    const jq = { tool: "jq", version: "1.7.1", advisories: [], inactive: true };
    expect(upgradeVulnerable({}, [jq]).successTitle).toBe("Vulnerable tools upgraded, old versions kept until pruned");
    expect(upgradeVulnerable({ prune: true }, [jq]).successTitle).toBe("Vulnerable tools upgraded");
  });
});
