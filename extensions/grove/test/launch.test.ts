import * as fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OpenWithRule } from "../src/core/config";
import { GitLocation } from "../src/core/git/location";
import { launchContext, LaunchAction, LaunchEnvironment } from "../src/core/launch/model";
import { expandPlaceholders } from "../src/core/launch/placeholders";
import { planActions } from "../src/core/launch/planner";
import { startProcess } from "../src/core/launch/process";
import { quoteWindowsArg, splitPosixCommandLine, windowsCommandLine } from "../src/core/launch/quote";
import { resolveExecutable } from "../src/core/launch/resolve";
import { loadMachineTools, MACHINE_TOOLS_MAX_AGE_MS, MachineTools, readMachineTools } from "../src/core/launch/machine";
import { findTools, Tools } from "../src/core/launch/tools";
import { expandEnv } from "../src/core/paths";
import { ItemKind } from "../src/core/scanner";
import { VsInstallation } from "../src/core/vs/vswhere";
import { fakeAbsolute, TempDir } from "./helpers/temp";

const windows = process.platform === "win32";

/** A made-up absolute path from '/'-separated segments. */
const p = (relative: string) => fakeAbsolute(...relative.split("/"));

const vs2026: VsInstallation = {
  instanceId: "3d2f3dfe",
  displayName: "Visual Studio Professional 2026",
  version: "18.8.11111.1",
  installationPath: "C:\\VS18",
  devenvPath: "C:\\VS18\\Common7\\IDE\\devenv.exe",
  isPrerelease: false,
};
const vs2022: VsInstallation = {
  instanceId: "aaaa1111",
  displayName: "Visual Studio Enterprise 2022",
  version: "17.14.22222.2",
  installationPath: "C:\\VS17",
  devenvPath: "C:\\VS17\\Common7\\IDE\\devenv.exe",
  isPrerelease: false,
};
const windowsTools: Tools = {
  vsCode: "C:\\Code\\Code.exe",
  terminal: "C:\\WindowsApps\\wt.exe",
  powerShell: "C:\\pwsh\\pwsh.exe",
};
const oneVs: LaunchEnvironment = { platform: "win32", visualStudios: [vs2026], tools: windowsTools };
const macTools: Tools = {
  vsCode: "/Applications/Visual Studio Code.app",
  terminal: "/System/Applications/Utilities/Terminal.app",
  powerShell: "pwsh",
  rider: "/Applications/Rider.app",
};
const mac: LaunchEnvironment = { platform: "darwin", visualStudios: [], tools: macTools };

const linked: GitLocation = {
  worktreeRoot: p("src/foo-wt/feature-x"),
  gitDir: p("src/foo/.git/worktrees/feature-x"),
  commonDir: p("src/foo/.git"),
  repoName: "foo",
  kind: "linked",
  branch: "feature/x",
};

const context = (relative: string, location?: GitLocation, kind: ItemKind = "file") =>
  launchContext({ path: p(relative), kind }, location);

function rule(
  pattern: string,
  name: string,
  command: string,
  args: string,
  isDefault = false,
  workingDir?: string,
): OpenWithRule {
  return { pattern, name, command, args, default: isDefault, ...(workingDir ? { workingDir } : {}) };
}

const ofKind = (actions: LaunchAction[], kind: LaunchAction["kind"]) => actions.filter((a) => a.kind === kind);
const single = (actions: LaunchAction[], kind: LaunchAction["kind"]) => {
  const found = ofKind(actions, kind);
  expect(found).toHaveLength(1);
  return found[0];
};

describe("placeholders", () => {
  it("expand case-insensitively and leave unknown ones alone", () => {
    const expanded = expandPlaceholders(
      "{PATH}|{dir}|{Worktree}|{name}|{repo}|{branch}|{unknown}",
      context("src/foo-wt/feature-x/src/App.sln", linked),
    );
    expect(expanded).toBe(
      [
        p("src/foo-wt/feature-x/src/App.sln"),
        p("src/foo-wt/feature-x/src"),
        p("src/foo-wt/feature-x"),
        "App.sln",
        "foo",
        "feature/x",
        "{unknown}",
      ].join("|"),
    );
  });

  it("fall back to the folder outside git", () => {
    expect(expandPlaceholders("{worktree}|{repo}|{branch}", context("tools/run.ps1"))).toBe(`${p("tools")}||`);
  });
});

