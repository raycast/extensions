import { existsSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AUDIT_INACTIVE_SINCE, AUDIT_SINCE, listVulnerabilities } from "./audit";
import { searchBackend } from "./backends";
import { listConfigFiles } from "./config";
import { MiseExitError, runMise } from "./exec";
import { listInstalled } from "./installed";
import { resolveMise, type MiseLocation } from "./locate";
import {
  addGlobally,
  addTask,
  clearCache,
  deleteTask,
  editTask,
  prune,
  remove,
  runTask,
  uninstall,
  upgrade,
  upgradeVulnerable,
  type MiseOperation,
} from "./operations";
import { GLOBAL_FLAG_SINCE, listOutdated } from "./outdated";
import { listRegistry } from "./registry";
import { listRemote } from "./remote";
import {
  CONFIG_FORMS_REMOVED_IN,
  readToolRequest,
  removedBackendTools,
  removedConfigError,
  switchToGithub,
  UBI_REMOVED_IN,
} from "./removed";
import {
  canEditTask,
  listTasks,
  previewAddTask,
  RUN_GLOBAL_SINCE,
  runListedTask,
  splitCommand,
  TASK_EDITING_SINCE,
} from "./tasks";
import { atLeast, readVersion } from "./version";

const NETWORK_TIMEOUT = 15_000;

let mise: MiseLocation | undefined;
let searched: string[] = [];

beforeAll(async () => {
  const data = new Map<string, string>();
  // MISE_TEST_BIN runs the suite against another mise binary, such as a newer release.
  const result = await resolveMise({
    preferredPath: process.env.MISE_TEST_BIN,
    storage: { get: (key) => data.get(key), set: (key, value) => void data.set(key, value) },
  });
  if ("path" in result) mise = { ...result, version: await readVersion(result) };
  else searched = result.searched;
});

beforeEach((ctx) => {
  if (!mise) ctx.skip(`mise not found on this machine (searched ${searched.join(", ")})`);
});

function loc(): MiseLocation {
  if (!mise) throw new Error("mise not resolved");
  return mise;
}

async function dryRun(op: MiseOperation) {
  const result = await runMise(loc(), [...op.args, "--dry-run"]);
  expect(result, `mise ${op.args.join(" ")} --dry-run`).toMatchObject({ code: 0 });
  return result;
}

describe("resolveMise runs mise in the login shell's environment", () => {
  it("carries the shell's exports and keeps the resolved mise on PATH", (ctx) => {
    if (process.env.MISE_TEST_BIN) return ctx.skip("MISE_TEST_BIN need not be on the login shell's PATH");
    const { path, env } = loc();
    expect(env.PATH.split(":")).toContain(dirname(path));
    if (process.env.CARGO_HOME) expect(env.CARGO_HOME).toBe(process.env.CARGO_HOME);
  });
});

describe("readVersion against the real mise", () => {
  it("reads the bare CalVer that mise version --json reports", async () => {
    const result = await runMise(loc(), ["--version"]);
    expect(loc().version?.version).toMatch(/^\d{4}\.\d+\.\d+$/);
    expect(result.stdout).toContain(loc().version?.version);
  });
});

describe("--global scope against the real mise", () => {
  it("is accepted by outdated and upgrade exactly when the version gate allows it", async () => {
    const supported = atLeast(loc().version, GLOBAL_FLAG_SINCE);
    const outdated = await runMise(loc(), ["outdated", "--global", "--json"]);
    const upgradeRun = await runMise(loc(), [...upgrade("jq", { global: true }).args, "--dry-run"]);
    expect(outdated.code === 0, outdated.stderr).toBe(supported);
    expect(upgradeRun.code === 0, upgradeRun.stderr).toBe(supported);
  });

  it("upgrade with the gated flag", async (ctx) => {
    if (!atLeast(loc().version, GLOBAL_FLAG_SINCE)) return ctx.skip(`mise is older than ${GLOBAL_FLAG_SINCE}`);
    await dryRun(upgrade(undefined, { global: true, bump: true, jobs: 2, prune: true }));
  });

  it("listOutdated with the gated flag", async (ctx) => {
    if (!atLeast(loc().version, GLOBAL_FLAG_SINCE)) return ctx.skip(`mise is older than ${GLOBAL_FLAG_SINCE}`);
    const { tools, unchecked } = await listOutdated(loc(), { global: true });
    expect(Array.isArray(tools)).toBe(true);
    expect(Array.isArray(unchecked)).toBe(true);
  });
});

