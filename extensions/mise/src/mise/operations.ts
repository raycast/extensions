import type { OutdatedResult } from "./outdated";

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

export type Caveat = { title: string; message: string; next?: Retry };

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
  const error = lines.find((line) => line.startsWith("mise ERROR ") && !line.startsWith("mise ERROR Version"));
  const reason = error?.slice("mise ERROR ".length) ?? lines[lines.length - 1] ?? "";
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
  return skills ? { title: `Skills not upgraded: ${skills}`, message } : undefined;
}

// Only the unqualified upgrade updates skills. Keep it separate from the named
// inactive installs so --inactive cannot pick up older copies of configured tools.
export function upgradeAll(options: UpgradeOptions, updates?: OutdatedResult): MiseOperation {
  const configured = upgrade(undefined, { ...options, inactive: false });
  if (!updates) return configured;
  if (updates.unchecked.length) {
    const names = updates.unchecked.map((tool) => tool.name).join(", ");
    configured.successTitle = `Upgrade finished. Couldn't check ${names}`;
    configured.partialFailure = (stderr) => skillsFailure(stderr, configured.successTitle);
  }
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
  if (tool) return op;
  return {
    ...op,
    partialFailure: (stderr) => skillsFailure(stderr, "All tools were upgraded"),
  };
}

// Since 2026.11.12 `mise upgrade --vulnerable` exits 0 when an affected tool has no newer version in its
// configured range, and says so only on stderr:
//   mise WARN  known vulnerabilities, but no newer version in the configured range: jq@1.8.1, npm:lodash@4.17.15
//   Run `mise upgrade --vulnerable --bump` to upgrade past the range.
const OUT_OF_RANGE_WARNING = /no newer version in the configured range: (.+)$/m;

export function upgradeVulnerable(options: UpgradeOptions = {}): MiseOperation {
  return {
    args: ["upgrade", "--vulnerable", ...upgradeFlags(options)],
    title: "Upgrading vulnerable tools…",
    successTitle: "Vulnerable tools upgraded",
    failureTitle: "Upgrading vulnerable tools failed",
    caveat: (stderr) => {
      const stuck = OUT_OF_RANGE_WARNING.exec(stderr)?.[1].trim();
      if (!stuck) return undefined;
      return {
        title: `Still vulnerable: ${stuck}`,
        message: "No newer version in the configured range",
        next: options.bump
          ? undefined
          : { title: "Upgrade Past Range", op: upgradeVulnerable({ ...options, bump: true }) },
      };
    },
  };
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
  };
}

// `mise unuse` drops the request from whichever config declares it and prunes only that version;
// versions no config asked for stay installed until uninstall --all. A tool no config declares
// has nothing to unuse, so it goes straight to uninstall --all.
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

export function runTask(name: string): MiseOperation {
  return {
    args: ["run", name],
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