describe("quoting", () => {
  it.each([
    [String.raw`D:\src\foo`, String.raw`"D:\src\foo"`],
    ["D:\\", String.raw`"D:\\"`],
    ['say "hi"', String.raw`"say \"hi\""`],
    ["", '""'],
    [String.raw`a\\"b`, String.raw`"a\\\\\"b"`],
  ])("quotes %s by the Windows argv rules", (input, expected) => {
    expect(quoteWindowsArg(input)).toBe(expected);
  });

  it("leaves plain Windows arguments bare", () => {
    expect(windowsCommandLine(["-d", String.raw`D:\src\foo`, "with space", "", "a&b", "x=1"])).toBe(
      String.raw`-d D:\src\foo "with space" "" "a&b" "x=1"`,
    );
  });

  it("splits a command line like a POSIX shell", () => {
    expect(
      splitPosixCommandLine(String.raw`open  -a "Visual Studio Code" '/tmp/a b' plain\ space "q \"x\" \$y \n" ''`),
    ).toEqual(["open", "-a", "Visual Studio Code", "/tmp/a b", "plain space", String.raw`q "x" $y \n`, ""]);
    expect(splitPosixCommandLine("  ")).toEqual([]);
    expect(splitPosixCommandLine(`"unclosed rest`)).toEqual(["unclosed rest"]);
  });
});

describe("planning on Windows", () => {
  it("opens a solution in the preferred Visual Studio", () => {
    const actions = planActions(context("src/foo-wt/feature-x/App.sln", linked), [], oneVs);
    const enter = actions[0];
    expect(enter.kind).toBe("visualStudio");
    expect(enter.title).toBe("Open in Visual Studio Professional 2026 (18.8)");
    expect(enter.spec).toEqual({
      file: vs2026.devenvPath,
      args: [p("src/foo-wt/feature-x/App.sln")],
      cwd: p("src/foo-wt/feature-x"),
    });
    expect(enter.visualStudio).toBe(vs2026);
    expect(enter.historyPath).toBe(p("src/foo-wt/feature-x/App.sln"));
    expect(ofKind(actions.slice(1), "visualStudio")).toEqual([]);
  });

  it("offers the other Visual Studio installations as extra actions", () => {
    for (const preferred of ["aaaa1111", "17"]) {
      const actions = planActions(context("src/App.slnx"), [], {
        ...oneVs,
        visualStudios: [vs2026, vs2022],
        preferredVisualStudio: preferred,
      });
      expect(actions[0].visualStudio).toBe(vs2022);
      expect(ofKind(actions.slice(1), "visualStudio").map((a) => a.visualStudio)).toEqual([vs2026]);
    }
  });

  it("falls back to the newest installation for an unknown preference", () => {
    const environment = { ...oneVs, visualStudios: [vs2026, vs2022], preferredVisualStudio: "gone" };
    expect(planActions(context("src/App.sln"), [], environment)[0].visualStudio).toBe(vs2026);
  });

  it("opens a solution with the shell when there is no Visual Studio", () => {
    const actions = planActions(context("src/App.sln"), [], { ...oneVs, visualStudios: [] });
    expect(actions[0].kind).toBe("open");
    expect(actions[0].spec).toMatchObject({ file: p("src/App.sln"), shell: true });
  });

  it("lets the first default rule replace Enter", () => {
    const rules = [
      rule("*.txt", "Notepad", "notepad.exe", "{path}", true),
      rule("*.code-workspace", "Open in VS Code", "code", '"{path}"', true),
      rule("*.code-workspace;*.json", "Also default", "other.exe", "{name}", true),
      rule(
        "*.CODE-WORKSPACE",
        "Inspect",
        "%WINDIR%\\inspect.exe",
        "--repo {repo} --branch {branch}",
        false,
        "{worktree}",
      ),
    ];
    const actions = planActions(context("src/foo-wt/feature-x/Grove.code-workspace", linked), rules, oneVs);

    expect(actions[0]).toMatchObject({ kind: "rule", title: "Open in VS Code" });
    expect(actions[0].spec).toEqual({
      file: "code",
      args: `"${p("src/foo-wt/feature-x/Grove.code-workspace")}"`,
      cwd: p("src/foo-wt/feature-x"),
    });
    expect(
      ofKind(actions, "rule")
        .slice(1)
        .map((a) => a.title),
    ).toEqual(["Also default", "Inspect"]);
    const inspect = actions.find((a) => a.title === "Inspect")!.spec!;
    expect(inspect.file).toBe(expandEnv("%WINDIR%\\inspect.exe", { platform: "win32" }));
    expect(inspect.args).toBe("--repo foo --branch feature/x");
    expect(inspect.cwd).toBe(p("src/foo-wt/feature-x"));
    expect(actions.some((a) => a.title === "Notepad")).toBe(false);
  });

  it("lets a default rule beat Visual Studio", () => {
    const actions = planActions(context("src/App.sln"), [rule("*.sln", "Rider", "rider64.exe", "{path}", true)], oneVs);
    expect(actions[0].title).toBe("Rider");
  });

  it("gives git items worktree actions and a branch to copy", () => {
    const actions = planActions(context("src/foo-wt/feature-x/src/App.sln", linked), [], oneVs);
    const worktree = p("src/foo-wt/feature-x");

    expect(single(actions, "explorer")).toMatchObject({
      title: "Open Worktree in Explorer",
      spec: { file: worktree, shell: true },
    });
    expect(single(actions, "terminal")).toMatchObject({
      title: "Open Terminal in Worktree",
      spec: { file: windowsTools.terminal, args: ["-d", worktree] },
    });
    expect(single(actions, "vsCode")).toMatchObject({
      title: "Open Worktree in VS Code",
      spec: { file: windowsTools.vsCode, args: [worktree] },
    });
    expect(single(actions, "copyPath").copyText).toBe(p("src/foo-wt/feature-x/src/App.sln"));
    expect(single(actions, "copyBranch").copyText).toBe("feature/x");
    expect(ofKind(actions, "runAsAdmin")).toEqual([]);
  });

  it("uses the folder outside git and has no branch to copy", () => {
    const actions = planActions(context("tools/bin/setup.exe"), [], oneVs);
    expect(actions[0].kind).toBe("open");
    expect(single(actions, "explorer").title).toBe("Open Folder in Explorer");
    expect(single(actions, "terminal").spec!.args).toEqual(["-d", p("tools/bin")]);
    expect(ofKind(actions, "copyBranch")).toEqual([]);
    expect(single(actions, "runAsAdmin")).toMatchObject({
      title: "Run as Administrator",
      spec: { file: p("tools/bin/setup.exe"), admin: true },
      historyPath: p("tools/bin/setup.exe"),
    });
  });

  it("has no branch to copy on a detached HEAD", () => {
    const detached: GitLocation = { ...linked, branch: undefined, detachedSha: "1a2b3c4" };
    expect(ofKind(planActions(context("src/foo-wt/feature-x/App.sln", detached), [], oneVs), "copyBranch")).toEqual([]);
  });

  it("runs scripts as administrator through PowerShell", () => {
    const admin = single(planActions(context("tools/deploy.ps1"), [], oneVs), "runAsAdmin").spec!;
    expect(admin).toMatchObject({
      file: windowsTools.powerShell,
      args: ["-NoExit", "-File", p("tools/deploy.ps1")],
      admin: true,
    });
  });

  it("opens folders with the shell and ignores file rules", () => {
    const actions = planActions(
      context("src/foo-wt/feature-x", linked, "folder"),
      [rule("*", "Everything", "x.exe", "{path}", true)],
      oneVs,
    );
    expect(actions[0]).toMatchObject({ kind: "open", spec: { file: p("src/foo-wt/feature-x"), shell: true } });
    expect([...ofKind(actions, "rule"), ...ofKind(actions, "runAsAdmin")]).toEqual([]);
  });

  it("does not offer missing tools", () => {
    const actions = planActions(context("src/App.sln"), [], { ...oneVs, tools: { powerShell: "powershell.exe" } });
    expect([...ofKind(actions, "vsCode"), ...ofKind(actions, "terminal")]).toEqual([]);
  });
});

