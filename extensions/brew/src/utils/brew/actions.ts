/**
 * Homebrew action utilities.
 *
 * Provides functions for installing, uninstalling, and upgrading packages.
 */

import { existsSync } from "fs";
import { userInfo } from "os";
import { basename, dirname } from "path";
import { Cask, Formula, Nameable, PinKind, Pinnable } from "../types";
import { BrewError, ensureError } from "../errors";
import {
  cleanupEnv,
  findBlocked,
  fixCommands,
  heldBack,
  inspectKeg,
  stillInstalled,
  settleCleanup,
  snapshotCleanup,
  type BlockedKeg,
} from "./cleanup";
import { parseCleanup, parseCleanupLine, unprotected, type CleanupItem, type CleanupSkip } from "./cleanup-output";
import { DRY_RUN_ENV, formatBrewSize } from "./dry-run";
import { brewExecutable, brewPath } from "./paths";
import { actionsLogger } from "../logger";
import { preferences } from "../preferences";
import { execBrew, execBrewJson } from "./commands";
import { execBrewWithProgress, LineSplitter, ProgressCallback } from "./progress";
import { brewIdentifier, brewCaskOption, isCask, shellQuote } from "./helpers";
import { parseBrewDoctor, type DoctorReport } from "./doctor";
import { ExecError, ExecResult } from "../types";
import { changingHomebrew } from "./widget-invalidation";

/**
 * Install a package.
 */
export async function brewInstall(installable: Cask | Formula, cancel?: AbortSignal): Promise<void> {
  const identifier = brewIdentifier(installable);
  const isCaskType = isCask(installable);
  actionsLogger.log("Installing package", {
    identifier,
    type: isCaskType ? "cask" : "formula",
  });
  await changingHomebrew(() => execBrew(`install ${brewCaskOption(installable)} ${identifier}`, { signal: cancel }));
  if (isCaskType) {
    (installable as Cask).installed = (installable as Cask).version;
  } else {
    installable.installed = [{ version: installable.versions.stable, installed_on_request: true }];
  }
  actionsLogger.log("Package installed successfully", { identifier });
}

/**
 * Install a package with real-time progress updates.
 */
export async function brewInstallWithProgress(
  installable: Cask | Formula,
  onProgress?: ProgressCallback,
  cancel?: AbortSignal,
): Promise<void> {
  const identifier = brewIdentifier(installable);
  const isCaskType = isCask(installable);
  actionsLogger.log("Installing package with progress", {
    identifier,
    type: isCaskType ? "cask" : "formula",
  });
  await changingHomebrew(() =>
    execBrewWithProgress(`install ${brewCaskOption(installable)} ${identifier}`, onProgress, cancel),
  );
  if (isCaskType) {
    (installable as Cask).installed = (installable as Cask).version;
  } else {
    installable.installed = [{ version: installable.versions.stable, installed_on_request: true }];
  }
  actionsLogger.log("Package installed successfully", { identifier });
}

/**
 * Ask Homebrew what installing a package WOULD do, without doing it.
 *
 * `--no-ask` collapses brew 7's ask-mode double print to one copy.
 */
export async function brewInstallDryRun(installable: Cask | Formula, cancel?: AbortSignal): Promise<ExecResult> {
  const identifier = brewIdentifier(installable);
  actionsLogger.log("Previewing install", { identifier, type: isCask(installable) ? "cask" : "formula" });
  return execBrew(`install --dry-run --no-ask ${brewCaskOption(installable)} ${identifier}`, {
    signal: cancel,
    env: DRY_RUN_ENV,
  });
}

/**
 * Ask Homebrew what upgrading would do, without doing it.
 *
 * With no `target` this is the whole machine. SLOW, and it hits the network:
 * brew resolves every outdated bottle's manifest to learn its download size
 * (`upgrade.rb:139`, a `Downloading bottle manifests` fetch). Never run the
 * untargeted form on view load — only from an explicit user action, with a
 * toast up before it starts.
 *
 * With a `target` it is the single-package form, built the way
 * `brewInstallDryRun` builds its command so a cask gets `--cask` and a tapped
 * formula keeps its qualified name (`steipete/tap/birdclaw`, which brew then
 * echoes verbatim in the row).
 *
 * Runs under `DRY_RUN_ENV` (in `dry-run.ts`), for the reasons documented there.
 *
 * Both streams are worth keeping: the table is stdout, while the manifest
 * region and the `Warning: …` blocks are stderr (`download_queue.rb:120,458`).
 * `parseUpgradeDryRun` accepts either, or the two concatenated.
 *
 * **Exit 1 is not always a failure here** — but it is narrow. See
 * `isBenignDryRunFailure`. A lock error still throws, converted upstream in
 * `execBrew` before it reaches here.
 */
