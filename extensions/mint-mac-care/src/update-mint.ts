import { execFile } from "node:child_process";
import { rmSync } from "node:fs";
import { MINIMUM_APP_VERSION, MINT_BUNDLE_ID, isAtLeastVersion, openMint } from "./mint-cli";
import type { BrewInstallResult, DMGProgress, HeldReason } from "./install-mint";
import {
  INSTALL_DMG_IN_RAYCAST,
  INSTALL_WORDS,
  MINT_APP_PATH,
  brewInstalledMint,
  bundleVersion,
  fetchRetrying,
  findBrew,
  installFromDMG,
  upgradeWithBrew,
} from "./install-mint";

/**
 * Updating Mint from Raycast (Yukun, 2026-11-14: "版本太旧，你就直接 propose 用户就是要不要升级。然后用户确认 OK，然后
 * 你就升级就行了"): one row naming the version that is ready, ↵ Update Mint, and Raycast does the rest
 * (`runUpdate`, drawn by `update-view.tsx`): Homebrew's cask when Homebrew installed Mint (Mint quit first, as
 * Homebrew downloads and replaces in one step), else the install's verified DMG (`installFromDMG` with
 * `replace: "mint-direct"`), downloaded, checked, never older and staged before Mint is quit by its bundle id; Mint
 * reopens when it was open, whether the update worked or stopped; the command carries on (review 12-03 C-F5).
 */

/** The feed Mint's own updater and Homebrew's cask read (`livecheck`); newest first, every Mint since 1.0. */
export const APPCAST_URL = "https://mintstorage.app/appcast-paid.xml";

/** The newest `sparkle:shortVersionString` in an appcast; undefined when it names none. */
export function latestFromAppcast(xml: string): string | undefined {
  const versions = [...xml.matchAll(/<sparkle:shortVersionString>\s*([\d.]+)\s*<\/sparkle:shortVersionString>/g)].map(
    (match) => match[1],
  );
  return versions.reduce<string | undefined>(
    (newest, version) => (newest === undefined || !isAtLeastVersion(newest, version) ? version : newest),
    undefined,
  );
}

/** The version the update would bring, from the public feed (tried again quietly twice); undefined when unreadable. */
export async function latestMintVersion(get: typeof fetch = fetch): Promise<string | undefined> {
  try {
    const response = await fetchRetrying(APPCAST_URL, { signal: AbortSignal.timeout(15_000) }, undefined, get);
    return response.ok ? latestFromAppcast(await response.text()) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Mint's running app windows by its bundle id, and optionally asks each to quit (`NSRunningApplication.terminate`,
 * Mint's own normal quit, as the Dock's Quit does): the count still running. By bundle id, never by path, so the copy
 * in Applications is the one asked, and the headless `--raycast-surface` helpers (not apps) are never touched.
 */
/** `execFile`'s shape, as `runningMint` uses it; the tests give their own. */
export type ExecTool = (
  file: string,
  args: string[],
  options: { timeout: number },
  callback: (error: Error | null, stdout: string | Buffer) => void,
) => unknown;

export function runningMint(
  quit: boolean,
  exec: ExecTool = execFile as unknown as ExecTool,
): Promise<number | undefined> {
  const script = `ObjC.import("AppKit");
const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("${MINT_BUNDLE_ID}");
const n = apps.count;
if (${quit}) for (let i = 0; i < n; i++) apps.objectAtIndex(i).terminate;
n;`;
  return new Promise((resolve) => {
    exec("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], { timeout: 15_000 }, (error, stdout) => {
      // An osascript that failed or said nothing tells nothing: undefined, never "not running" (review 12-03 C-F5).
      const said = String(stdout ?? "").trim();
      const count = said === "" ? Number.NaN : Number(said);
      resolve(error || !Number.isInteger(count) || count < 0 ? undefined : count);
    });
  });
}