describe("planning on macOS", () => {
  it("opens solutions in Rider when it is installed", () => {
    const actions = planActions(context("src/foo-wt/feature-x/App.sln", linked), [], mac);
    expect(actions[0]).toEqual({
      kind: "rider",
      title: "Open in Rider",
      spec: { file: p("src/foo-wt/feature-x/App.sln"), args: [], shell: true, app: macTools.rider },
      historyPath: p("src/foo-wt/feature-x/App.sln"),
    });
    const withoutRider = { ...mac, tools: { ...macTools, rider: undefined } };
    expect(planActions(context("src/App.sln"), [], withoutRider)[0].kind).toBe("open");
    const byRule = planActions(context("src/App.sln"), [rule("*.sln", "Mine", "open", "{path}", true)], mac);
    expect(byRule[0].title).toBe("Mine");
  });

  it("opens the worktree in Finder, Terminal and VS Code, and never as administrator", () => {
    const actions = planActions(context("src/foo-wt/feature-x/tool.exe", linked), [], mac);
    const worktree = p("src/foo-wt/feature-x");
    expect(single(actions, "explorer")).toMatchObject({ title: "Open Worktree in Finder", spec: { file: worktree } });
    expect(single(actions, "terminal").spec).toEqual({ file: worktree, args: [], shell: true, app: macTools.terminal });
    expect(single(actions, "vsCode").spec).toEqual({ file: worktree, args: [], shell: true, app: macTools.vsCode });
    expect(ofKind(actions, "runAsAdmin")).toEqual([]);
  });
});

