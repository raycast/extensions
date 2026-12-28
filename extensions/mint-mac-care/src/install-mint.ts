import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  accessSync,
  constants,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { formatCompact, isAtLeastVersion, MINT_TEAM_ID, mintCLIPresent } from "./mint-cli";

/**
 * Installing Mint from Raycast, end to end (Yukun, 2026-11-13: "用户直接有了这个 raycast 插件就不用去其他页面我们
 * 直接做好所有的辅助工作 … 该下载的就下载, 该开启就开启"). One ↵ and one progress row:
 *
 * 1. Homebrew, when it is here: `brew install --cask dzg-studio/mint/mint`, as approved Store extensions do
 *    (Brave's and Zen Browser's "Install with Homebrew", Brightness Control's install of the Lunar cask). The cask
 *    pins the DMG's sha256.
 * 2. Otherwise, or when Homebrew fails: the DMG through the Raycast download link (the website counts it as
 *    Raycast's), checked against the release's sha256 (its ETag), attached with no Finder window, Mint.app checked
 *    as signed by DZG Studio and notarized by Apple, copied into Applications with `ditto` (an administrator can
 *    write there without a password), detached.
 * 3. When the copy cannot happen (no write access, another edition of Mint there, macOS stopped it), the DMG is
 *    opened for the person, with one line saying why.
 * Then the command the person opened comes back with Mint (`runInstall`); Mint's window opens when they ask for it
 * (VM walk 3 12-03 W3-O2).
 *
 * Never sudo, never a password: Homebrew runs with no terminal and no stdin, and with SUDO_ASKPASS set to
 * /usr/bin/false, so a step that would ask for one fails instead of asking; the copy is plain `ditto`.
 *
 * Store rule (Raycast's "Binary Dependencies": downloads only "from a server that you don't have access to"): steps 2
 * and 3 download from our own server, so they run only with `INSTALL_DMG_IN_RAYCAST` on. It is off (Yukun,
 * 2026-12-19, "Switch to Homebrew"): without Homebrew the browser downloads Mint through the Raycast link and the
 * person drags it into Applications; the page opens the installer once it is in Downloads.
 */

export const MINT_CASK = "dzg-studio/mint/mint";
export const MINT_BREW_INSTALL = `brew install --cask ${MINT_CASK}`;
const BREW_PATHS = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"];
/** Where Mint Direct lives once installed; another edition there has no mint-cli and is never replaced. */
export const MINT_APP_PATH = "/Applications/Mint.app";
/** The Raycast download: the website's own DMG route, labelled with the Raycast channel (`/r/raycast-download`). */
export const MINT_DMG_URL = "https://mintstorage.app/Mint.dmg?src=raycast-download";
/** No bot word in it (the website's download count leaves bots out); nothing about the person. */
const USER_AGENT = "Mint-Raycast-Extension";
/** Homebrew not finished in this long is ended and said. The DMG download has no total cap, only STALL_MS. */
const INSTALL_TIMEOUT_MS = 10 * 60_000;
/**
 * Whether Raycast downloads and copies the DMG itself (step 2). Off since Yukun's word on 2026-12-19, "Switch to
 * Homebrew" (the Store's rule against downloading executables from our own server; 11-14 had chosen "Submit, explain
 * checks"): Homebrew's cask when Homebrew is here, else the browser download and the person's drag (the page opens the
 * DMG once it is in Downloads); Update Mint uses the cask or Mint's own updater. True brings step 2 back unchanged.
 */
export const INSTALL_DMG_IN_RAYCAST: boolean = false;

/** Mint Direct's own designated requirement: Apple's chain, Mint's identifier, DZG Studio's team. */
const SIGNED_BY_DZG = `=anchor apple generic and identifier "com.mint.app" and certificate leaf[subject.OU] = "${MINT_TEAM_ID}"`;

export function findBrew(paths: string[] = BREW_PATHS): string | undefined {
  return paths.find((path) => existsSync(path));
}

/** Where Homebrew is, read from its own lines (English in every locale); only "downloading" changes the row. */
export type InstallStage = "starting" | "updating" | "tapping" | "downloading" | "installing" | "done";

const STAGES: Array<[RegExp, InstallStage]> = [
  // Before "fetching": "Fetching newest version of Homebrew" is the update, not Mint's download.
  [/^(auto-updat|updating homebrew|fetching newest version of homebrew|updated \d+ taps?)/i, "updating"],
  [/^tapping /i, "tapping"],
  [/^(downloading|downloaded|fetching)/i, "downloading"],
  [/^(installing cask|moving app|linking binary|purging files)/i, "installing"],
];

export function stageOf(line: string): InstallStage | undefined {
  if (/successfully installed!?\s*$/i.test(line)) return "done";
  const step = /^\s*==>\s*(.+)$/.exec(line);
  if (!step) return undefined;
  return STAGES.find(([pattern]) => pattern.test(step[1].trim()))?.[1];
}

/** Homebrew's last "Error: …" line, without the prefix. */
export function lastBrewError(lines: string[]): string | undefined {
  for (let index = lines.length - 1; index >= 0; index--) {
    const error = /^\s*Error:\s*(.+)$/.exec(lines[index]);
    if (error) return error[1].trim();
  }
  return undefined;
}

/**
 * How much of Mint's DMG Homebrew has written so far: the newest Mint DMG (or its `.incomplete`) in Homebrew's
 * downloads changed since `since`. Undefined when there is none or the folder cannot be read.
 */