/** Whether Mint's app runs; undefined when that could not be told. */
export async function mintAppRunning(exec?: ExecTool): Promise<boolean | undefined> {
  const count = await runningMint(false, exec);
  return count === undefined ? undefined : count > 0;
}

/**
 * Asks Mint to quit and waits up to `waitMs` for it: true once no Mint window app runs, false while one still does,
 * undefined when osascript could not tell (the last look failed). Never forced.
 */
export async function quitMint(waitMs = 20_000, exec?: ExecTool): Promise<boolean | undefined> {
  let left = await runningMint(true, exec);
  if (left === 0) return true;
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    left = await runningMint(false, exec);
    if (left === 0) return true;
  }
  return left === undefined ? undefined : false;
}

/** What the update asks of this Mac; the tests give their own, Raycast the real ones. */
export type UpdateSystem = {
  appPath: string;
  running: () => Promise<boolean | undefined>;
  quit: () => Promise<boolean | undefined>;
  findBrew: () => string | undefined;
  brewInstalledMint: (brew: string) => boolean;
  upgradeWithBrew: (brew: string) => Promise<BrewInstallResult>;
  installFromDMG: typeof installFromDMG;
  bundleVersion: (app: string) => Promise<string | undefined>;
  openMint: (app: string) => void;
  remove: (path: string) => void;
  /** Whether Raycast may download and copy Mint itself (`INSTALL_DMG_IN_RAYCAST`); off, only Homebrew updates here. */
  dmgInRaycast: boolean;
};

const SYSTEM: UpdateSystem = {
  appPath: MINT_APP_PATH,
  running: () => mintAppRunning(),
  quit: () => quitMint(),
  findBrew: () => findBrew(),
  brewInstalledMint,
  upgradeWithBrew: (brew) => upgradeWithBrew(brew, () => undefined),
  installFromDMG,
  bundleVersion: (app) => bundleVersion(app),
  openMint: (app) => openMint(app),
  remove: (path) => rmSync(path, { force: true }),
  dmgInRaycast: INSTALL_DMG_IN_RAYCAST,
};

/** Where an update ended: the person said no, it stopped with one line (and the next step), or Mint is updated. */
export type UpdateOutcome =
  | { outcome: "cancelled" }
  | { outcome: "stopped"; line: string; next?: "open-mint" | "open-dmg"; dmg?: string }
  | { outcome: "updated"; version: string };

/**
 * The update, from ↵ to its end (`update-view.tsx` draws it). `wanted`: the version the public feed has ready (the
 * minimum when it could not be read). `folder`: the extension's support folder. `confirm`: the question, asked only
 * when Mint is open. `started`: the run has begun (the view shows its progress row).
 */
