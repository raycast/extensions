import type { VulnerableTool } from "./audit";
import { parseUnchecked, type OutdatedResult } from "./outdated";

// `andThen` holds further mise command lines run in order after `args`; only a recognized partial failure of the first step can continue.
export type MiseOperation = {
  args: string[];
  andThen?: string[][];
  title: string;
  successTitle: string;
  failureTitle: string;
  retry?: (stderr: string) => Retry | undefined;
  // A run that exits 0 can still leave work undone; this reads that from stderr.
  caveat?: (stderr: string) => Caveat | undefined;
  // A run that exits non-zero after its main work finished; this reads what was left undone.
  partialFailure?: (stderr: string) => Caveat | undefined;
};

// `failed` shows the toast in red: what was asked didn't happen, though mise may have exited 0. A version that
// prune keeps because something needs it, or an upgrade with nothing to do, is not a failure.
export type Caveat = { title: string; message: string; failed?: true; next?: Retry };

export type Retry = { title: string; op: MiseOperation };

export type Progress = { kind: "progress"; message: string } | { kind: "summary"; message: string };

export type UseOptions = { configFile?: string; jobs?: number; toolOptions?: Record<string, string> };
// `global` upgrades only what the global and system config request (see GLOBAL_FLAG_SINCE).
export type UpgradeOptions = { global?: boolean; bump?: boolean; inactive?: boolean; jobs?: number; prune?: boolean };
export type UninstallOptions = { unuse?: { configFile: string; requested: string } };
export type PruneScope = "all" | "tools" | "configs";

function jobsFlag(jobs: number | undefined): string[] {
  return jobs === undefined ? [] : ["-j", String(jobs)];
}

export function addGlobally(tool: string, version = "latest", options: UseOptions = {}): MiseOperation {
  const spec = `${tool}@${version}`;
  const target = options.configFile ? ["--path", options.configFile] : ["-g"];
  const toolOptions = Object.entries(options.toolOptions ?? {}).flatMap(([key, value]) => [
    "--tool-option",
    `${key}=${value}`,
  ]);
  return {
    args: ["use", ...target, ...jobsFlag(options.jobs), ...toolOptions, spec],
    title: `Adding ${tool}…`,
    successTitle: `${tool} added`,
    failureTitle: `Adding ${tool} failed`,
    retry: (stderr) =>
      LOW_DOWNLOADS_HINT.test(stderr) && !options.toolOptions?.allow_low_downloads
        ? {
            title: "Allow Low Downloads and Retry",
            op: addGlobally(tool, version, {
              ...options,
              toolOptions: { ...options.toolOptions, allow_low_downloads: "true" },
            }),
          }
        : undefined,
  };
}

// mise refuses npm packages under its weekly-download threshold and prints this hint.
const LOW_DOWNLOADS_HINT = /allow_low_downloads = true/;

export const SIGNER_GUIDE = "https://mise.jdx.dev/dev-tools/backends/packslip.html#pinned-signers";

