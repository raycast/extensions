import * as path from "node:path";
import { OpenWithRule } from "../config";
import { expandEnv } from "../paths";
import { PatternList } from "../patterns";
import { preferredInstallation, VsInstallation, vsLabel } from "../vs/vswhere";
import { LaunchAction, LaunchContext, LaunchEnvironment } from "./model";
import { expandPlaceholders } from "./placeholders";

const SOLUTION_EXTENSIONS = new Set([".sln", ".slnx"]);
const RUNNABLE_EXTENSIONS = new Set([".exe", ".com", ".bat", ".cmd", ".ps1"]);

/**
 * The actions for an item, in menu order. The first is what Enter does:
 *   1. the first matching open-with rule marked default;
 *   2. else, for .sln/.slnx, the preferred Visual Studio (Windows) or Rider (macOS);
 *   3. else open it the way the OS does.
 * Then: the other Visual Studio installations, the other matching rules (file order), the
 * worktree (or folder) in Explorer/Finder, a terminal and VS Code, copy path, copy branch, and
 * run as administrator for programs and scripts (Windows). Folders get no file rules.
 */
export function planActions(
  context: LaunchContext,
  rules: readonly OpenWithRule[],
  environment: LaunchEnvironment,
): LaunchAction[] {
  const { platform, tools } = environment;
  const windows = platform === "win32";
  const actions: LaunchAction[] = [];
  const extension = context.isFolder ? "" : path.extname(context.name).toLowerCase();
  const isSolution = SOLUTION_EXTENSIONS.has(extension);
  const matchingRules = context.isFolder ? [] : rules.filter((r) => PatternList.parse(r.pattern).matches(context.name));
  const defaultRule = matchingRules.find((r) => r.default);
  const preferredVs = isSolution
    ? preferredInstallation(environment.visualStudios, environment.preferredVisualStudio)
    : undefined;

  // Enter
  if (defaultRule) {
    actions.push(fromRule(defaultRule, context, platform));
  } else if (isSolution && preferredVs) {
    actions.push(openInVisualStudio(preferredVs, context));
  } else if (isSolution && !windows && tools.rider) {
    actions.push({
      kind: "rider",
      title: "Open in Rider",
      spec: { file: context.path, args: [], shell: true, app: tools.rider },
      historyPath: context.path,
    });
  } else {
    actions.push({
      kind: "open",
      title: "Open",
      spec: { file: context.path, args: [], cwd: context.dir, shell: true },
      historyPath: context.path,
    });
  }

  // Specific Visual Studio installations, when there is a choice.
  if (isSolution && environment.visualStudios.length > 1) {
    const primary = defaultRule ? undefined : preferredVs;
    for (const vs of environment.visualStudios.filter((v) => v !== primary)) {
      actions.push(openInVisualStudio(vs, context));
    }
  }

  // The other matching rules, in file order.
  for (const rule of matchingRules.filter((r) => r !== defaultRule)) {
    actions.push(fromRule(rule, context, platform));
  }

  const place = context.inGit ? "Worktree" : "Folder";
  const target = context.worktree;
  actions.push({
    kind: "explorer",
    title: `Open ${place} in ${windows ? "Explorer" : "Finder"}`,
    spec: { file: target, args: [], shell: true },
  });
  if (tools.terminal) {
    actions.push({
      kind: "terminal",
      title: `Open Terminal in ${place}`,
      spec: windows
        ? { file: tools.terminal, args: ["-d", target], cwd: target }
        : { file: target, args: [], shell: true, app: tools.terminal },
    });
  }
  if (tools.vsCode) {
    actions.push({
      kind: "vsCode",
      title: `Open ${place} in VS Code`,
      spec: windows
        ? { file: tools.vsCode, args: [target], cwd: target }
        : { file: target, args: [], shell: true, app: tools.vsCode },
    });
  }

  actions.push({ kind: "copyPath", title: "Copy Path", copyText: context.path });
  if (context.branch) {
    actions.push({ kind: "copyBranch", title: "Copy Branch Name", copyText: context.branch });
  }

  if (windows && RUNNABLE_EXTENSIONS.has(extension)) {
    actions.push({
      kind: "runAsAdmin",
      title: "Run as Administrator",
      spec:
        extension === ".ps1"
          ? { file: tools.powerShell, args: ["-NoExit", "-File", context.path], cwd: context.dir, admin: true }
          : { file: context.path, args: [], cwd: context.dir, admin: true },
      historyPath: context.path,
    });
  }
  return actions;
}

function openInVisualStudio(vs: VsInstallation, context: LaunchContext): LaunchAction {
  return {
    kind: "visualStudio",
    title: `Open in ${vsLabel(vs)}`,
    spec: { file: vs.devenvPath, args: [context.path], cwd: context.dir },
    visualStudio: vs,
    historyPath: context.path,
  };
}

/** Placeholders everywhere; environment variables in the command and working folder, not the arguments. */
function fromRule(rule: OpenWithRule, context: LaunchContext, platform: NodeJS.Platform): LaunchAction {
  const expand = (text: string) => expandEnv(expandPlaceholders(text, context), { platform });
  return {
    kind: "rule",
    title: rule.name,
    spec: {
      file: expand(rule.command),
      args: expandPlaceholders(rule.args, context),
      cwd: rule.workingDir ? expand(rule.workingDir) : context.dir,
    },
    historyPath: context.path,
  };
}