/**
 * `ofail "<name> not installed"` (`cmd/upgrade.rb:419`), the one exit-1 outcome
 * a preview may present as an empty plan. `full_specified_name` may be
 * tap-qualified (`steipete/tap/birdclaw`), hence `\S+`.
 */
const NOT_INSTALLED_LINE = /^Error: \S+ not installed$/;

/**
 * Whether an exit-1 preview is one of the benign outcomes, or a refusal.
 *
 * Exit 1 comes from `Homebrew.failed` (`brew.rb:243`), which only `ofail` sets
 * (`utils/output.rb:117-121`), so every tolerated exit 1 has to be an `Error:`
 * line we recognize — and exactly one is:
 *
 * - **Not installed** — `ofail "<name> not installed"` (`cmd/upgrade.rb:419`).
 *   There is nothing to upgrade, and an empty plan says so honestly. Reachable
 *   by opening a preview, uninstalling elsewhere, then refreshing.
 * - **Pinned** — `ofail "Not upgrading <n> pinned package(s):"`
 *   (`cmd/upgrade.rb:471-476`, taken whenever the pinned formula was NAMED).
 *   That is brew refusing, not brew finding nothing, and swallowing it renders
 *   the green "Nothing to upgrade" state over a refusal. It rethrows, along
 *   with every other unrecognized exit 1, so the preview shows its failure page
 *   with brew's own message.
 *
 * The already-up-to-date case is `opoo` (`cmd/upgrade.rb:421`) — a `Warning:`
 * and exit 0 — so it never reaches here on its own; when it rides along with a
 * not-installed target in the same run, the warning is simply not an `Error:`
 * line and does not affect the verdict.
 */
function isBenignDryRunFailure(stderr: string): boolean {
  const errors = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("Error: "));
  return errors.length > 0 && errors.every((line) => NOT_INSTALLED_LINE.test(line));
}

export async function brewUpgradeDryRun(target?: Cask | Nameable, cancel?: AbortSignal): Promise<ExecResult> {
  const suffix = target ? ` ${brewCaskOption(target)} ${brewIdentifier(target)}` : "";
  actionsLogger.log(target ? "Previewing upgrade" : "Previewing upgrade of all outdated packages", {
    identifier: target ? brewIdentifier(target) : undefined,
  });
  try {
    return await execBrew(`upgrade --dry-run --no-ask${suffix}`, {
      signal: cancel,
      env: DRY_RUN_ENV,
    });
  } catch (err) {
    const execErr = err as ExecError;
    if (execErr?.code === 1 && isBenignDryRunFailure(execErr.stderr ?? "")) {
      return { stdout: execErr.stdout ?? "", stderr: execErr.stderr ?? "" };
    }
    throw err;
  }
}

/**
 * Uninstall a package.
 */
export async function brewUninstall(installable: Cask | Nameable, cancel?: AbortSignal, force = false): Promise<void> {
  const identifier = brewIdentifier(installable);
  actionsLogger.log("Uninstalling package", {
    identifier,
    type: isCask(installable) ? "cask" : "formula",
    zap: preferences.zapCask,
    force,
  });
  // `--force` is what lets a pinned package be removed; it also drops the pin
  // (cask/uninstall.rb unpins first, uninstall.rb rm_pins after). Only ever set
  // from an explicit user confirmation.
  const forceOption = force ? " --force" : "";
  await changingHomebrew(() =>
    execBrew(`rm ${brewCaskOption(installable, true)}${forceOption} ${identifier}`, { signal: cancel }),
  );
  actionsLogger.log("Package uninstalled successfully", { identifier });
}

/**
 * Upgrade a package.
 */