export async function runUpdate(
  options: {
    wanted?: string;
    folder: string;
    internal?: boolean;
    confirm: () => Promise<boolean>;
    started: () => void | Promise<void>;
    onProgress: (progress: DMGProgress) => void;
  },
  system: Partial<UpdateSystem> = {},
): Promise<UpdateOutcome> {
  const mac: UpdateSystem = { ...SYSTEM, ...system };
  // With the Store's switch off, Raycast downloads no Mint itself: a Mint Homebrew did not install updates in its own
  // window (Check for Updates), and nothing is quit or asked first.
  const brewFirst = mac.findBrew();
  const viaBrew = Boolean(brewFirst && mac.brewInstalledMint(brewFirst));
  if (!viaBrew && !mac.dmgInRaycast) return { outcome: "stopped", line: UPDATE_WORDS.inMint, next: "open-mint" };
  const running = await mac.running();
  if (running === undefined) return { outcome: "stopped", line: UPDATE_WORDS.unknown };
  if (running && !(await options.confirm())) return { outcome: "cancelled" };
  await options.started();

  // Mint is quit only right before its copy is replaced (review 12-03 C-F5), and reopened when the update stops
  // after that: a failed download, check or copy never leaves it closed.
  let quit = false;
  const quitNow = async (): Promise<HeldReason | undefined> => {
    if (!running || quit) return undefined;
    const answer = await mac.quit();
    if (answer === true) quit = true;
    return answer === true ? undefined : answer === undefined ? "unknown" : "busy";
  };
  const stop = (line: string, next?: "open-mint" | "open-dmg", dmg?: string): UpdateOutcome => {
    if (quit) mac.openMint(mac.appPath);
    return { outcome: "stopped", line, next, dmg };
  };
  const heldLine = (why: HeldReason) => (why === "unknown" ? UPDATE_WORDS.unknown : UPDATE_WORDS.busy);

  const wanted = options.wanted ?? MINIMUM_APP_VERSION;
  const current = async () => {
    const version = await mac.bundleVersion(mac.appPath);
    return version !== undefined && isAtLeastVersion(version, wanted) ? version : undefined;
  };
  try {
    let updated: string | undefined;
    const brew = brewFirst;
    if (brew && viaBrew) {
      // Homebrew downloads and replaces in one step, so Mint is quit before it starts.
      const held = await quitNow();
      if (held) return stop(heldLine(held));
      const result = await mac.upgradeWithBrew(brew);
      if (result.ok) updated = await current();
    }
    if (!updated && !mac.dmgInRaycast) return stop(UPDATE_WORDS.inMint, "open-mint");
    if (!updated) {
      const result = await mac.installFromDMG(options.folder, options.onProgress, {
        internal: options.internal,
        appPath: mac.appPath,
        replace: "mint-direct",
        wanted,
        beforeReplace: quitNow,
      });
      if (result.outcome === "held") return stop(heldLine(result.why));
      if (result.outcome === "failed") return stop(INSTALL_WORDS.failed[result.why]);
      if (result.outcome === "open-dmg") {
        if (result.why === "permission") {
          // Mint's own updater can ask for an administrator's password; Raycast never does.
          mac.remove(result.dmg);
          return stop(UPDATE_WORDS.permission, "open-mint");
        }
        if (result.why === "trash-elsewhere") {
          // The old copy cannot go to a Trash on another disk; Mint's own updater replaces it in place.
          mac.remove(result.dmg);
          return stop(UPDATE_WORDS.trashElsewhere, "open-mint");
        }
        return stop(INSTALL_WORDS.finish, "open-dmg", result.dmg);
      }
      // What counts is the version now in Applications, not what the install said (review 12-03 X-F2).
      updated = await current();
      if (!updated) return stop(INSTALL_WORDS.failed.older);
    }
    if (running) mac.openMint(mac.appPath);
    return { outcome: "updated", version: updated };
  } catch {
    // Whatever threw, the run ends with a line, and a Mint it quit opens again.
    return stop(UPDATE_WORDS.failed);
  }
}

/** The update's words (drafts for Yukun, to her two rules: value, not process; one proposal, one verb). */
export const UPDATE_WORDS = {
  title: (latest?: string) => (latest ? `Mint ${latest} is ready` : "A new Mint is ready"),
  line: (command?: string) =>
    command ? `Update once and ${command} works. Press ↵.` : "Update once and every command works. Press ↵.",
  action: "Update Mint",
  confirmTitle: "Update Mint now?",
  confirmMessage: "Mint restarts on the new version.",
  updating: "Updating Mint…",
  ready: (version: string) => `Mint ${version} is ready`,
  busy: "Mint is still finishing something. Press ↵ to try again.",
  permission: "Mint's own updater can finish this with an administrator's password. Press ↵ to open Mint.",
  unknown: "Quit Mint first, then press ↵ to update.",
  trashElsewhere: "Mint's own updater can finish this. Press ↵ to open Mint.",
  failed: "Your Mint stays as it is for now. Press ↵ to try again.",
  inMint: "Mint updates itself: in Mint, choose Check for Updates. Press ↵ to open Mint.",
} as const;