export function downloadedBytes(
  since: number,
  folder = join(process.env.HOMEBREW_CACHE ?? join(homedir(), "Library", "Caches", "Homebrew"), "downloads"),
): number | undefined {
  try {
    let newest: { bytes: number; at: number } | undefined;
    for (const name of readdirSync(folder)) {
      if (!/mint[^/]*\.dmg(\.incomplete)?$/i.test(name)) continue;
      const stats = statSync(join(folder, name));
      if (stats.mtimeMs < since) continue;
      if (!newest || stats.mtimeMs > newest.at) newest = { bytes: stats.size, at: stats.mtimeMs };
    }
    return newest?.bytes;
  } catch {
    return undefined;
  }
}

/** A day: a Mint DMG older than that in Downloads is not one the person just fetched. */
const RECENT_DOWNLOAD_MS = 24 * 60 * 60_000;

/** A Mint DMG the browser saved in Downloads in the last day ("Mint.dmg", "Mint (1).dmg"), newest; else undefined. */
export function downloadedMintDMG(now = Date.now(), folder = join(homedir(), "Downloads")): string | undefined {
  try {
    let newest: { path: string; at: number } | undefined;
    for (const name of readdirSync(folder)) {
      if (!/^mint\b[^/]*\.dmg$/i.test(name)) continue;
      const path = join(folder, name);
      const stats = statSync(path);
      if (!stats.isFile() || now - stats.mtimeMs > RECENT_DOWNLOAD_MS) continue;
      if (!newest || stats.mtimeMs > newest.at) newest = { path, at: stats.mtimeMs };
    }
    return newest?.path;
  } catch {
    return undefined;
  }
}

export type BrewInstallResult = {
  ok: boolean;
  error?: string;
  /** How Homebrew ended: "exit 1", "signal SIGTERM", or "did not start". */
  ended?: string;
  /** Homebrew's last lines, stdout and stderr together, at most `BREW_LOG_LINES`. */
  output?: string[];
  /** Ended by the ten-minute cap. */
  timedOut?: boolean;
};

/**
 * Runs `brew install --cask dzg-studio/mint/mint` and reports each stage as Homebrew prints it. Resolves when
 * Homebrew exits (or after ten minutes, ended); never rejects. Whether mint-cli resolves is the caller's check.
 */
export function installWithBrew(brew: string, onStage: (stage: InstallStage) => void): Promise<BrewInstallResult> {
  return runBrew(brew, ["install", "--cask", MINT_CASK], onStage);
}

/**
 * `brew upgrade --cask --greedy dzg-studio/mint/mint`: the cask says `auto_updates true` (Mint updates itself), so
 * Homebrew leaves it out of a plain upgrade; `--greedy` takes it anyway.
 */
export function upgradeWithBrew(brew: string, onStage: (stage: InstallStage) => void): Promise<BrewInstallResult> {
  return runBrew(brew, ["upgrade", "--cask", "--greedy", MINT_CASK], onStage);
}

/** Whether Homebrew installed Mint here (its Caskroom has `mint`). */
export function brewInstalledMint(brew: string): boolean {
  return existsSync(join(dirname(dirname(brew)), "Caskroom", "mint"));
}

/** Homebrew's last run from Install Mint, in the extension's support folder; replaced on every run. */
export const BREW_LOG = "homebrew-install.log";
/** At most this many of Homebrew's last lines in the log, each cut to `BREW_LOG_LINE_CHARS`. */
const BREW_LOG_LINES = 60;
const BREW_LOG_LINE_CHARS = 400;
/** The variables Homebrew reads from the caller (`bin/brew`): whether Raycast passed each, never its value. */
const BREW_ENV_NAMES = ["HOME", "USER", "LANG", "TMPDIR", "SHELL"];

/**
 * `again`: Homebrew stopped part-way on its own (not the ten-minute cap, not a run that could not start, not one that
 * finished without Mint), so a second run may finish it: Homebrew resumes its partial download (VM walk 8 12-19 I1: the
 * first run stopped 15 s in, at 93 of 118 MB; the second installed Mint in about 13 s).
 */
export type BrewStep = { installed: boolean; reason?: string; logged: boolean; again?: boolean };

/**
 * Step 1 of Install Mint: Homebrew, then whether Mint can be used (a mint-cli where the extension looks). When it did
 * not install, the caller goes on to the DMG with nothing shown (VM walk 12-03 V-I1: Homebrew stopped after seconds in
 * Raycast, the DMG installed Mint, and nothing kept why). Every run writes what Homebrew said to `BREW_LOG` in `folder`:
 * the outcome, how it ended and how long it took, the working folder and Homebrew's variables Raycast passed, and its
 * last lines. A log that cannot be written changes nothing (`logged: false`). Never rejects.
 */
export async function installMintWithBrew(
  brew: string,
  folder: string,
  onStage: (stage: InstallStage) => void,
  present: () => boolean = mintCLIPresent,
): Promise<BrewStep> {
  const started = Date.now();
  const result = await installWithBrew(brew, onStage);
  const installed = result.ok && present();
  const reason = installed
    ? undefined
    : result.ok
      ? "Homebrew finished, and no mint-cli is where the extension looks."
      : (result.error ?? "Homebrew stopped.");
  const log = [
    `${new Date(started).toISOString()} ${installed ? "Homebrew installed Mint" : "Homebrew did not install Mint"}` +
      ` (${result.ended ?? "ended"}, ${((Date.now() - started) / 1000).toFixed(1)} s)`,
    `command: ${brew} install --cask ${MINT_CASK}`,
    ...(reason ? [`reason: ${reason}`] : []),
    `working folder: ${workingFolder()}`,
    `variables: ${BREW_ENV_NAMES.map((name) => `${name} ${process.env[name] ? "set" : "unset"}`).join(", ")}`,
    `--- Homebrew's last ${BREW_LOG_LINES} lines ---`,
    ...(result.output ?? []).map((line) => line.slice(0, BREW_LOG_LINE_CHARS)),
    "",
  ].join("\n");
  let logged = true;
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, BREW_LOG), log);
  } catch {
    logged = false;
  }
  const again = !installed && !result.ok && !result.timedOut && result.ended !== "did not start";
  return reason ? { installed, reason, logged, ...(again ? { again } : {}) } : { installed, logged };
}