export async function brewUpgrade(upgradable: Cask | Nameable, cancel?: AbortSignal): Promise<void> {
  const identifier = brewIdentifier(upgradable);
  actionsLogger.log("Upgrading package", {
    identifier,
    type: isCask(upgradable) ? "cask" : "formula",
  });
  await changingHomebrew(() => execBrew(`upgrade ${brewCaskOption(upgradable)} ${identifier}`, { signal: cancel }));
  actionsLogger.log("Package upgraded successfully", { identifier });
}

/**
 * Upgrade a package with real-time progress updates.
 */
export async function brewUpgradeSingleWithProgress(
  upgradable: Cask | Nameable,
  onProgress?: ProgressCallback,
  cancel?: AbortSignal,
): Promise<ExecResult> {
  const identifier = brewIdentifier(upgradable);
  actionsLogger.log("Upgrading package with progress", {
    identifier,
    type: isCask(upgradable) ? "cask" : "formula",
  });
  // Returned, not discarded: brew exits 0 after declining to upgrade, and only
  // its warning says so. See upgradeSkipReason.
  const result = await changingHomebrew(() =>
    execBrewWithProgress(`upgrade ${brewCaskOption(upgradable)} ${identifier}`, onProgress, cancel),
  );
  actionsLogger.log("Package upgrade finished", { identifier });
  return result;
}

/**
 * Upgrade all packages.
 */
export async function brewUpgradeAll(greedy: boolean, cancel?: AbortSignal): Promise<void> {
  actionsLogger.log("Upgrading all packages", { greedy });
  let cmd = `upgrade`;
  if (greedy) {
    cmd += " --greedy";
  }
  await changingHomebrew(() => execBrew(cmd, { signal: cancel }));
  actionsLogger.log("All packages upgraded successfully");
}

/** What Clean Up shows before anything is deleted. */
export interface CleanupScan {
  items: CleanupItem[];
  skipped: CleanupSkip[];
  blocked: BlockedKeg[];
  /** Held back only because another version of the same formula is blocked. */
  waiting: CleanupItem[];
}

const cleanupRoots = () => ({
  cellar: brewPath("Cellar"),
  repository: existsSync(brewPath("Homebrew/Library/Homebrew")) ? brewPath("Homebrew") : brewPath(""),
});
const pruneArgs = (pruneAll: boolean) => (pruneAll ? ["--prune=all"] : []);

/** What a cleanup of everything, or of `only`, would remove, in the environment the run gets. */
async function cleanupDryRun(pruneAll: boolean, exempt: string[], cancel?: AbortSignal, only?: string) {
  const args = ["cleanup", "--dry-run", ...pruneArgs(pruneAll), ...(only ? [shellQuote(only)] : [])];
  const { stdout, stderr } = await execBrew(args.join(" "), { signal: cancel, env: cleanupEnv(exempt) });
  return parseCleanup(stdout, stderr, cleanupRoots());
}

/**
 * Ask Homebrew what a cleanup would remove, and check each old version for
 * folders the user can't delete, which brew only discovers halfway through.
 */
export async function brewCleanupScan(pruneAll: boolean, exempt: string[], cancel?: AbortSignal): Promise<CleanupScan> {
  const { items: listed, skipped } = await cleanupDryRun(pruneAll, exempt, cancel);
  const blocked = await findBlocked(listed, cleanupRoots());
  // A blocked formula sits the run out, and brew then keeps what it depends on
  // too. Only brew knows what that is, so ask again the way the run will. Take
  // nothing else from that answer: it says nothing at all about a blocked formula.
  let items = listed;
  if (blocked.length > 0 && listed.some((item) => item.kind === "dependency")) {
    const names = new Set(blocked.map((keg) => keg.name));
    const again = await cleanupDryRun(pruneAll, [...exempt, ...names], cancel);
    const going = new Set(again.items.map((item) => item.id));
    items = listed.filter((item) => item.kind !== "dependency" || names.has(item.name) || going.has(item.id));
  }
  actionsLogger.log("Cleanup scan finished", { pruneAll, exempt, items: items.length, blocked: blocked.length });
  return { items, skipped, blocked, waiting: heldBack(items, blocked) };
}

/**
 * What `brew cleanup <name>` would remove, asked of brew itself: the name can
 * resolve to another formula after a rename, or to nothing at all.
 */
export async function brewCleanupPreview(
  pruneAll: boolean,
  name: string,
  exempt: string[],
  cancel?: AbortSignal,
): Promise<CleanupItem[]> {
  return (await cleanupDryRun(pruneAll, exempt, cancel, name)).items;
}