describe("operations dry-run against the real mise", () => {
  it("addGlobally writes to the default global config", async () => {
    const result = await dryRun(addGlobally("jq"));
    expect(result.stdout).toMatch(/would (update|install)/);
  });

  it("addGlobally writes to a chosen config file", async () => {
    const [file] = await listConfigFiles(loc());
    const result = await dryRun(addGlobally("jq", "latest", { configFile: file.path }));
    expect(result.stdout).toMatch(/would (update|install)/);
    expect(result.stdout).toContain(file.path.replace(homedir(), "~"));
  });

  it("addGlobally passes the job count", async () => {
    const result = await dryRun(addGlobally("jq", "latest", { jobs: 2 }));
    expect(result.stdout).toMatch(/would (update|install)/);
  });

  it("uninstall removes an installed jq version", async (ctx) => {
    const jq = (await listInstalled(loc())).find((tool) => tool.name === "jq");
    if (!jq) return ctx.skip("jq is not installed; run `mise install jq` to cover uninstall");
    const result = await dryRun(uninstall("jq", jq.versions[0].version));
    expect(result.stdout + result.stderr).toMatch(/dry-?run|would/i);
  });

  it("upgrade of one tool", async () => {
    await dryRun(upgrade("jq"));
  });

  it("upgrade of every tool", async () => {
    await dryRun(upgrade());
  });

  it("upgrade with --bump --inactive -j 2 --prune", async () => {
    const result = await dryRun(upgrade("jq", { bump: true, inactive: true, jobs: 2, prune: true }));
    expect(result.stdout + result.stderr).toMatch(/would|up to date|nothing/i);
  });

  it("uninstall through unuse is a subcommand that takes --path and prunes by default", async () => {
    const op = uninstall("jq", "1.8.1", { unuse: { configFile: "/tmp/mise.toml", requested: "1.8" } });
    const result = await runMise(loc(), [op.args[0], "--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/--path/);
    expect(result.stdout).toMatch(/--no-prune/);
  });

  it("remove runs unuse, which prunes by default, then uninstall --all", async () => {
    const op = remove("jq", { configured: true });
    const unuse = await runMise(loc(), [op.args[0], "--help"]);
    expect(unuse.code).toBe(0);
    expect(unuse.stdout).toMatch(/prune/);
    const [uninstallStep] = op.andThen ?? [];
    const uninstall = await runMise(loc(), [uninstallStep[0], "--help"]);
    expect(uninstall.code).toBe(0);
    expect(uninstall.stdout).toMatch(/--all\b/);
  });

  // `mise run <task> --dry-run` hands --dry-run to the task and runs it; the flag goes before the name.
  it("runListedTask names a task mise run resolves, checked with --dry-run before the name", async () => {
    const [verb, ...rest] = runListedTask(loc(), "nvim:check").args;
    const result = await runMise(loc(), [verb, "--dry-run", ...rest]);
    expect(result.code).toBe(0);
    expect(result.stdout + result.stderr).toContain("[nvim:check]");
  });

  it("prune", async () => {
    await dryRun(prune());
  });

  it("prune --tools and prune --configs", async () => {
    await dryRun(prune("tools"));
    await dryRun(prune("configs"));
  });

  it("clearCache is a subcommand mise cache lists", async () => {
    const [group, sub] = clearCache().args;
    const result = await runMise(loc(), [group, "--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(new RegExp(`^\\s*${sub}\\b`, "m"));
  });
});

describe("read paths parse the real mise output", () => {
  it("listRegistry", async () => {
    const tools = await listRegistry(loc());
    expect(tools.length).toBeGreaterThan(1000);
    expect(tools.find((t) => t.short === "jq")?.bins).toContain("jq");
  });

  it("listInstalled", async () => {
    const tools = await listInstalled(loc());
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((t) => t.versions.length > 0)).toBe(true);
  });

  it("listOutdated", async () => {
    const { tools, unchecked } = await listOutdated(loc());
    expect(Array.isArray(tools)).toBe(true);
    expect(Array.isArray(unchecked)).toBe(true);
  });

  it("listOutdated with --bump --inactive parses rows whose source is unknown", async () => {
    const { tools } = await listOutdated(loc(), { bump: true, inactive: true });
    expect(Array.isArray(tools)).toBe(true);
    expect(tools.filter((t) => "malformed" in t)).toEqual([]);
  });

  it("listRemote", async () => {
    const versions = await listRemote(loc(), "jq");
    expect(versions.map((v) => v.version)).toContain("1.8.1");
  });

  it("listTasks lists the global tasks without running any", async () => {
    const tasks = await listTasks(loc());
    // The names are this machine's own global tasks; what matters is that each parses with a source.
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t) => t.source.endsWith(".toml") || t.file !== undefined)).toBe(true);
  });

  it("listConfigFiles", async () => {
    const files = await listConfigFiles(loc());
    expect(files.length).toBeGreaterThan(0);
    const globalDir = join(homedir(), ".config", "mise") + "/";
    // From ~, mise also lists home-level files such as ~/.tool-versions, so only require the global dir.
    expect(files.some((f) => f.path.startsWith(globalDir))).toBe(true);
  });
});