/** The folder Homebrew starts in, and whether it is still there (Homebrew refuses to run in one that is gone). */
function workingFolder(): string {
  try {
    const cwd = process.cwd();
    return existsSync(cwd) ? cwd : `${cwd} (gone)`;
  } catch {
    return "(gone)";
  }
}

/**
 * The variables every Homebrew run the extension starts gets: the caller's own, with Homebrew's bin first on PATH,
 * and these set. A run adds or updates Mint and changes nothing else Homebrew manages (VM walk 2 12-03 W2-Q1: an
 * install from Raycast went on to Homebrew's cleanup, removing other apps' cached installers and old formula versions,
 * and autoremoved `openssl@3` and `icu4c@78`). From `man brew`:
 * - `HOMEBREW_NO_INSTALL_CLEANUP`: no `brew cleanup` after the install or upgrade, of Mint or (every 30 days) of all
 *   packages.
 * - `HOMEBREW_NO_AUTOREMOVE`: no removal of formulae Homebrew judges unused.
 * Left on: `HOMEBREW_NO_INSTALL_UPGRADE` (it upgrades only the named cask, Mint), the installed-dependents check (it
 * runs only for installed formulae; Mint's cask depends on none) and the auto-update (it refreshes Homebrew and its
 * taps' definitions, so the cask is current).
 */