export interface CleanupResult {
  removed: CleanupItem[];
  skipped: CleanupSkip[];
  /** Old versions brew could not delete, though the scan thought it could. */
  denied: BlockedKeg[];
  /** Anything else it could not delete. */
  failed: CleanupItem[];
  freed?: string;
  log: string;
}

/** Refuse to start unless Homebrew confirms it will leave every `exempt` formula alone. */
async function ensureExempt(exempt: string[], cancel?: AbortSignal): Promise<void> {
  // One uninstalled since it was skipped has nothing left to protect.
  const installed = [...new Set(exempt)].filter((name) => existsSync(brewPath(`Cellar/${name}`)));
  if (installed.length === 0) return;
  const { stderr } = await execBrew(`cleanup --dry-run ${installed.map(shellQuote).join(" ")}`, {
    signal: cancel,
    env: cleanupEnv(installed),
  });
  const exposed = unprotected(installed, stderr);
  if (exposed.length > 0) {
    throw new BrewError(
      `Nothing was cleaned up. Homebrew would still clean up ${exposed.join(", ")}, which should be skipped. If a brew.env file sets HOMEBREW_NO_CLEANUP_FORMULAE, add it there`,
    );
  }
}

/**
 * Run a cleanup, reporting each removal as brew starts it.
 *
 * brew exits 1 when any old version could not be deleted, whatever else it
 * removed. That is a result here, not an error; every other failure rejects.
 */
export async function brewCleanup(options: {
  pruneAll: boolean;
  exempt: string[];
  /** What the user reviewed, to account for removals brew does not name. */
  expected?: CleanupItem[];
  /** Clean up this one formula instead of everything. */
  only?: string;
  onRemoving?: (item: CleanupItem) => void;
  cancel?: AbortSignal;
}): Promise<CleanupResult> {
  const args = ["cleanup", ...pruneArgs(options.pruneAll), ...(options.only ? [options.only] : [])];
  actionsLogger.log("Running cleanup", { args, exempt: options.exempt });

  if (options.only && options.exempt.includes(options.only)) {
    throw new BrewError(`Nothing was cleaned up. ${options.only} is being skipped`);
  }
  // Naming one formula cleans up only that one, so nothing else needs protecting.
  if (!options.only) await ensureExempt(options.exempt, options.cancel);

  const roots = cleanupRoots();
  const output = { stdout: "", stderr: "" };
  const lines = new LineSplitter((line) => {
    const item = parseCleanupLine(line, roots);
    if (item) options.onRemoving?.(item);
  });

  const expected = options.expected ?? [];
  const before = snapshotCleanup(expected, roots);
  let failure: unknown;
  try {
    await changingHomebrew(() =>
      execBrewWithProgress(args, undefined, options.cancel, {
        env: cleanupEnv(options.exempt),
        onOutput: (text, source) => {
          output[source] += text;
          if (source === "stdout") lines.push(text);
        },
      }),
    );
  } catch (err) {
    failure = err;
  }

  const parsed = parseCleanup(output.stdout, output.stderr, roots);
  if (failure && parsed.denied.length === 0) {
    // Copy Logs reads stdout off the error, which the streaming runner leaves out.
    throw Object.assign(ensureError(failure), { stdout: output.stdout });
  }

  const denied = await Promise.all(
    parsed.denied.map(
      async (path) =>
        (await inspectKeg(path)) ?? {
          path,
          name: basename(dirname(path)),
          version: basename(path),
          folder: path,
          ownedByRoot: false,
          fromRootService: false,
        },
    ),
  );
  const { removed, failed } = settleCleanup(expected, before, parsed);
  // brew's total counts what it tried to remove, so it is only right when nothing survived.
  const bytes = removed.reduce((sum, item) => sum + item.bytes, 0);
  const freed = failed.length === 0 ? parsed.freed : bytes > 0 ? formatBrewSize(bytes) : undefined;
  actionsLogger.log("Cleanup finished", {
    removed: removed.length,
    failed: failed.length,
    denied: parsed.denied,
    freed,
  });
  return {
    removed,
    skipped: parsed.skipped,
    denied,
    failed,
    freed,
    log: [output.stderr, output.stdout].filter(Boolean).join("\n"),
  };
}