describe("searchBackend against the real package indexes", () => {
  const deps = () => ({ fetch, listRemote: (spec: string) => listRemote(loc(), spec) });

  it.each([
    ["npm", "prettier"],
    ["cargo", "ripgrep"],
    ["gem", "rubocop"],
  ] as const)(
    "%s search leads with the exact match",
    async (backend, query) => {
      const results = await searchBackend(backend, query, deps());
      expect(results[0].spec).toBe(`${backend}:${query}`);
    },
    NETWORK_TIMEOUT,
  );

  it(
    "a missing pipx package yields no results",
    async () => {
      expect(await searchBackend("pipx", "this-does-not-exist-zz", deps())).toEqual([]);
    },
    NETWORK_TIMEOUT,
  );
});

// Writes real files, so every mise directory and HOME point at a fresh temp dir.
describe("task editing against the real mise, in an isolated config", () => {
  it("creates, edits and deletes a global task through the operations the form builds", async (ctx) => {
    if (!atLeast(loc().version, TASK_EDITING_SINCE)) return ctx.skip(`mise is older than ${TASK_EDITING_SINCE}`);
    const root = await mkdtemp(join(tmpdir(), "mise-tasks-"));
    const dir = (name: string) => join(root, name);
    // Only PATH comes from the login shell: a MISE_GLOBAL_CONFIG_FILE there could point at real files.
    // mise tasks set fails after writing when HOME does not exist.
    await mkdir(dir("home"));
    const isolated: MiseLocation = {
      ...loc(),
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: dir("home"),
        MISE_CONFIG_DIR: dir("config"),
        MISE_DATA_DIR: dir("data"),
        MISE_CACHE_DIR: dir("cache"),
        MISE_STATE_DIR: dir("state"),
      },
    };
    const run = async (op: MiseOperation) => {
      const result = await runMise(isolated, op.args);
      expect(result, `mise ${op.args.join(" ")}: ${result.stderr}`).toMatchObject({ code: 0 });
    };
    try {
      const config = join(dir("config"), "config.toml");
      expect(await previewAddTask(isolated, "notes:sync")).toEqual({
        task: "notes:sync",
        action: "added",
        path: config,
      });
      const command = splitCommand("rsync -a 'My Notes' a#b --exclude=x");
      if ("error" in command) throw new Error(command.error);
      await run(addTask("notes:sync", { description: "-Sync notes", run: command.words }));

      const [created] = await listTasks(isolated);
      expect(created).toMatchObject({ name: "notes:sync", description: "-Sync notes", source: config });
      expect(splitCommand(created.run[0])).toEqual(command);
      expect(canEditTask(created)).toBe(true);
      expect((await previewAddTask(isolated, "notes:sync")).action).toBe("replaced");

      await run(editTask(created, { description: "" }));
      await run(editTask(created, { run: ["echo", "done"] }));
      expect((await listTasks(isolated))[0]).toMatchObject({ description: "", run: ["echo done"] });

      await run(deleteTask(created));
      expect(await listTasks(isolated)).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("global tasks against the real mise, in an isolated config", () => {
  // mise_env on a task; older releases refuse a config that has it (jdx/mise#17378).
  const MISE_ENV_SINCE = "2026.12.17";

  async function withTasks(globalToml: string, check: (isolated: MiseLocation, project: string) => Promise<void>) {
    const root = await realpath(await mkdtemp(join(tmpdir(), "mise-run-global-")));
    const dir = (name: string) => join(root, name);
    await mkdir(dir("home"));
    await mkdir(dir("config"));
    await mkdir(dir("project"));
    await writeFile(join(dir("config"), "config.toml"), globalToml);
    await writeFile(
      join(dir("project"), "mise.toml"),
      '[tasks.build]\nrun = "echo project build"\n[tasks.lint]\nrun = "echo project lint"\n',
    );
    const isolated: MiseLocation = {
      ...loc(),
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: dir("home"),
        MISE_CONFIG_DIR: dir("config"),
        MISE_DATA_DIR: dir("data"),
        MISE_CACHE_DIR: dir("cache"),
        MISE_STATE_DIR: dir("state"),
        MISE_TRUSTED_CONFIG_PATHS: root,
        MISE_CEILING_PATHS: homedir(),
      },
    };
    try {
      await check(isolated, dir("project"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  const BUILD =
    '[tasks.build]\ndepends = ["lint"]\nrun = "echo global build"\n[tasks.lint]\nrun = "echo global lint"\n';

  it("run takes --global with a task name exactly when the version gate allows it", async () => {
    await withTasks(BUILD, async (isolated) => {
      const [verb, ...rest] = runTask("build", { global: true }).args;
      const result = await runMise(isolated, [verb, "--dry-run", ...rest]);
      expect(result.code === 0, result.stderr).toBe(atLeast(loc().version, RUN_GLOBAL_SINCE));
    });
  });

  it("runs the picked task from a project that has its own, whose dependencies still win", async (ctx) => {
    if (!atLeast(loc().version, RUN_GLOBAL_SINCE)) return ctx.skip(`mise is older than ${RUN_GLOBAL_SINCE}`);
    await withTasks(BUILD, async (isolated, project) => {
      const run = (global: boolean) => runMise(isolated, ["-C", project, ...runTask("build", { global }).args]);
      expect(await run(false)).toMatchObject({ code: 0, stdout: "project build\n" });
      expect(await run(true)).toMatchObject({ code: 0, stdout: "project lint\nglobal build\n" });
    });
  });

  it("lists the config environment a task runs in", async (ctx) => {
    if (!atLeast(loc().version, MISE_ENV_SINCE)) return ctx.skip(`mise is older than ${MISE_ENV_SINCE}`);
    const toml = '[tasks.deploy]\nmise_env = "ci,test"\nrun = "echo $MISE_ENV"\n[tasks.hi]\nrun = "echo hi"\n';
    await withTasks(toml, async (isolated) => {
      const [deploy, hi] = await listTasks(isolated);
      expect(deploy).toMatchObject({ name: "deploy", miseEnv: "ci,test" });
      expect(hi).not.toHaveProperty("miseEnv");
      const result = await runMise(isolated, runTask(deploy.name, { global: true }).args);
      expect(result).toMatchObject({ code: 0, stdout: "ci,test\n" });
    });
  });
});

describe("vulnerability audit against the real mise and OSV.dev, in an isolated config", () => {
  it(
    "lists the advisories for a pinned jq and reports the upgrade it can't make in range",
    async (ctx) => {
      if (!atLeast(loc().version, AUDIT_SINCE)) return ctx.skip(`mise is older than ${AUDIT_SINCE}`);
      const root = await mkdtemp(join(tmpdir(), "mise-audit-"));
      const dir = (name: string) => join(root, name);
      await mkdir(dir("home"));
      await mkdir(dir("config"));
      await writeFile(join(dir("config"), "config.toml"), '[tools]\njq = "1.8.1"\n');
      const isolated: MiseLocation = {
        ...loc(),
        env: {
          PATH: loc().env.PATH,
          MISE_YES: "1",
          NO_COLOR: "1",
          HOME: dir("home"),
          MISE_CONFIG_DIR: dir("config"),
          MISE_DATA_DIR: dir("data"),
          MISE_CACHE_DIR: dir("cache"),
          MISE_STATE_DIR: dir("state"),
          // runMise starts in the real home. Its local config can override the pinned jq.
          MISE_CEILING_PATHS: homedir(),
        },
      };
      try {
        expect(await runMise(isolated, ["install", "jq@1.8.1"])).toMatchObject({ code: 0 });
        const jq = (await listVulnerabilities(isolated)).find((v) => v.tool === "jq" && v.version === "1.8.1");
        expect(jq?.advisories.length).toBeGreaterThan(0);

        const op = upgradeVulnerable({ global: true, jobs: 2, prune: true });
        const result = await runMise(isolated, op.args);
        expect(result.code, result.stderr).toBe(0);
        const caveat = op.caveat?.(result.stderr);
        expect(caveat?.title).toContain("jq@1.8.1");
        if (!caveat?.next) throw new Error("expected Upgrade Past Range");
        await expect(runMise(isolated, [...caveat.next.op.args, "--dry-run"])).resolves.toMatchObject({ code: 0 });
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
    NETWORK_TIMEOUT * 4,
  );
});

describe("vulnerability audit of inactive installs against the real mise and OSV.dev, in an isolated config", () => {
  it(
    "marks an installed version no config asks for and upgrades it in a run of its own",
    async (ctx) => {
      if (!atLeast(loc().version, AUDIT_INACTIVE_SINCE)) return ctx.skip(`mise is older than ${AUDIT_INACTIVE_SINCE}`);
      const root = await mkdtemp(join(tmpdir(), "mise-audit-inactive-"));
      const dir = (name: string) => join(root, name);
      await mkdir(dir("home"));
      await mkdir(dir("config"));
      await writeFile(join(dir("config"), "config.toml"), '[tools]\njq = "1.8.1"\n');
      const isolated: MiseLocation = {
        ...loc(),
        env: {
          PATH: loc().env.PATH,
          MISE_YES: "1",
          NO_COLOR: "1",
          HOME: dir("home"),
          MISE_CONFIG_DIR: dir("config"),
          MISE_DATA_DIR: dir("data"),
          MISE_CACHE_DIR: dir("cache"),
          MISE_STATE_DIR: dir("state"),
          MISE_CEILING_PATHS: homedir(),
        },
      };
      try {
        expect(await runMise(isolated, ["install", "jq@1.8.1", "jq@1.7.1"])).toMatchObject({ code: 0 });
        const configured = await listVulnerabilities(isolated);
        expect(configured.map((v) => v.version)).not.toContain("1.7.1");
        const all = await listVulnerabilities(isolated, { inactive: true });
        expect(all.filter((v) => v.tool === "jq").map((v) => [v.version, v.inactive])).toEqual(
          expect.arrayContaining([
            ["1.8.1", false],
            ["1.7.1", true],
          ]),
        );

        const op = upgradeVulnerable({ global: true, jobs: 2, prune: true }, all);
        const configuredRun = await runMise(isolated, [...op.args, "--dry-run"]);
        expect(configuredRun.code, configuredRun.stderr).toBe(0);
        if (op.andThen?.length !== 1) throw new Error("expected one run for the inactive installs");
        const inactiveRun = await runMise(isolated, op.andThen[0]);
        expect(inactiveRun.code, inactiveRun.stderr).toBe(0);
        expect(inactiveRun.stdout).toContain("jq 1.7.1 → ");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
    NETWORK_TIMEOUT * 4,
  );
});

describe("runs that exit 0 without doing all they were asked, in an isolated config", () => {
  // `home` holds the global config and one project, ~/src/app, that mise has loaded and so tracks.
  async function sandbox(test: (box: { isolated: MiseLocation; config: string; app: string }) => Promise<void>) {
    const root = await realpath(await mkdtemp(join(tmpdir(), "mise-outcomes-")));
    const home = join(root, "home");
    const app = join(home, "src", "app");
    const config = join(home, ".config", "mise", "config.toml");
    await mkdir(app, { recursive: true });
    await mkdir(dirname(config), { recursive: true });
    const isolated: MiseLocation = {
      ...loc(),
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: home,
        MISE_CONFIG_DIR: dirname(config),
        MISE_DATA_DIR: join(root, "data"),
        MISE_CACHE_DIR: join(root, "cache"),
        MISE_STATE_DIR: join(root, "state"),
        MISE_CEILING_PATHS: homedir(),
      },
    };
    try {
      await test({ isolated, config, app });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  async function run(location: MiseLocation, args: string[]) {
    const result = await runMise(location, args);
    expect(result, `mise ${args.join(" ")}: ${result.stderr}`).toMatchObject({ code: 0 });
    return result;
  }

  const jqVersions = async (location: MiseLocation) =>
    (await listInstalled(location)).find((tool) => tool.name === "jq")?.versions.map((v) => v.version);

  it(
    "uninstall through unuse says when a project keeps the version and when the entry was not there",
    async (ctx) => {
      if (!atLeast(loc().version, "2026.12.5")) return ctx.skip("not checked on mise older than 2026.12.5");
      await sandbox(async ({ isolated, config, app }) => {
        await writeFile(config, '[tools]\njq = "1.7.1"\n');
        await writeFile(join(app, "mise.toml"), '[tools]\njq = "1.7.1"\n');
        await run(isolated, ["-C", app, "trust"]);
        await run(isolated, ["-C", app, "install"]);
        const op = uninstall("jq", "1.7.1", { unuse: { configFile: config, requested: "1.7.1" } });

        const kept = await run(isolated, op.args);
        expect(op.caveat?.(kept.stderr)).toEqual({
          title: "jq@1.7.1 removed from config but still installed",
          message: "required by ~/src/app/mise.toml",
          failed: true,
        });
        const again = await run(isolated, op.args);
        expect(op.caveat?.(again.stderr)?.title).toBe("jq@1.7.1 not uninstalled");
        expect(await jqVersions(isolated)).toEqual(["1.7.1"]);

        await rm(join(app, "mise.toml"));
        const missing = await run(isolated, op.args);
        expect(op.caveat?.(missing.stderr)).toEqual({
          title: "jq@1.7.1 uninstalled",
          message: "no matching entry in ~/.config/mise/config.toml",
        });
        expect(await jqVersions(isolated)).toBeUndefined();
      });
    },
    NETWORK_TIMEOUT * 4,
  );

  it(
    "prune names the version it keeps for a config it can't read",
    async (ctx) => {
      if (!atLeast(loc().version, "2026.12.20")) return ctx.skip("mise is older than 2026.12.20");
      await sandbox(async ({ isolated, app }) => {
        // mise reads a config of plain tools without trust; one that runs a command needs it.
        await writeFile(
          join(app, "mise.toml"),
          `[tools]\njq = "1.7.1"\n[env]\nFOO = "{{ exec(command='echo hi') }}"\n`,
        );
        await run(isolated, ["-C", app, "trust"]);
        await run(isolated, ["-C", app, "install"]);
        await run(isolated, ["-C", app, "trust", "--untrust"]);
        const op = prune();
        const result = await run(isolated, op.args);
        expect(op.caveat?.(result.stderr)).toEqual({
          title: "Kept jq@1.7.1",
          message: "needed before by ~/src/app/mise.toml (not trusted)",
        });
        expect(await jqVersions(isolated)).toEqual(["1.7.1"]);
      });
    },
    NETWORK_TIMEOUT * 4,
  );

  it(
    "upgrade leaves a tool no config asks for alone unless --inactive names it",
    async (ctx) => {
      if (!atLeast(loc().version, GLOBAL_FLAG_SINCE)) return ctx.skip(`mise is older than ${GLOBAL_FLAG_SINCE}`);
      await sandbox(async ({ isolated, app }) => {
        await writeFile(join(app, "mise.toml"), '[tools]\njq = "1.7.1"\n');
        await run(isolated, ["-C", app, "trust"]);
        await run(isolated, ["-C", app, "install"]);

        const configured = upgrade("jq", { global: true });
        const skipped = await run(isolated, configured.args);
        expect(configured.caveat?.(skipped.stderr)?.title).toBe(
          atLeast(isolated.version, "2026.12.21") ? "jq not upgraded" : "Nothing to upgrade for jq",
        );
        expect(await jqVersions(isolated)).toEqual(["1.7.1"]);

        const inactive = upgrade("jq", { inactive: true });
        const upgraded = await run(isolated, inactive.args);
        expect(upgraded.stdout).toContain("jq 1.7.1 → ");
        expect(inactive.caveat?.(upgraded.stderr)).toBeUndefined();
        // The project still needs 1.7.1.
        const versions = await jqVersions(isolated);
        expect(versions).toEqual(["1.7.1", expect.any(String)]);

        // mise 2026.12.21 still lists 1.7.1 as upgraded here, but installs nothing.
        const again = await run(isolated, inactive.args);
        expect(inactive.caveat?.(again.stderr)?.title).toBe("Nothing to upgrade for jq");
        expect(await jqVersions(isolated)).toEqual(versions);
      });
    },
    NETWORK_TIMEOUT * 4,
  );
});

// The release that added the warning parseDeprecated reads.
const DEPRECATED_WARNING_SINCE = "2026.12.9";

describe("deprecated tools against the real mise, in an isolated config", () => {
  it(
    "lists a deprecated tool once, whether or not it is outdated",
    async (ctx) => {
      if (!atLeast(loc().version, DEPRECATED_WARNING_SINCE))
        return ctx.skip(`mise is older than ${DEPRECATED_WARNING_SINCE}`);
      const root = await mkdtemp(join(tmpdir(), "mise-deprecated-"));
      const dir = (name: string) => join(root, name);
      await mkdir(dir("home"));
      await mkdir(dir("config"));
      await writeFile(join(dir("config"), "config.toml"), '[tools]\nactionlint = "1.7.7"\njq = "1.8.1"\n');
      const isolated: MiseLocation = {
        ...loc(),
        env: {
          PATH: loc().env.PATH,
          MISE_YES: "1",
          NO_COLOR: "1",
          HOME: dir("home"),
          MISE_CONFIG_DIR: dir("config"),
          MISE_DATA_DIR: dir("data"),
          MISE_CACHE_DIR: dir("cache"),
          MISE_STATE_DIR: dir("state"),
          MISE_CEILING_PATHS: homedir(),
        },
      };
      // mise reads the installed versions from the directory names, so nothing needs downloading.
      const install = (version: string) =>
        mkdir(join(dir("data"), "installs", "actionlint", version), { recursive: true });
      const actionlint = {
        name: "actionlint",
        reason: expect.stringContaining("actionlint"),
        replacement: expect.any(String),
      };
      try {
        // Only an older version is installed, so the configured and the inactive call both name actionlint.
        await install("1.7.6");
        const outdated = await listOutdated(isolated, { global: true, inactive: true });
        expect(outdated.tools.map((t) => t.name)).toContain("actionlint");
        expect(outdated.deprecated).toEqual([actionlint]);

        await install("1.7.7");
        const current = await listOutdated(isolated, { global: true });
        expect(current.tools.map((t) => t.name)).not.toContain("actionlint");
        expect(current.deprecated).toEqual([actionlint]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
    NETWORK_TIMEOUT * 4,
  );
});

describe("a cancelled task, in an isolated config", () => {
  it("stops with everything it started", async () => {
    const root = await mkdtemp(join(tmpdir(), "mise-cancel-"));
    const dir = (name: string) => join(root, name);
    await mkdir(dir("home"));
    await mkdir(dir("config"));
    // The echo keeps sh from replacing itself with sleep, so stopping only sh would leave sleep running.
    await writeFile(join(dir("config"), "config.toml"), '[tasks.serve]\nrun = "echo up; sleep 30; echo done"\n');
    const isolated: MiseLocation = {
      ...loc(),
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: dir("home"),
        MISE_CONFIG_DIR: dir("config"),
        MISE_DATA_DIR: dir("data"),
        MISE_CACHE_DIR: dir("cache"),
        MISE_STATE_DIR: dir("state"),
        MISE_CEILING_PATHS: homedir(),
      },
    };
    const controller = new AbortController();
    try {
      const started = Date.now();
      await runMise(isolated, runTask("serve", { global: false }).args, {
        signal: controller.signal,
        // mise prints the command as it starts it.
        onLine: (line) => line.includes("sleep 30") && setTimeout(() => controller.abort(), 500),
      });
      expect(controller.signal.aborted).toBe(true);
      expect(Date.now() - started).toBeLessThan(15_000);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("a cancelled global upgrade, in an isolated config", () => {
  it(
    "stops the installer it was running",
    async (ctx) => {
      if (!atLeast(loc().version, GLOBAL_FLAG_SINCE)) return ctx.skip(`mise is older than ${GLOBAL_FLAG_SINCE}`);
      const root = await mkdtemp(join(tmpdir(), "mise-cancel-upgrade-"));
      const dir = (name: string) => join(root, name);
      await mkdir(dir("home"));
      await mkdir(dir("config"));
      await mkdir(join(dir("data"), "installs", "jq", "1.7.1"), { recursive: true });
      const postinstall = `touch ${dir("started")}; sleep 3; touch ${dir("finished")}`;
      await writeFile(
        join(dir("config"), "config.toml"),
        `[tools]\njq = { version = "1", postinstall = "${postinstall}" }\n`,
      );
      const isolated: MiseLocation = {
        ...loc(),
        env: {
          PATH: loc().env.PATH,
          MISE_YES: "1",
          NO_COLOR: "1",
          HOME: dir("home"),
          MISE_CONFIG_DIR: dir("config"),
          MISE_DATA_DIR: dir("data"),
          MISE_CACHE_DIR: dir("cache"),
          MISE_STATE_DIR: dir("state"),
          MISE_CEILING_PATHS: homedir(),
        },
      };
      const controller = new AbortController();
      try {
        const run = runMise(isolated, upgrade("jq", { global: true }).args, { signal: controller.signal });
        await expect.poll(() => existsSync(dir("started")), { timeout: NETWORK_TIMEOUT * 2 }).toBe(true);
        controller.abort();
        await run;
        await new Promise((resolve) => setTimeout(resolve, 4000));
        expect(existsSync(dir("finished"))).toBe(false);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
    NETWORK_TIMEOUT * 4,
  );
});

describe("a mise waiting on the network, in an isolated config", () => {
  it("exits when the location's signal aborts", async (ctx) => {
    if (!atLeast(loc().version, AUDIT_SINCE)) return ctx.skip(`mise is older than ${AUDIT_SINCE}`);
    const root = await mkdtemp(join(tmpdir(), "mise-hang-"));
    const dir = (name: string) => join(root, name);
    await mkdir(dir("home"));
    await mkdir(dir("config"));
    await writeFile(join(dir("config"), "config.toml"), '[tools]\njq = "1.8.1"\n');
    // A proxy that accepts every request and never answers. Its connections close when mise exits.
    const connections = new Set<Socket>();
    const proxy = createServer((socket) => {
      connections.add(socket);
      socket.on("error", () => {}).on("close", () => connections.delete(socket));
      socket.resume();
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
    const controller = new AbortController();
    const isolated: MiseLocation = {
      ...loc(),
      signal: controller.signal,
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: dir("home"),
        MISE_CONFIG_DIR: dir("config"),
        MISE_DATA_DIR: dir("data"),
        MISE_CACHE_DIR: dir("cache"),
        MISE_STATE_DIR: dir("state"),
        MISE_CEILING_PATHS: homedir(),
        HTTP_PROXY: url,
        HTTPS_PROXY: url,
        http_proxy: url,
        https_proxy: url,
      },
    };
    try {
      const checks = Promise.allSettled([listOutdated(isolated, { global: true }), listVulnerabilities(isolated)]);
      await expect.poll(() => connections.size, { timeout: NETWORK_TIMEOUT }).toBeGreaterThan(1);
      controller.abort();
      for (const check of await checks) {
        expect(check).toMatchObject({ status: "rejected", reason: { name: "AbortError" } });
      }
      await expect.poll(() => connections.size, { timeout: 3000 }).toBe(0);
    } finally {
      proxy.close();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("ubi: tools on a mise without the ubi backend, in an isolated config", () => {
  it("finds them, reads each entry as written and checks the github: switch with --dry-run", async (ctx) => {
    if (!atLeast(loc().version, UBI_REMOVED_IN)) return ctx.skip(`mise is older than ${UBI_REMOVED_IN}`);
    const root = await mkdtemp(join(tmpdir(), "mise-ubi-"));
    const dir = (name: string) => join(root, name);
    await mkdir(dir("home"));
    await mkdir(dir("config"));
    const config = join(dir("config"), "config.toml");
    await writeFile(
      config,
      '[tools]\n"ubi:BurntSushi/ripgrep" = "14"\n"ubi:sharkdp/fd" = { version = "10", exe = "fd" }\n',
    );
    const isolated: MiseLocation = {
      ...loc(),
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: dir("home"),
        MISE_CONFIG_DIR: dir("config"),
        MISE_DATA_DIR: dir("data"),
        MISE_CACHE_DIR: dir("cache"),
        MISE_STATE_DIR: dir("state"),
      },
    };
    try {
      const tools = removedBackendTools(await listConfigFiles(isolated)).filter((t) => t.configFile === config);
      expect(tools.map((t) => t.name)).toEqual(["ubi:BurntSushi/ripgrep", "ubi:sharkdp/fd"]);
      expect(await readToolRequest(isolated, tools[0])).toEqual({ version: "14" });
      expect(await readToolRequest(isolated, tools[1])).toHaveProperty("options");
      const op = switchToGithub(tools[0], { version: "14" });
      const result = await runMise(isolated, [...op.args, "--dry-run"]);
      expect(result.code, result.stderr).toBe(0);
      await writeFile(
        config,
        '[tools]\n"ubi:BurntSushi/ripgrep" = "14"\n"github:BurntSushi/ripgrep" = { version = "15", exe = "rg" }\n',
      );
      const conflict = await readToolRequest(isolated, tools[0]);
      if (!("existing" in conflict)) throw new Error("Expected an existing github request");
      const cleanup = await runMise(isolated, switchToGithub(tools[0], conflict).args);
      expect(cleanup.code, cleanup.stderr).toBe(0);
      const remaining = await runMise(isolated, ["config", "get", "--file", config, "tools"]);
      expect(remaining.stdout).not.toContain("ubi:");
      expect(remaining.stdout).toContain("github:BurntSushi/ripgrep");
      expect(remaining.stdout).toContain('version = "15"');
      expect(remaining.stdout).toContain('exe = "rg"');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("config forms mise 2026.12 removed, in an isolated config", () => {
  it.for([
    ['[env]\nmise.file = "a.env"\n', { removed: "env.mise.*", replacement: "env._.*" }],
    [
      '[env]\n_.file = { value = "a.env" }\n',
      { removed: "_.file = { value = … }", replacement: "_.file = { path = … }" },
    ],
    [
      '[vars]\n_.source = { values = ["a.sh"] }\n',
      { removed: "_.source = { values = […] }", replacement: "_.source = { path = […] }" },
    ],
  ] as const)("recognises mise's error for %j", async ([toml, form], ctx) => {
    if (!atLeast(loc().version, CONFIG_FORMS_REMOVED_IN))
      return ctx.skip(`mise is older than ${CONFIG_FORMS_REMOVED_IN}`);
    const root = await realpath(await mkdtemp(join(tmpdir(), "mise-removed-config-")));
    const dir = (name: string) => join(root, name);
    await mkdir(dir("home"));
    await mkdir(dir("config"));
    const config = join(dir("config"), "config.toml");
    // A blank line between the header and the directive under [vars] keeps the key out of mise's
    // excerpt, so the config file has to be read.
    await writeFile(config, toml.replace("[vars]\n", "[vars]\n\n\n\n"));
    const isolated: MiseLocation = {
      ...loc(),
      env: {
        PATH: loc().env.PATH,
        MISE_YES: "1",
        NO_COLOR: "1",
        HOME: dir("home"),
        MISE_CONFIG_DIR: dir("config"),
        MISE_DATA_DIR: dir("data"),
        MISE_CACHE_DIR: dir("cache"),
        MISE_STATE_DIR: dir("state"),
      },
    };
    try {
      for (const read of [listInstalled, listVulnerabilities]) {
        const error = await read(isolated).catch((e: unknown) => e);
        expect(error, read.name).toBeInstanceOf(MiseExitError);
        expect(removedConfigError((error as MiseExitError).stderr)).toEqual({ configFile: config, forms: [form] });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