describe("finding programs", () => {
  let temp: TempDir;
  beforeEach(() => {
    temp = new TempDir();
  });
  afterEach(() => temp.dispose());

  it.runIf(windows)("searches PATH with PATHEXT on Windows", () => {
    const cmd = temp.file("bin/code.cmd");
    const exe = temp.file("other/tool.exe");
    temp.dir("bin/folder.exe");
    const searchPath = `${temp.combine("missing")};${temp.combine("bin")};"${temp.combine("other")}"`;
    const resolve = (command: string) =>
      resolveExecutable(command, { searchPath, pathExt: ".EXE;.CMD" })?.toLowerCase();

    expect(resolve("code")).toBe(cmd.toLowerCase());
    expect(resolve("tool.exe")).toBe(exe.toLowerCase());
    expect(resolve("folder")).toBeUndefined();
    expect(resolve("nope")).toBeUndefined();
    expect(resolveExecutable(exe)?.toLowerCase()).toBe(exe.toLowerCase());
    expect(resolveExecutable(temp.combine("other", "missing.exe"))).toBeUndefined();
  });

  it.runIf(!windows)("searches PATH and the extra folders for executables elsewhere", () => {
    const tool = temp.file("bin/tool");
    fs.chmodSync(tool, 0o755);
    temp.file("bin/data");
    const extra = temp.file("extra/brewed");
    fs.chmodSync(extra, 0o755);
    const options = {
      searchPath: `${temp.combine("missing")}:${temp.combine("bin")}`,
      extraFolders: [temp.combine("extra")],
    };

    expect(resolveExecutable("tool", options)).toBe(tool);
    expect(resolveExecutable("brewed", options)).toBe(extra);
    expect(resolveExecutable("data", options)).toBeUndefined();
    expect(resolveExecutable(tool)).toBe(tool);
  });

  it("finds VS Code, Windows Terminal and PowerShell on Windows", () => {
    const resolved: Record<string, string> = {
      code: "C:\\VSCode\\bin\\code.cmd",
      "wt.exe": "C:\\WindowsApps\\wt.exe",
    };
    const resolve = (command: string) => resolved[command];
    expect(findTools("win32", { resolve, exists: (f) => f === "C:\\VSCode\\Code.exe" })).toEqual({
      vsCode: "C:\\VSCode\\Code.exe",
      terminal: "C:\\WindowsApps\\wt.exe",
      powerShell: "powershell.exe",
    });
    expect(
      findTools("win32", {
        resolve: (c) => (c === "pwsh.exe" ? "C:\\pwsh\\pwsh.exe" : resolve(c)),
        exists: () => false,
      }),
    ).toMatchObject({ vsCode: "C:\\VSCode\\bin\\code.cmd", powerShell: "C:\\pwsh\\pwsh.exe" });
  });

  it("finds VS Code in its install folders when code is not on PATH", () => {
    const env = { LOCALAPPDATA: "C:\\Users\\someone\\AppData\\Local", ProgramFiles: "C:\\Program Files" };
    const installed = "C:\\Program Files\\Microsoft VS Code\\Code.exe";
    const tools = findTools("win32", { env, resolve: () => undefined, exists: (f) => f === installed });
    expect(tools).toEqual({ vsCode: installed, powerShell: "powershell.exe" });
  });

  it("finds apps in /Applications and ~/Applications on macOS", () => {
    const installed = new Set([
      "/Applications/Visual Studio Code.app",
      "/Users/someone/Applications/Rider.app",
      "/System/Applications/Utilities/Terminal.app",
    ]);
    expect(findTools("darwin", { home: "/Users/someone", exists: (f) => installed.has(f) })).toEqual({
      vsCode: "/Applications/Visual Studio Code.app",
      terminal: "/System/Applications/Utilities/Terminal.app",
      powerShell: "pwsh",
      rider: "/Users/someone/Applications/Rider.app",
    });
  });
});