export function brewEnvironment(brew: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return {
    ...base,
    PATH: `${dirname(brew)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOMEBREW_NO_ENV_HINTS: "1",
    HOMEBREW_NO_INSTALL_CLEANUP: "1",
    HOMEBREW_NO_AUTOREMOVE: "1",
    SUDO_ASKPASS: "/usr/bin/false",
  };
}

function runBrew(brew: string, args: string[], onStage: (stage: InstallStage) => void): Promise<BrewInstallResult> {
  return new Promise((resolve) => {
    const lines: string[] = [];
    let pending = "";
    let settled = false;
    // Ten minutes, then SIGTERM; "close" then has no exit code. A timer of our own, cleared however the run ends:
    // spawn's `timeout` stays set when the spawn itself fails, and a brew that could not start held its process for
    // the full ten minutes (VM walk 12-03 V-I1 tests).
    let timedOut = false;
    const finish = (result: BrewInstallResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ...result, output: lines.slice(-BREW_LOG_LINES) });
    };
    const read = (chunk: Buffer) => {
      // A line with no end is kept to its last 64 KB.
      pending = (pending + chunk.toString("utf8")).slice(-65_536);
      const parts = pending.split(/\r?\n|\r/);
      pending = parts.pop() ?? "";
      for (const line of parts) {
        lines.push(line);
        if (lines.length > 200) lines.shift();
        const stage = stageOf(line);
        if (stage) onStage(stage);
      }
    };
    const child = spawn(brew, args, { stdio: ["ignore", "pipe", "pipe"], env: brewEnvironment(brew) });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, INSTALL_TIMEOUT_MS);
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    child.on("error", (error) => finish({ ok: false, error: error.message, ended: "did not start" }));
    child.on("close", (code, signal) => {
      if (pending) lines.push(pending);
      const ended = code === null ? `signal ${signal}` : `exit ${code}`;
      if (code === 0) return finish({ ok: true, ended });
      if (timedOut) {
        return finish({ ok: false, error: "Homebrew did not finish in 10 minutes.", ended, timedOut: true });
      }
      finish({ ok: false, error: lastBrewError(lines) ?? `Homebrew stopped (${code ?? signal}).`, ended });
    });
  });
}

/**
 * Where the DMG install ended. `open-dmg`: the person finishes with one drag; `failed`: nothing was installed
 * (`older`: the DMG's Mint is older than the one it would replace, or than the version wanted).
 */
export type DMGInstallResult =
  | { outcome: "installed"; app: string }
  /** `beforeReplace` said not now: nothing in Applications changed. */
  | { outcome: "held"; why: HeldReason }
  | { outcome: "open-dmg"; dmg: string; why: LeftWhy }
  | { outcome: "failed"; why: "download" | "signature" | "mount" | "older"; detail?: string };

export type DMGProgress = { bytes: number; total?: number };

/**
 * Why the last step is the person's: no write access, another edition there, a copy macOS stopped, or a Trash on
 * another disk than Applications (`trash-elsewhere`: the old copy cannot be moved there, so it stays).
 */
export type LeftWhy = "permission" | "other-edition" | "copy-failed" | "trash-elsewhere";

/** Why the caller held the replace back: Mint would not quit (`busy`), or whether it runs could not be told. */
export type HeldReason = "busy" | "unknown";

/** The release's sha256 when the website names it as the ETag (`"<64 hex>"`); else undefined. */
export function releaseHash(etag: string | null): string | undefined {
  const hash = /^"?([0-9a-f]{64})"?$/i.exec(etag?.trim() ?? "")?.[1];
  return hash?.toLowerCase();
}

/** The mount point `hdiutil attach -plist` names; undefined when it names none. */
export function mountPointOf(plist: string): string | undefined {
  return /<key>mount-point<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1];
}

/**
 * `spctl --assess -vv` said Apple notarized `app`: its first line is "<app>: accepted" and one line is exactly
 * "source=Notarized Developer ID" (review 12-03 C-F21: "accepted" anywhere, a folder name included, passed). The
 * caller also requires spctl to have exited 0.
 */
export function notarized(assessment: string, app: string): boolean {
  const lines = assessment.split(/\r?\n/).map((line) => line.trim());
  return lines[0] === `${app}: accepted` && lines.includes("source=Notarized Developer ID");
}

/** One system tool's run: whether it exited 0, and what it wrote (stdout, then stderr). */
export type RunTool = (file: string, args: string[], timeout: number) => Promise<{ ok: boolean; out: string }>;

const run: RunTool = (file, args, timeout) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) =>
      resolve({ ok: !error, out: `${stdout ?? ""}${stderr ?? ""}` }),
    );
  });

/**
 * What the DMG install asks of the system: the network, the tools it runs (hdiutil, codesign, spctl, ditto,
 * plutil) and the renames into Applications. The tests give their own; Raycast always runs the real ones.
 */
export type InstallTools = { fetch: typeof fetch; run: RunTool; rename: (from: string, to: string) => void };

const SYSTEM_TOOLS: InstallTools = { fetch: (input, init) => fetch(input, init), run, rename: renameSync };

/** Network failures are retried quietly twice, after these waits, before the person hears of them (Yukun, 11-14). */
export const RETRY_DELAYS_MS = [2_000, 5_000];

/**
 * `fetch`, tried again after each of `delays` when the network fails or the server answers 5xx; the last answer
 * or error otherwise. A 4xx is an answer, not a network failure, and is not retried.
 */
export async function fetchRetrying(
  url: string,
  init: RequestInit = {},
  delays: number[] = RETRY_DELAYS_MS,
  get: typeof fetch = fetch,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await get(url, init);
      if (response.status < 500 || attempt >= delays.length) return response;
    } catch (error) {
      if (attempt >= delays.length) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
  }
}

/** Whether `app` is Mint Direct as DZG Studio signs it (Apple's chain, `com.mint.app`, team DRV5ZMT5U8). */
export async function signedByDZG(app: string, runTool: RunTool = run): Promise<boolean> {
  return (await runTool("/usr/bin/codesign", ["--verify", "--deep", "--strict", "-R", SIGNED_BY_DZG, app], 120_000)).ok;
}

/** A name in the person's Trash for `app` that nothing there has yet ("Mint 1.0.79.app", then "… 2.app"). */
export function trashName(trash: string, label: string, taken: (path: string) => boolean = existsSync): string {
  for (let index = 1; ; index++) {
    const path = join(trash, index === 1 ? `${label}.app` : `${label} ${index}.app`);
    if (!taken(path)) return path;
  }
}

/**
 * The DMG install (step 2 and 3 above), and the update and reinstall too (`replace`): an app already at `appPath`
 * goes to the person's Trash once the new copy is whole, never deleted. `"mint-direct"` replaces only a Mint that DZG
 * Studio signed (the update); `"any"` whatever is there (the reinstall, after the person said yes). The update never
 * puts an older Mint in: `wanted` (the version the feed has ready) and, for `"mint-direct"`, the version it replaces
 * are compared with the DMG's own before anything moves (review 12-03 C-F4, X-F2). `folder` is the
 * extension's own support folder: the DMG is kept there only when the person finishes with it. `internal`: a test
 * run, marked so the website does not count it as a download.
 */
export async function installFromDMG(
  folder: string,
  onProgress: (progress: DMGProgress) => void,
  options: {
    internal?: boolean;
    appPath?: string;
    url?: string;
    replace?: "mint-direct" | "any";
    /** The lowest version this install may put in place. */
    wanted?: string;
    /**
     * Called once the new copy is downloaded, checked and staged beside the old one, right before the old one moves:
     * the update quits Mint here (review 12-03 C-F5: it quit Mint before a download that could fail). A reason
     * holds the replace back and the run ends `held`, with nothing changed.
     */
    beforeReplace?: () => Promise<HeldReason | undefined>;
    trash?: string;
    retryDelays?: number[];
    /** No byte for this long ends a download try (STALL_MS). */
    stallMs?: number;
    tools?: Partial<InstallTools>;
  } = {},
): Promise<DMGInstallResult> {
  // Each run downloads into a folder of its own (review 12-03 C-F11: two ↵ shared one Mint.dmg). The folder goes when
  // the run ends, unless its DMG is left for the person's drag (`open-dmg`); the next run removes that one.
  mkdirSync(folder, { recursive: true });
  pruneRuns(folder);
  const runFolder = mkdtempSync(join(folder, "run-"));
  activeRuns.add(runFolder);
  let result: DMGInstallResult | undefined;
  try {
    result = await installRun(join(runFolder, "Mint.dmg"), onProgress, options);
    return result;
  } finally {
    activeRuns.delete(runFolder);
    if (result?.outcome !== "open-dmg") rmSync(runFolder, { recursive: true, force: true });
  }
}

async function installRun(
  dmg: string,
  onProgress: (progress: DMGProgress) => void,
  options: InstallOptions,
): Promise<DMGInstallResult> {
  const tools: InstallTools = { ...SYSTEM_TOOLS, ...options.tools };
  const run = tools.run;
  const appPath = options.appPath ?? MINT_APP_PATH;
  const applications = dirname(appPath);

  // Download; a stalled or dropped connection goes on from where it stopped, quietly.
  const downloaded = await downloadDMG(options.url ?? MINT_DMG_URL, dmg, onProgress, {
    internal: Boolean(options.internal),
    get: tools.fetch,
    delays: options.retryDelays ?? RETRY_DELAYS_MS,
    stallMs: options.stallMs ?? STALL_MS,
  });
  if (!downloaded.ok) return { outcome: "failed", why: downloaded.why, detail: downloaded.detail };

  // Attach with no Finder window, check Mint.app, copy it, detach.
  const attached = await run(
    "/usr/bin/hdiutil",
    ["attach", "-nobrowse", "-readonly", "-noautoopen", "-plist", dmg],
    120_000,
  );
  const mount = attached.ok ? mountPointOf(attached.out) : undefined;
  if (!mount) {
    rmSync(dmg, { force: true });
    return { outcome: "failed", why: "mount", detail: attached.out.slice(0, 200) };
  }
  const detach = async () => {
    if (!(await run("/usr/bin/hdiutil", ["detach", mount], 60_000)).ok) {
      await run("/usr/bin/hdiutil", ["detach", "-force", mount], 60_000);
    }
  };
  const source = join(mount, "Mint.app");
  const signed = existsSync(source) ? await signedByDZG(source, run) : false;
  const assessment = signed
    ? await run("/usr/sbin/spctl", ["--assess", "--type", "execute", "-vv", source], 120_000)
    : { ok: false, out: existsSync(source) ? "not signed by DZG Studio" : "no Mint.app" };
  if (!signed || !assessment.ok || !notarized(assessment.out, source)) {
    await detach();
    return { outcome: "failed", why: "signature", detail: assessment.out.slice(0, 200) };
  }

  // What is there already: replaced only when asked; another app named Mint (an App Store or Setapp copy) only after
  // the person said yes (`any`).
  const present = existsSync(appPath);
  if (present && !options.replace) {
    await detach();
    return { outcome: "open-dmg", dmg, why: "other-edition" };
  }
  if (present && options.replace === "mint-direct" && !(await signedByDZG(appPath, run))) {
    await detach();
    return { outcome: "open-dmg", dmg, why: "other-edition" };
  }
  // Never older: not below `wanted`, and for the update not below the Mint it replaces (a build of Mint's own that is
  // newer than the website's stays). A DMG whose version cannot be read is refused when there is one to compare
  // with; an installed Mint whose version cannot be read compares with nothing. The reinstall (`any`) replaces a copy
  // that is not DZG Studio's, so its version says nothing and is not compared.
  const updating = present && options.replace === "mint-direct";
  if (options.wanted || updating) {
    const version = await bundleVersion(source, run);
    const installed = updating ? await bundleVersion(appPath, run) : undefined;
    const floor = [options.wanted, installed].filter((value): value is string => Boolean(value));
    if (!version || floor.some((minimum) => !isAtLeastVersion(version, minimum))) {
      await detach();
      return { outcome: "failed", why: "older", detail: `${version ?? "unreadable"} < ${floor.join(", ")}` };
    }
  }
  try {
    accessSync(applications, constants.W_OK);
  } catch {
    await detach();
    return { outcome: "open-dmg", dmg, why: "permission" };
  }
  // A hidden folder of this run's own beside the destination (review 12-03 C-F11: two runs shared one staging name),
  // its copy renamed into place once whole and checked again, so a cut-off or changed copy is never "Mint.app". A
  // failed copy is tried once more, quietly.
  let stagingFolder: string;
  try {
    stagingFolder = mkdtempSync(join(applications, ".Mint-raycast-"));
  } catch (error) {
    await detach();
    return { outcome: "open-dmg", dmg, why: refusal(error) };
  }
  try {
    const staging = join(stagingFolder, "Mint.app");
    let copied = await run("/usr/bin/ditto", [source, staging], 5 * 60_000);
    if (!copied.ok) {
      rmSync(staging, { recursive: true, force: true });
      copied = await run("/usr/bin/ditto", [source, staging], 5 * 60_000);
    }
    const whole = copied.ok && (await signedByDZG(staging, run));
    // A beforeReplace that throws holds the replace back like one that could not tell ("unknown").
    const held =
      whole && options.beforeReplace ? await options.beforeReplace().catch(() => "unknown" as const) : undefined;
    if (held) {
      await detach();
      return { outcome: "held", why: held };
    }
    let placement: ReturnType<typeof placeApp> = "copy-failed";
    if (whole) {
      const old = present
        ? trashName(options.trash ?? join(homedir(), ".Trash"), `Mint ${(await bundleVersion(appPath, run)) ?? "old"}`)
        : undefined;
      placement = placeApp(staging, appPath, old, tools.rename);
    }
    await detach();
    if (placement !== "placed") return { outcome: "open-dmg", dmg, why: placement };
    return { outcome: "installed", app: appPath };
  } finally {
    rmSync(stagingFolder, { recursive: true, force: true });
  }
}

/** The DMG install's options (`installFromDMG`). */
type InstallOptions = Parameters<typeof installFromDMG>[2] & object;

/** Run folders in use in this process: never removed by another run's `pruneRuns`. */
const activeRuns = new Set<string>();
/** Earlier runs' folders a new run keeps, at most, and only when touched this recently (another run, or an installer
 * left for the person's drag). */
const KEPT_RUNS = 2;
const KEPT_RUN_MS = 15 * 60_000;

/**
 * Removes earlier runs' folders (`run-*`) and the DMG of the old fixed name from the support folder when a run
 * starts. Bound: the runs in progress in this process, plus at most KEPT_RUNS folders touched in the last 15 minutes
 * (a run in another Raycast process, or an installer the person may be dragging from); everything else goes. A
 * folder that cannot be read or removed is passed over; the next run tries again.
 */
export function pruneRuns(folder: string, now = Date.now()): void {
  rmSync(join(folder, "Mint.dmg"), { force: true });
  let names: string[] = [];
  try {
    names = readdirSync(folder).filter((name) => name.startsWith("run-"));
  } catch {
    return;
  }
  const touched = (path: string) => {
    try {
      // The folder's own time, or its DMG's while that is still being written.
      return Math.max(
        statSync(path).mtimeMs,
        existsSync(join(path, "Mint.dmg")) ? statSync(join(path, "Mint.dmg")).mtimeMs : 0,
      );
    } catch {
      return 0;
    }
  };
  const runs = names
    .map((name) => join(folder, name))
    .filter((path) => !activeRuns.has(path))
    .map((path) => ({ path, at: touched(path) }))
    .sort((a, b) => b.at - a.at);
  runs.forEach((entry, index) => {
    if (index < KEPT_RUNS && now - entry.at < KEPT_RUN_MS) return;
    try {
      rmSync(entry.path, { recursive: true, force: true });
    } catch {
      // Passed over; the next run tries again.
    }
  });
}

/** A rename macOS refused for want of permission (an app another account owns), or that failed otherwise. */
function refusal(error: unknown): "permission" | "copy-failed" {
  const code = (error as NodeJS.ErrnoException)?.code;
  return code === "EACCES" || code === "EPERM" ? "permission" : "copy-failed";
}

/**
 * Puts the whole staged copy at `appPath`. An app already there goes to the Trash first (`old`: its name there) and,
 * when the new copy then cannot go in, comes back to `appPath` (review 12-03 X-F1: Applications was left with no
 * Mint). If even that rename fails, the old copy stays in the Trash under its own name, where Finder's Put Back
 * finds it. Never throws.
 */
export function placeApp(
  staging: string,
  appPath: string,
  old: string | undefined,
  rename: InstallTools["rename"] = renameSync,
): "placed" | "permission" | "copy-failed" | "trash-elsewhere" {
  if (old) {
    try {
      // When macOS refuses (an app another account owns), nothing has changed.
      rename(appPath, old);
    } catch (error) {
      // A Trash on another disk (a home folder elsewhere) cannot take it by rename: its own outcome, never a copy
      // failure that ↵ would retry forever (review 12-03 C-F21).
      if ((error as NodeJS.ErrnoException)?.code === "EXDEV") return "trash-elsewhere";
      return refusal(error);
    }
  }
  try {
    rename(staging, appPath);
    return "placed";
  } catch (error) {
    if (old) {
      try {
        rename(old, appPath);
      } catch {
        // Left in the Trash as "Mint <version>.app"; the open installer is the person's way back.
      }
    }
    return refusal(error);
  }
}

/**
 * No byte for this long ends a download try (review 12-03 C-F16: a 10-minute cap on each try, each from byte 0,
 * meant the 106 MB DMG never arrived below about 177 KB/s). A slow download goes on as long as bytes keep coming.
 */
export const STALL_MS = 60_000;
/** Tries at most, those that brought bytes included; those that brought none stop after the retry delays run out. */
const MAX_TRIES = 8;

type Downloaded = { ok: true } | { ok: false; why: "download" | "signature"; detail: string };
/** What the first whole answer said: the release's sha256 (its ETag) and size; undefined until one came. */
type Release = { expected?: string; total?: number };

const sizeOf = (path: string): number => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

/** The file's sha256, read 64 KB at a time (one stream buffer, whatever the file's size). */
async function fileSha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * The DMG, to `dmg`. A try ends when nothing arrives for `stallMs`, never for taking long. The next try asks for the
 * rest: `Range` from the size on disk, `If-Range` naming the release's sha256; the website answers 206 only for that
 * same release (`website/functions/Mint.dmg.js`, `requestedRange`) and the whole file otherwise, which starts again
 * from byte 0. Tries that brought nothing wait each of `delays` in turn and stop when they run out; MAX_TRIES in all.
 * Then the whole file on disk is hashed and compared with the release's sha256: no sha256, no install (2026-11-20).
 */
async function downloadDMG(
  url: string,
  dmg: string,
  onProgress: (progress: DMGProgress) => void,
  options: { internal: boolean; get: typeof fetch; delays: number[]; stallMs: number },
): Promise<Downloaded> {
  const release: Release = {};
  let quiet = 0;
  let last: Downloaded = { ok: false, why: "download", detail: "" };
  for (let tries = 0; tries < MAX_TRIES; tries++) {
    const before = sizeOf(dmg);
    last = await downloadTry(url, dmg, onProgress, release, options);
    if (last.ok || last.why === "signature") break;
    if (sizeOf(dmg) <= before) quiet += 1;
    if (quiet > options.delays.length) break;
    await new Promise((resolve) => setTimeout(resolve, options.delays[Math.max(0, quiet - 1)] ?? 0));
  }
  if (!last.ok) return last;
  if (!release.expected) return { ok: false, why: "signature", detail: "no sha256 from the release" };
  if ((await fileSha256(dmg)) !== release.expected) return { ok: false, why: "signature", detail: "sha256" };
  return { ok: true };
}

/** One request: the whole DMG, or the rest of the same release after `dmg`'s bytes. Never throws. */
async function downloadTry(
  url: string,
  dmg: string,
  onProgress: (progress: DMGProgress) => void,
  release: Release,
  options: { internal: boolean; get: typeof fetch; stallMs: number },
): Promise<Downloaded> {
  const size = sizeOf(dmg);
  // Every byte already on disk (a try that ended after its last byte): nothing to ask for; the hash decides.
  if (release.expected && release.total !== undefined && size === release.total) return { ok: true };
  const have = release.expected && (release.total === undefined || size < release.total) ? size : 0;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poke = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(`nothing arrived for ${options.stallMs} ms`)), options.stallMs);
  };
  const restart = () => {
    rmSync(dmg, { force: true });
    release.expected = undefined;
    release.total = undefined;
  };
  poke();
  try {
    const response = await options.get(url, {
      headers: {
        "User-Agent": USER_AGENT,
        ...(options.internal ? { "X-Mint-Internal-Traffic": "1" } : {}),
        ...(have > 0 ? { Range: `bytes=${have}-`, "If-Range": `"${release.expected}"` } : {}),
      },
      signal: controller.signal,
    });
    poke();
    let append = false;
    if (have > 0 && response.status === 206) {
      // Only the rest of this same release, from exactly where the file stops; anything else starts again whole.
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range")?.trim() ?? "");
      const same =
        range !== null &&
        Number(range[1]) === have &&
        releaseHash(response.headers.get("etag")) === release.expected &&
        (release.total === undefined || Number(range[3]) === release.total);
      if (!same) {
        restart();
        await response.body?.cancel().catch(() => undefined);
        return { ok: false, why: "download", detail: "not the rest of this release" };
      }
      append = true;
    } else if (response.ok && response.status !== 206) {
      // A whole file: its own sha256 and size; the file on disk starts again from byte 0.
      release.expected = releaseHash(response.headers.get("etag"));
      release.total = Number(response.headers.get("content-length")) || undefined;
    } else {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, why: "download", detail: `HTTP ${response.status}` };
    }
    if (!response.body) return { ok: false, why: "download", detail: "no body" };
    let bytes = append ? have : 0;
    let shown = 0;
    const count = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        bytes += chunk.length;
        poke();
        if (bytes - shown >= 1_000_000 || bytes === release.total) {
          shown = bytes;
          onProgress({ bytes, total: release.total });
        }
        done(null, chunk);
      },
    });
    await pipeline(
      Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
      count,
      createWriteStream(dmg, { flags: append ? "a" : "w" }),
      { signal: controller.signal },
    );
    const written = sizeOf(dmg);
    // Short: the next try asks for the rest.
    if (release.total !== undefined && written < release.total) {
      return { ok: false, why: "download", detail: `${written} of ${release.total} bytes` };
    }
    if (written < 1_000_000 || (release.total !== undefined && written !== release.total)) {
      // Not Mint's DMG (too small, or longer than the release said): never resumed from.
      restart();
      return { ok: false, why: "download", detail: `${written} bytes` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, why: "download", detail: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

/** An app's own version (`CFBundleShortVersionString`); undefined when it cannot be read. */
export async function bundleVersion(app: string, runTool: RunTool = run): Promise<string | undefined> {
  const read = await runTool(
    "/usr/bin/plutil",
    ["-extract", "CFBundleShortVersionString", "raw", "-o", "-", join(app, "Contents", "Info.plist")],
    10_000,
  );
  const version = read.out.trim();
  return read.ok && /^\d+(\.\d+)*$/.test(version) ? version : undefined;
}

/** What Install Mint is given: `missing-mint.tsx` passes Raycast's own steps, the tests theirs. */
export type InstallRun = {
  /** Homebrew, when the page may use it (found, no other app named Mint in Applications, not a reinstall). */
  brew?: string;
  /** Homebrew's step (`installMintWithBrew`): whether it installed Mint. */
  withBrew?: (brew: string) => Promise<BrewStep>;
  /** The DMG in Raycast (`installFromDMG`). */
  fromDMG: () => Promise<DMGInstallResult>;
  /** Whether Raycast installs the DMG itself; false: the browser download (`INSTALL_DMG_IN_RAYCAST`). */
  inRaycast?: boolean;
  /** Mint is installed: the page says so. */
  ready: () => void | Promise<void>;
  /** Opens the command the person opened, now with Mint (`launchCommand`): Raycast's window shows it again. */
  reopen: () => Promise<void>;
  /** The page's own check, in place: its way to the command when Raycast could not reopen it. */
  recheck: () => void;
};

/** Where Install Mint ended: Mint installed (and whether the command was reopened), the browser download, or the DMG's
 * own outcome when it did not install. */
export type InstallRunResult =
  | { outcome: "installed"; reopened: boolean }
  /** `brewStopped`: Homebrew was tried and did not install Mint, so the page says why the browser opened. */
  | { outcome: "browser"; brewStopped?: boolean }
  | Exclude<DMGInstallResult, { outcome: "installed" }>;

/**
 * Install Mint, from ↵ to the command: Homebrew when it is given, else (or when it did not install) the DMG, then "Mint
 * is ready" and the command the person opened, on screen again (VM walk 3 12-03 W3-O2). Raycast never opens Mint's
 * window here: whatever comes up then (Mint's welcome, or macOS's question about an app from the Internet after
 * Homebrew) takes focus, and Raycast closes its window when it loses focus, so the promise "This command opens as soon
 * as Mint is ready" was lost. The commands need no Mint window: mint-cli runs Mint headless; Mac Status offers Mint's
 * own setup (Finish Setting Up Mint, `mint-saved.ts` `mintSetupFinished`), where the person opens Mint and answers
 * macOS themselves. When Raycast cannot reopen the command (`reopen` throws), the page checks again in place.
 */
export async function runInstall(run: InstallRun): Promise<InstallRunResult> {
  let viaBrew = run.brew && run.withBrew ? await run.withBrew(run.brew) : undefined;
  // Homebrew stopped part-way on its own: once more, from where its download stopped (`BrewStep.again`).
  if (viaBrew?.again && run.brew && run.withBrew) viaBrew = await run.withBrew(run.brew);
  if (!viaBrew?.installed) {
    if (!(run.inRaycast ?? INSTALL_DMG_IN_RAYCAST))
      return viaBrew ? { outcome: "browser", brewStopped: true } : { outcome: "browser" };
    const result = await run.fromDMG();
    if (result.outcome !== "installed") return result;
  }
  await run.ready();
  try {
    await run.reopen();
    return { outcome: "installed", reopened: true };
  } catch {
    run.recheck();
    return { outcome: "installed", reopened: false };
  }
}

/** What the missing-Mint page knows about this Mac when it draws. */
export type InstallPageState = {
  /** Something named Mint.app is in Applications without a mint-cli: another edition. */
  otherEdition: boolean;
  /** While Mint installs: how far (bytes of the DMG, and its size when known). */
  progress?: DMGProgress | "working";
  /** The DMG the person finishes with one drag (the install's fallback), or one the browser saved. */
  dmg?: string;
  /** Why the install left the last step to the person. */
  why?: LeftWhy;
  /** The download went to the browser (`INSTALL_DMG_IN_RAYCAST` off) and its DMG is not in Downloads yet. */
  browser?: boolean;
  /** Homebrew was tried first and did not install Mint (VM walk 8 12-19 I1: the browser opened with no word why). */
  brewStopped?: boolean;
};

/** What ↵ does on the page: install, or open the DMG the install left for the person; nothing while it installs. */
export function installPrimary(state: InstallPageState): "install" | "open-dmg" | "none" {
  if (state.progress || (state.browser && !state.dmg)) return "none";
  // A copy macOS stopped once can be tried again by Raycast: ↵ does that; the installer stays one press away.
  return state.dmg && state.why !== "copy-failed" ? "open-dmg" : "install";
}

/** How far, in one short figure: a percentage when the size is known, else what has arrived. */
export function progressFigure(progress: InstallPageState["progress"]): string {
  if (!progress || progress === "working" || progress.bytes <= 0) return "";
  if (progress.total) return `${Math.min(99, Math.floor((100 * progress.bytes) / progress.total))}%`;
  return formatCompact(progress.bytes);
}

/** The page's lines (drafts for Yukun, written to her 2026-11-13 rule: what the person gets, positive, short). */
export const INSTALL_WORDS = {
  ready: "This command opens as soon as Mint is ready.",
  /** Only with `INSTALL_DMG_IN_RAYCAST` off. */
  browser: "Download Mint in your browser, and ↵ opens it as soon as it arrives.",
  /** Draft for Yukun (2026-12-19, VM walk 8 I1): the browser opened after Homebrew stopped twice. */
  brewStopped: "Homebrew didn't finish.",
  install: "Press ↵ to install Mint.",
  installing: "Installing Mint…",
  installed: "Mint is ready",
  finish: "Almost there: drag Mint into Applications.",
  why: {
    permission: "Only an administrator can add apps to Applications on this Mac.",
    "other-edition": "Your Mint is from the App Store or Setapp; this one adds the Raycast commands.",
    "copy-failed": "macOS kept Raycast from adding it.",
    "trash-elsewhere": "Your current Mint stays until you replace it.",
  },
  retryCopy:
    "macOS kept Raycast from adding Mint. Press ↵ to try again, or drag it from the installer into Applications.",
  failed: {
    download: "Mint didn't download. Check your connection, then press ↵.",
    signature: "That download couldn't be verified, so nothing was installed. Press ↵ to try again.",
    mount: "macOS couldn't open Mint's installer. Press ↵ to try again.",
    older: "The download isn't updated yet. Try again in a little while; your Mint stays as it is.",
  },
} as const;

export function installSteps(state: InstallPageState): string {
  if (state.progress) {
    const figure = progressFigure(state.progress);
    return `**${INSTALL_WORDS.installing}**${figure ? ` ${figure}` : ""}\n\n${INSTALL_WORDS.ready}`;
  }
  if (state.browser && !state.dmg) {
    return `${state.brewStopped ? `${INSTALL_WORDS.brewStopped} ` : ""}${INSTALL_WORDS.browser} ${INSTALL_WORDS.ready}`;
  }
  if (state.dmg && state.why === "copy-failed") return INSTALL_WORDS.retryCopy;
  if (state.dmg) {
    const why = state.why ? ` ${INSTALL_WORDS.why[state.why]}` : "";
    return `${INSTALL_WORDS.finish}${why} ${INSTALL_WORDS.ready}`;
  }
  return `${INSTALL_WORDS.install} ${INSTALL_WORDS.ready}`;
}