export function signerChange(stderr: string) {
  const match =
    /lockfile generation would change the recorded signer; previous files were preserved: recorded (\S+) but the new entry has (\S+) \(([\w-]+)@([^\s]+) on [^,]+, packslip:/.exec(
      stderr,
    );
  if (match) return { previous: match[1], proposed: match[2], name: match[3], version: match[4] };
}

export function failureMessage(stderr: string): string {
  const signer = signerChange(stderr);
  if (signer) return `Verify the new signer for ${signer.name}@${signer.version}. Lockfiles unchanged.`;
  const lines = stderr
    .trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  // mise reports a config it can't parse as "× Invalid TOML in config file", above a drawing of the spot.
  const error =
    lines.find((line) => line.startsWith("mise ERROR ") && !line.startsWith("mise ERROR Version")) ??
    lines.find((line) => line.startsWith("× "));
  const reason = error?.replace(/^(mise ERROR|×) /, "") ?? lines[lines.length - 1] ?? "";
  return stderr.includes("previous lockfiles were preserved") ? `Lockfiles unchanged. ${reason}` : reason;
}

function upgradeFlags(options: UpgradeOptions): string[] {
  return [
    ...(options.global ? ["--global"] : []),
    ...(options.bump ? ["--bump"] : []),
    ...(options.inactive ? ["--inactive"] : []),
    ...jobsFlag(options.jobs),
    ...(options.prune ? ["--prune"] : []),
  ];
}

// Since 2026.12.3 (jdx/mise#16439) a plain `mise upgrade` also upgrades the skills `[skills]` declares.
// It upgrades every tool first and only then fails on a skill, exiting 1 with:
//   mise ERROR could not upgrade skills: review, deploy
// Naming a tool leaves skills alone.
// Also used by the Terminal runner. Keep the expressions compatible with awk.
export const SKILLS_FAILED = /^mise ERROR could not upgrade skills: (.+)$/;
export const ERROR_FOOTER = /^mise ERROR (Version:|Run with --verbose)/;

function skillsFailure(stderr: string, message: string): Caveat | undefined {
  const errors = stderr.split("\n").filter((line) => line.startsWith("mise ERROR ") && !ERROR_FOOTER.test(line));
  const skills = errors.length === 1 && SKILLS_FAILED.exec(errors[0])?.[1].trim();
  return skills ? { title: `Skills not upgraded: ${skills}`, message, failed: true } : undefined;
}

// `mise upgrade <tool>` also exits 0 when it upgraded nothing, and says so only on stderr. Since
// 2026.12.21 (jdx/mise#17641) a tool no config asks for gets a warning, one line per tool:
//   mise WARN  jq is not configured here, so it was not checked for updates
//   mise WARN  jq is not configured here, so it was not checked for updates; did you mean `github:jqlang/jq`?
// Older mise calls it up to date.
const NOT_CONFIGURED = / is (not configured here, so it was not checked for updates.*)$/m;
const UP_TO_DATE = /All tools are up to date$/m;
//   mise Newer versions are available but do not match the configured version ranges:
//     jq 1.7.1 → 1.8.2 (~/.config/mise/config.toml)
const OUT_OF_RANGE_UPDATE = /Newer versions are available but do not match .+\n.+ → (\S+) \(/;
// While an older install stays on disk, --inactive can "upgrade" it again on every run:
//   mise ████████████████ 1/1 · installed 0 tools · 1 already installed in 3ms
// A --bump to an installed version prints the same but does change the config.
const ALREADY_INSTALLED = /· installed 0 tools · 1 already installed/;

// A tool mise can't find, such as a deleted GitHub repository, gets only this warning, and still counts as up to
// date. mise looks up every configured tool, so an upgrade that names one can print it for another:
//   mise WARN  Failed to resolve tool version list for github:owner/gone: … not found (404 …)
function unresolved(stderr: string): string[] {
  return [...stderr.matchAll(/Failed to resolve tool version list for (.+?): /g)].map((match) => match[1]);
}

function notUpgraded(tool: string, stderr: string, inactive?: boolean): Caveat | undefined {
  const notConfigured = NOT_CONFIGURED.exec(stderr)?.[1];
  if (notConfigured)
    return {
      title: `${tool} not upgraded`,
      message: notConfigured.replace("not configured here", "not in your global config"),
      failed: true,
    };
  if (parseUnchecked(stderr).length || unresolved(stderr).includes(tool))
    return {
      title: `Couldn't check ${tool} for updates`,
      message: "mise could not look up its latest version",
      failed: true,
    };
  const newer = OUT_OF_RANGE_UPDATE.exec(stderr)?.[1];
  if (newer)
    return { title: `${tool} not upgraded`, message: `${newer} is outside the configured range`, failed: true };
  const nothing = `Nothing to upgrade for ${tool}`;
  if (UP_TO_DATE.test(stderr)) return { title: nothing, message: "mise reports it is up to date" };
  if (inactive && ALREADY_INSTALLED.test(stderr))
    return { title: nothing, message: "the latest version is already installed" };
  return undefined;
}

// When an upgrade of everything did upgrade something, a tool on GitHub that mise couldn't look up gets no line of
// its own, only this warning, which leaves out the backend (aqua:jqlang/jq):
//   mise WARN  Remote versions cannot be fetched for jqlang/jq: failed to read GitHub releases of jqlang/jq …
function unfetched(stderr: string): string[] {
  return [...stderr.matchAll(/Remote versions cannot be fetched for (.+?): /g)].map((match) => match[1]);
}

// An upgrade of everything also exits 0 when mise couldn't look some tools up. `known` are inactive ones that an
// earlier check couldn't look up, so this upgrade doesn't try them.
function ofEverything(known: string[] = []): Pick<MiseOperation, "caveat" | "partialFailure"> {
  const caveat = (stderr: string): Caveat | undefined => {
    const checked = parseUnchecked(stderr).map((tool) => tool.name);
    const named = [...new Set([...known, ...checked, ...unresolved(stderr)])];
    const names = [...named, ...unfetched(stderr).filter((id) => !named.some((name) => name.endsWith(`:${id}`)))];
    if (!names.length) return undefined;
    const [what, message] =
      names.length === 1
        ? [names[0], "mise could not look up its latest version"]
        : [`${names.length} tools`, names.join(", ")];
    return { title: `Upgrade finished. Couldn't check ${what}`, message, failed: true };
  };
  return {
    caveat,
    partialFailure: (stderr) => skillsFailure(stderr, caveat(stderr)?.title ?? "All tools were upgraded"),
  };
}

// Only the unqualified upgrade updates skills. Keep it separate from the named
// inactive installs so --inactive cannot pick up older copies of configured tools.
export function upgradeAll(options: UpgradeOptions, updates?: OutdatedResult): MiseOperation {
  const configured = {
    ...upgrade(undefined, { ...options, inactive: false }),
    ...ofEverything(updates?.unchecked.filter((tool) => tool.inactive).map((tool) => tool.name)),
  };
  if (!updates) return configured;
  const inactive = updates.tools.filter((tool) => tool.inactive).map((tool) => tool.name);
  if (!inactive.length) return configured;
  const flags = upgradeFlags({ inactive: true, jobs: options.jobs, prune: options.prune });
  return {
    ...configured,
    andThen: [["upgrade", ...flags, "--", ...inactive]],
  };
}

export function upgrade(tool?: string, options: UpgradeOptions = {}): MiseOperation {
  const op: MiseOperation = {
    args: ["upgrade", ...upgradeFlags(options), ...(tool ? [tool] : [])],
    title: tool ? `Upgrading ${tool}…` : "Upgrading all tools…",
    successTitle: tool ? `${tool} upgraded` : "All tools upgraded",
    failureTitle: tool ? `Upgrading ${tool} failed` : "Upgrading all tools failed",
  };
  if (tool) return { ...op, caveat: (stderr) => notUpgraded(tool, stderr, options.inactive) };
  return { ...op, ...ofEverything() };
}

// Since 2026.11.12 `mise upgrade --vulnerable` exits 0 when an affected tool stays vulnerable, and says so only
// on stderr. With --bump the first line leaves out "in the configured range":
//   mise WARN  known vulnerabilities, but no newer version in the configured range: jq@1.8.1, npm:lodash@4.17.15
//   Run `mise upgrade --vulnerable --bump` to upgrade past the range.
//   mise WARN  upgrading to versions that still have known vulnerabilities: npm:lodash@3.10.1
//   mise WARN  known vulnerabilities in tools with `bump = false`, which stay in the configured range: jq@1.8.1
const STILL_VULNERABLE =
  /(?:no newer version(?: in the configured range)?|versions that still have known vulnerabilities|which stay in the configured range): (.+)$/gm;

// mise rejects --global --inactive, so vulnerable inactive installs get their own run, named by tool
// as in upgradeAll.
export function upgradeVulnerable(options: UpgradeOptions = {}, vulnerable: VulnerableTool[] = []): MiseOperation {
  const inactive = [...new Set(vulnerable.filter((tool) => tool.inactive).map((tool) => tool.tool))];
  const configured = vulnerable.filter((tool) => !tool.inactive).map((tool) => tool.tool);
  const flags = upgradeFlags({ inactive: true, jobs: options.jobs, prune: options.prune });
  // A tool that is only installed has no range to bump.
  const canBump = (spec: string) => {
    const name = spec.slice(0, spec.lastIndexOf("@"));
    return !inactive.includes(name) || configured.includes(name);
  };
  return {
    args: ["upgrade", "--vulnerable", ...upgradeFlags(options)],
    andThen: inactive.length ? [["upgrade", "--vulnerable", ...flags, "--", ...inactive]] : undefined,
    title: "Upgrading vulnerable tools…",
    // mise keeps a replaced version for a day by default, and the audit lists it until then.
    successTitle:
      inactive.length && !options.prune
        ? "Vulnerable tools upgraded, old versions kept until pruned"
        : "Vulnerable tools upgraded",
    failureTitle: "Upgrading vulnerable tools failed",
    caveat: (stderr) => {
      const stuck = [...stderr.matchAll(STILL_VULNERABLE)].flatMap((match) => match[1].trim().split(", "));
      if (!stuck.length) return undefined;
      const title = `Still vulnerable: ${stuck.join(", ")}`;
      if (options.bump || !stuck.some(canBump))
        return { title, message: "mise found no fixed version it can use", failed: true };
      return {
        title,
        message: "No fixed version in the configured range",
        failed: true,
        next: { title: "Upgrade Past Range", op: upgradeVulnerable({ ...options, bump: true }) },
      };
    },
  };
}

// `mise prune` and `mise unuse` exit 0 after keeping a version, and say why only on stderr. The reasons:
//   mise jq@1.7.1 is kept: required by ~/src/app/mise.toml
//   mise jq@1.7.1 is kept: still running as pid 38054 (jq)
//   mise jq@1.7.1 is kept: needed before by ~/src/app/mise.toml (not trusted)
// The last is a config mise can't read now, since 2026.12.20 (jdx/mise#17615).
const KEPT = /(\S+) is kept: (.+)$/gm;
// Since 2026.12.19 (jdx/mise#17573) mise removes nothing when it can't see every process:
//   mise WARN  not pruning: some of your running processes are hidden from mise, for example by a sandbox or container, so any version may still be in use
// Up to the first comma is enough for a toast; Copy Logs has the rest.
const NOT_PRUNING = /not pruning: ([^,\n]+)/;
// Printed only at the default log level, so its absence does not mean nothing was removed.
const REMOVED = /· removed [1-9]/;

// Keyed by reason, since one unreadable config usually keeps several tools.
function keptVersions(stderr: string): Map<string, string[]> {
  const kept = new Map<string, string[]>();
  for (const [, version, reason] of stderr.matchAll(KEPT)) kept.set(reason, [...(kept.get(reason) ?? []), version]);
  return kept;
}

function notPruned(stderr: string): Caveat | undefined {
  const nothing = NOT_PRUNING.exec(stderr)?.[1];
  if (nothing) return { title: "No versions pruned", message: nothing, failed: true };
  const kept = [...keptVersions(stderr)];
  const count = kept.flatMap(([, versions]) => versions).length;
  if (count === 0) return undefined;
  const did = REMOVED.test(stderr) ? "Pruned others, kept" : "Kept";
  if (count === 1) return { title: `${did} ${kept[0][1][0]}`, message: kept[0][0] };
  return {
    title: `${did} ${count} versions`,
    message: kept.map(([reason, versions]) => `${versions.join(", ")} ${reason}`).join("; "),
  };
}

// `mise unuse` leaves the config alone when the entry is no longer there, and still prunes the version:
//   mise WARN  no matching tool request found in ~/.config/mise/config.toml; nothing was removed
const NO_REQUEST = /no matching tool request found in (.+); nothing was removed$/m;

function notUnused(spec: string, stderr: string): Caveat | undefined {
  const kept = [...keptVersions(stderr).keys()].join("; ") || NOT_PRUNING.exec(stderr)?.[1];
  const configFile = NO_REQUEST.exec(stderr)?.[1];
  if (!configFile)
    return kept ? { title: `${spec} removed from config but still installed`, message: kept, failed: true } : undefined;
  const missing = `no matching entry in ${configFile}`;
  if (kept) return { title: `${spec} not uninstalled`, message: `${kept}; ${missing}`, failed: true };
  return { title: REMOVED.test(stderr) ? `${spec} uninstalled` : `${spec} not found in config`, message: missing };
}

// `mise unuse` matches the request as written in the config (node@lts), not the version it resolved to.
export function uninstall(tool: string, version: string, options: UninstallOptions = {}): MiseOperation {
  const spec = `${tool}@${version}`;
  const { unuse } = options;
  return {
    args: unuse ? ["unuse", "--path", unuse.configFile, `${tool}@${unuse.requested}`] : ["uninstall", spec],
    title: `Uninstalling ${spec}…`,
    successTitle: unuse ? `${spec} uninstalled and removed from config` : `${spec} uninstalled`,
    failureTitle: `Uninstalling ${spec} failed`,
    caveat: unuse && ((stderr) => notUnused(spec, stderr)),
  };
}

// `mise unuse` drops the request from whichever config declares it and prunes only that version;
// versions no config asked for stay installed until uninstall --all. A tool no config declares
// has nothing to unuse, so it goes straight to uninstall --all. That deletes what unuse kept, so no caveat.
export function remove(tool: string, { configured }: { configured: boolean }): MiseOperation {
  const uninstallAll = ["uninstall", "--all", tool];
  return {
    ...(configured ? { args: ["unuse", tool], andThen: [uninstallAll] } : { args: uninstallAll }),
    title: `Removing ${tool}…`,
    successTitle: `${tool} removed`,
    failureTitle: `Removing ${tool} failed`,
  };
}

const PRUNE: Record<PruneScope, { flags: string[]; what: string }> = {
  all: { flags: [], what: "unused versions" },
  tools: { flags: ["--tools"], what: "unused versions" },
  configs: { flags: ["--configs"], what: "stale config links" },
};

export function prune(scope: PruneScope = "all"): MiseOperation {
  const { flags, what } = PRUNE[scope];
  return {
    args: ["prune", ...flags],
    title: `Pruning ${what}…`,
    successTitle: `Pruned ${what}`,
    failureTitle: "Prune failed",
    caveat: notPruned,
  };
}

export function clearCache(): MiseOperation {
  return {
    args: ["cache", "clear"],
    title: "Clearing cache…",
    successTitle: "Cache cleared",
    failureTitle: "Clearing cache failed",
  };
}

// `global` looks the named task up among the global ones only (see RUN_GLOBAL_SINCE). mise passes
// everything after the name to the task, so the flag goes before it.
export function runTask(name: string, { global }: { global: boolean }): MiseOperation {
  return {
    args: ["run", ...(global ? ["--global"] : []), name],
    title: `Running ${name}…`,
    successTitle: `${name} finished`,
    failureTitle: `${name} failed`,
  };
}

// mise runs every task with the tag, in parallel up to --jobs, and cancels the rest when one fails.
// --tag=<tag> keeps a tag that starts with - from being read as a flag.
export function runTaggedTasks(tag: string): MiseOperation {
  return {
    args: ["run", `--tag=${tag}`],
    title: `Running tasks tagged ${tag}…`,
    successTitle: `Tasks tagged ${tag} finished`,
    failureTitle: `Tasks tagged ${tag} failed`,
  };
}

// `run` is the command's words; mise shell-quotes each one (see splitCommand). The description goes
// as --description=… so one starting with - is not read as a flag.
export function addTask(name: string, fields: { description: string; run: string[] }): MiseOperation {
  const description = fields.description ? [`--description=${fields.description}`] : [];
  return {
    args: ["tasks", "add", "--global", ...description, name, "--", ...fields.run],
    title: `Creating ${name}…`,
    successTitle: `${name} created`,
    failureTitle: `Creating ${name} failed`,
  };
}

// Changes only the fields given, in the file the task list says defines the task. An empty
// description removes the field.
export function editTask(
  task: { name: string; source: string },
  changes: { description?: string; run?: string[] },
): MiseOperation {
  const description =
    changes.description === undefined
      ? []
      : changes.description
        ? [`--description=${changes.description}`]
        : ["--unset", "description"];
  return {
    args: [
      "tasks",
      "set",
      "--path",
      task.source,
      ...description,
      task.name,
      ...(changes.run ? ["--", ...changes.run] : []),
    ],
    title: `Saving ${task.name}…`,
    successTitle: `${task.name} saved`,
    failureTitle: `Saving ${task.name} failed`,
  };
}

// `tasks rm` asks first and fails without a terminal unless --yes; the extension confirms instead.
export function deleteTask(task: { name: string; source: string }): MiseOperation {
  return {
    args: ["tasks", "rm", "--yes", "--path", task.source, task.name],
    title: `Deleting ${task.name}…`,
    successTitle: `${task.name} deleted`,
    failureTitle: `Deleting ${task.name} failed`,
  };
}

const HEADER = /^by @jdx \S+ (.+)$/;
const TOOL = /^✓ (\S+)\s+(\S+)/;
const SUMMARY = /^\S*\s*\d+\/\d+ · (.+)$/;

export function parseProgressLine(line: string): Progress | undefined {
  const body = line.startsWith("mise ") ? line.slice("mise ".length).trim() : undefined;
  if (!body) return undefined;
  if (body.startsWith("downloading artifact for lock-time provenance verification:")) {
    return { kind: "progress", message: "Verifying downloads for the lockfile…" };
  }
  const header = HEADER.exec(body);
  if (header) return { kind: "progress", message: header[1] };
  const tool = TOOL.exec(body);
  if (tool) return { kind: "progress", message: `✓ ${tool[1]} ${tool[2]}` };
  const summary = SUMMARY.exec(body);
  if (summary) return { kind: "summary", message: summary[1] };
  return undefined;
}