describe("starting programs", () => {
  /** Node writes its working folder and arguments (after the output path) as JSON. */
  const DUMP = `const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({cwd:process.cwd(),args:process.argv.slice(2)}))`;
  const TRICKY = [
    "plain",
    "with space",
    'say "hi"',
    "trailing\\",
    "C:\\folder with space\\",
    "",
    String.raw`a\\"b`,
    "tab\there",
    "&|<>^%PATH%!",
    "æøå ✓",
  ];

  let temp: TempDir;
  beforeEach(() => {
    temp = new TempDir();
  });
  afterEach(() => temp.dispose());

  async function readDump(file: string): Promise<{ cwd: string; args: string[] }> {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
      } catch {
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    throw new Error(`${file} was not written`);
  }

  const same = (a: string, b: string) =>
    expect(fs.realpathSync(a).toLowerCase()).toBe(fs.realpathSync(b).toLowerCase());

  it("passes a list of arguments through unchanged", async () => {
    const out = temp.combine("argv.json");
    const work = temp.dir("work dir");
    expect(
      await startProcess({ file: process.execPath, args: ["-e", DUMP, out, ...TRICKY], cwd: work }),
    ).toBeUndefined();
    const dump = await readDump(out);
    expect(dump.args).toEqual(TRICKY);
    same(dump.cwd, work);
  });

  it("passes a command line from grove.json through as written", async () => {
    const out = temp.combine("argv.json");
    const line = windows
      ? windowsCommandLine(["-e", DUMP, out, ...TRICKY])
      : `-e '${DUMP}' '${out}' 'with space' "say \\"hi\\"" trailing\\\\ ''`;
    expect(await startProcess({ file: process.execPath, args: line })).toBeUndefined();
    expect((await readDump(out)).args).toEqual(windows ? TRICKY : ["with space", 'say "hi"', "trailing\\", ""]);
  });

  it("ignores a working folder that does not exist", async () => {
    const out = temp.combine("argv.json");
    const spec = { file: process.execPath, args: ["-e", DUMP, out, "x"], cwd: temp.combine("missing") };
    expect(await startProcess(spec)).toBeUndefined();
    expect((await readDump(out)).args).toEqual(["x"]);
  });

  it.runIf(windows)("runs .cmd programs through cmd.exe", async () => {
    const out = temp.combine("argv.json");
    temp.file("dump.js", DUMP.replace("process.argv[1]", "process.argv[2]").replace("slice(2)", "slice(3)"));
    const cmd = temp.file("tool dir/dump.cmd", `@"${process.execPath}" "%~dp0..\\dump.js" %*\r\n`);
    const args = [out, "with space", 'say "hi"', "trailing\\", "a&b", "x(y)", "plain", "æøå"];
    expect(await startProcess({ file: cmd, args })).toBeUndefined();
    expect((await readDump(out)).args).toEqual(args.slice(1));
  });

  it.runIf(windows)("starts through the shell with the same arguments", async () => {
    const out = temp.combine("argv.json");
    const spec = { file: process.execPath, args: ["-e", DUMP, out, ...TRICKY], shell: true };
    expect(await startProcess(spec, { hidden: true })).toBeUndefined();
    expect((await readDump(out)).args).toEqual(TRICKY);
  });

  it("reports a program that is not there", async () => {
    const message = await startProcess({ file: "grove-no-such-command-1f2e", args: [] }, { hidden: true });
    expect(message).toMatch(/^Could not start grove-no-such-command-1f2e: ./);
  });
});

describe("saved tool lookup", () => {
  let temp: TempDir;
  beforeEach(() => {
    temp = new TempDir();
  });
  afterEach(() => temp.dispose());

  const lookup = (builtMs: number): MachineTools => ({
    builtMs,
    visualStudios: [vs2026],
    tools: windowsTools,
  });

  it("is reused while recent and redone when old, forced or missing", async () => {
    let detections = 0;
    const detect = async (now: number) => {
      detections++;
      return lookup(now);
    };
    const t0 = Date.UTC(2026, 10, 1);

    expect(await loadMachineTools(temp.path, { now: t0, detect })).toEqual(lookup(t0));
    expect(readMachineTools(temp.path)).toEqual(lookup(t0));
    expect(await loadMachineTools(temp.path, { now: t0 + 60_000, detect })).toEqual(lookup(t0));
    expect(detections).toBe(1);

    await loadMachineTools(temp.path, { now: t0 + 60_000, detect, force: true });
    await loadMachineTools(temp.path, { now: t0 + 60_000 + MACHINE_TOOLS_MAX_AGE_MS, detect });
    expect(detections).toBe(3);
  });

  it("ignores a corrupt file", () => {
    temp.file("tools.json", "{ not json");
    expect(readMachineTools(temp.path)).toBeNull();
    temp.file("tools.json", JSON.stringify({ version: 99, builtMs: 1, visualStudios: [], tools: {} }));
    expect(readMachineTools(temp.path)).toBeNull();
  });
});