/** The commands that fix a blocked old version, as shown to the user. None when they are all gone. */
export function brewKegFixCommands(kegs: BlockedKeg[], sudo?: string): string[] {
  const left = stillInstalled(kegs);
  return left.length > 0 ? fixCommands(left, userInfo().username, cleanupRoots().cellar, brewExecutable(), sudo) : [];
}

/** The whole cleanup as a terminal command, for the same Homebrew that was scanned. */
export const brewCleanupCommand = (pruneAll: boolean) =>
  [shellQuote(brewExecutable()), "cleanup", ...pruneArgs(pruneAll)].join(" ");

/**
 * Take ownership of a `fixGroup`, then let brew remove it if these are old
 * versions. `-A` because there is no terminal: sudo has to ask through the
 * extension's own dialog. Success is read off the disk, not an exit code.
 */
export async function brewFixKegs(kegs: BlockedKeg[], cancel?: AbortSignal): Promise<void> {
  const [fix] = brewKegFixCommands(kegs, "sudo -A");
  const [{ name, dependency }] = kegs;
  actionsLogger.log("Taking ownership of blocked versions", { paths: kegs.map((keg) => keg.path) });
  await changingHomebrew(async () => {
    if (fix) await execBrew(fix, { signal: cancel, raw: true });
    if (!dependency) await brewCleanup({ pruneAll: false, exempt: [], only: name, cancel });
    for (const keg of kegs) {
      if (dependency ? await inspectKeg(keg.path) : stillInstalled([keg]).length > 0) {
        throw new Error(`${name} ${keg.version} still can't be deleted`);
      }
    }
  });
}

/**
 * `brew pin`/`unpin` resolve a bare name against both formulae and casks
 * (`cmd/pin.rb`: `named_args [:installed_formula, :installed_cask]`), so a token
 * installed as both is ambiguous. Always state which one we mean.
 *
 * The kind is passed in rather than sniffed. `isCask()` keys off `token`, which
 * brew omits from outdated casks; `normalizeOutdatedResults` synthesises one,
 * but an explicit kind does not depend on that having happened.
 */
export async function brewPin(item: Pinnable, kind: PinKind): Promise<boolean> {
  const identifier = brewIdentifier(item);
  actionsLogger.log("Pinning package", { identifier, type: kind });
  const output = await changingHomebrew(() => execBrew(`pin --${kind} ${identifier}`));
  item.pinned = true;
  actionsLogger.log("Package pinned successfully", { identifier });
  // A cask with `auto_updates true` is pinned, but Homebrew warns that the app
  // may still update itself (cmd/pin.rb). Read brew's own warning rather than
  // the payload's `auto_updates`: the outdated shapes do not carry that field,
  // so checking it would silently drop the warning in Show Upgrades.
  return /may update itself outside Homebrew/i.test(output.stderr ?? "");
}

/**
 * Unpin a package to allow upgrades.
 */
export async function brewUnpin(item: Pinnable, kind: PinKind): Promise<void> {
  const identifier = brewIdentifier(item);
  actionsLogger.log("Unpinning package", { identifier, type: kind });
  await changingHomebrew(() => execBrew(`unpin --${kind} ${identifier}`));
  item.pinned = false;
  actionsLogger.log("Package unpinned successfully", { identifier });
}

/**
 * Run `brew doctor --json` and parse the report.
 *
 * Any finding sets `Homebrew.failed` (cmd/doctor.rb:72-73) BEFORE the JSON is
 * printed (:90-91), so the normal "there are problems" case is exit 1 with the
 * whole report on stdout — a catch, not a success. Exit 1 with nothing on
 * stdout (a lock error, a missing brew) is a real failure and rethrows.
 */
export async function brewDoctor(cancel?: AbortSignal): Promise<DoctorReport> {
  actionsLogger.log("Running brew doctor");
  const output = await execBrewJson("doctor --json", { signal: cancel });
  const report = parseBrewDoctor(output.stdout);
  actionsLogger.log("brew doctor finished", {
    tier: report.tier,
    findings: report.findings.length,
    // What Fix All would run — so a later "Running confirmed commands" line
    // can be matched to the report that recommended it.
    remediations: report.findings.reduce((n, f) => n + (f.remediation?.commands.length ?? 0), 0),
  });
  return report;
}
