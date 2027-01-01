import { ChildProcess, execFile, spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { blockedError, blockerFor, reportMintBlocked } from "./mint-blocker";

export const MINT_TEAM_ID = "DRV5ZMT5U8";
export const MINIMUM_SCHEMA_VERSION = 2;

// cli.native.v1 is where Organize and Optimize reach the surface (Mint 1.0.72).
const REQUIRED_CAPABILITIES = ["scan-lite.v1", "status.v1", "why.v1", "surface.v1", "agents.v1", "cli.native.v1"];
// 1.0.72 to 1.0.79 carry the same capabilities, and before 1.0.73 every
// removal a free person started was refused. Only the CLI inside Mint.app
// knows its app's version; the copy Mint puts in Homebrew's bin does not.
export const MINIMUM_APP_VERSION = "1.0.80";
const BUNDLED_CLI = "/Applications/Mint.app/Contents/Resources/mint-cli";
export const MINT_BUNDLE_ID = "com.mint.app";
export const MINT_DOWNLOAD_URL = "https://mintstorage.app/r/raycast-download";
export const MINT_WEBSITE_URL = "https://mintstorage.app/r/raycast";
const SIGNING_REQUIREMENT = `=anchor apple generic and identifier "mint-cli" and certificate leaf[subject.OU] = "${MINT_TEAM_ID}"`;
const inFlightSurfaceRequests = new Map<string, Promise<MintSurfaceResponse>>();
/** The signal each in-flight look was started with: a request never joins a look that was ended. */
const inFlightSignals = new Map<Promise<MintSurfaceResponse>, AbortSignal | undefined>();

/**
 * The requests that only look: none changes a file, a setting or an app. Each
 * is a `mint-cli` process of its own, so it reads on to its end after the view
 * that asked has gone unless it is ended (`signal`). On 2026-11-10 two Free
 * Disk Scans of 5 and 7 minutes and five copy looks ran side by side after
 * their commands had closed. A request that changes anything is never here,
 * so it is never ended. Each is also on Mint's own list of requests a caller
 * may stop (`RaycastSurfaceCommand.stoppableActions`): Mint 1.2.2 relays the
 * end to them only, and a request it does not list runs to its end.
 */
const LOOK_ACTIONS = new Set([
  "access.check",
  "agents.scan",
  "apps.list",
  "autocare.list",
  "disk.compress.scan",
  "disk.optimize.present",
  "disk.optimize.scan",
  "disk.saved",
  "disk.scan",
  "disk.trash.scan",
  "handling.list",
  "history.list",
  "memory.scan",
  "organize.folders",
  "organize.preview",
  "pictures.preview",
  "pictures.scan",
  "undo.list",
  "uninstall.scan",
]);
/** Whether a request only looks, so closing its command may end it. */
export function isLookAction(action: string): boolean {
  return LOOK_ACTIONS.has(action);
}

/**
 * Ends one look. `mint-cli` only starts `Mint --raycast-surface` and waits:
 * that process is in a group of its own and outlives a `mint-cli` that is
 * ended (measured 2026-11-10, Mint 1.2.0), so it is ended first, by its
 * parent. Mint writes what a Scan keeps atomically (`last-scan.json`, its size
 * and hash caches), so an ended look leaves the last whole answer in place.
 */
function endLook(child: ChildProcess): void {
  if (child.pid) spawnSync("/usr/bin/pkill", ["-TERM", "-P", String(child.pid)], { timeout: 2_000 });
  child.kill("SIGTERM");
}

/** What an ended look answers: usePromise passes over an AbortError without a toast. */
function lookEnded(): Error {
  const error = new Error("Mint's look was stopped.");
  error.name = "AbortError";
  return error;
}

/** The Raycast command or AI tool this process serves (`environment.entryPointName`). */
let surfaceCommand: string | undefined;

/**
 * Names the command every surface request comes from, so Mint's record of the
 * request says which one (Mint 1.2, `surface_request`). Called by
 * `command-name.ts`; this module stays free of Raycast's API for the tests.
 */
export function nameSurfaceCommand(name: string | undefined): void {
  surfaceCommand = name || undefined;
}

export type MintCommandCapability = "scan-lite.v1" | "status.v1" | "why.v1" | "surface.v1";

export type MintCommandEnvelope = {
  schemaVersion: number;
  capability: MintCommandCapability;
  error?: string;
};

export type MintCLIVersion = {
  product?: string;
  appVersion?: string;
  appBuild?: string;
  schemaVersion?: number;
  capabilities?: string[];
};

/**
 * "slow": a copy was found but macOS did not finish checking its signature in
 * time, twice. On a loaded Mac codesign took 13 to 37 s (VM, 2026-11-11) and
 * the extension said Mint was not signed; it now says Mint did not answer in
 * time and offers Check Again.
 */
export type MintCLIResolution =
  | { status: "ready"; path: string; version: MintCLIVersion }
  | { status: "not-found" | "untrusted" | "incompatible" | "slow" }
  /** Only from a request Mint refused (`mint-blocker.ts`): Mint from the App Store or Setapp is in Applications. */
  | { status: "other-edition" };

export type MintSurfaceRequest = {
  schemaVersion: 2;
  action: string;
  sessionID?: string;
  itemIDs?: string[];
  agentIDs?: string[];
  batchID?: string;
  path?: string;
  outputPath?: string;
  includeExactDuplicates?: boolean;
  includeSimilarPhotos?: boolean;
  includeAgentArchives?: boolean;
  allowAdvanced?: boolean;
  allowAdmin?: boolean;
  confirmed?: boolean;
  permanent?: boolean;
  confirmReview?: boolean;
  mode?: string;
  /** Mint 1.0.81 writes this request's progress to a file named by it. */
  progressToken?: string;
  /** Mint 1.1.3 (`surface.optimizable.v1`): disk.optimize.scan lists idle files to compress too. */
  includeCompressions?: boolean;
  /** Mint 1.1.3: the disk.scan session disk.optimize.present partitions against. */
  diskSessionID?: string;
  /**
   * Mint 1.2.4 (`surface.language.v1`): the language of the answer's words. A read-only request answers in it, so
   * Mint's words read in Raycast's English whatever language Mint's window uses; an older Mint ignores it.
   */
  language?: string;
  /**
   * Mint 1.2.8: the person's mark. Only Free Disk sends it (`surfacePayload` drops it from any other command or AI
   * tool); Mint lists Keep's rows, and moves the ones its Disk page would tick, only for a Raycast request that names
   * Free Disk and carries it. An older Mint ignores it.
   */
  keepRemoval?: typeof KEEP_REMOVAL_PERSON;
};

/**
 * Free Disk's entry point (`environment.entryPointName`), and the mark its Disk requests carry (Mint 1.2.8, Keep removal
 * 12-03). Any local program can run `mint-cli`, so this guards against an agent acting by its own choice, not against a
 * hostile program: Raycast's AI tools and every other command never send it, and Mint refuses Keep rows to MCP and
 * `mint-cli disk clean` whatever they send.
 */
export const FREE_DISK_COMMAND = "mint-scan";
export const KEEP_REMOVAL_PERSON = "person";

export type MintSurfaceResponse = MintCommandEnvelope & {
  capability: "surface.v1";
  action?: string;
  ok: boolean;
  [key: string]: unknown;
};

function cliCandidates(): string[] {
  return [process.env.MINT_CLI_PATH, BUNDLED_CLI, "/opt/homebrew/bin/mint-cli", "/usr/local/bin/mint-cli"].filter(
    (candidate): candidate is string => Boolean(candidate),
  );
}

/**
 * Whether any mint-cli is where the extension looks, without checking it: the
 * missing-Mint page asks every two seconds, so it costs a few file lookups and
 * no codesign. The full check (`resolveMintCLI`) runs once one appears.
 */
export function mintCLIPresent(): boolean {
  return cliCandidates().some((candidate) => existsSync(candidate));
}

const CODESIGN_ARGS = (path: string) => ["--verify", "--strict", "--test-requirement", SIGNING_REQUIREMENT, path];
/** When each CLI last passed the signature check in this process: a look within a minute does not ask again. */
const verifiedAt = new Map<string, number>();
const VERIFIED_FOR_MS = 60_000;

/** The signature check, and whether macOS finished it in time ("timeout" is neither valid nor invalid). */
export function checkMintCLISignature(path: string, timeout = 5_000): "valid" | "invalid" | "timeout" {
  const result = spawnSync("/usr/bin/codesign", CODESIGN_ARGS(path), { encoding: "utf8", timeout });
  if (result.error && (result.error as NodeJS.ErrnoException).code === "ETIMEDOUT") return "timeout";
  const valid = result.status === 0 && !result.error;
  if (valid) verifiedAt.set(path, Date.now());
  return valid ? "valid" : "invalid";
}

export function verifyMintCLISignature(path: string): boolean {
  return checkMintCLISignature(path) === "valid";
}

/**
 * The check before a request, off Raycast's thread: codesign ran with
 * spawnSync before every request and the pane stood still while it ran. A
 * look within a minute of a passed check does not ask again; anything that
 * changes a file always asks. A check macOS did not finish in time is asked
 * once more with longer.
 */
export function verifyBeforeRequest(path: string, action: string, now = Date.now()): Promise<boolean> {
  const passed = verifiedAt.get(path);
  if (isLookAction(action) && passed !== undefined && now - passed >= 0 && now - passed < VERIFIED_FOR_MS) {
    return Promise.resolve(true);
  }
  const once = (timeout: number) =>
    new Promise<"valid" | "invalid" | "timeout">((resolve) => {
      execFile("/usr/bin/codesign", CODESIGN_ARGS(path), { encoding: "utf8", timeout }, (error) => {
        if (!error) resolve("valid");
        else resolve((error as { killed?: boolean }).killed ? "timeout" : "invalid");
      });
    });
  return once(5_000)
    .then((first) => (first === "timeout" ? once(30_000) : first))
    .then((answer) => {
      if (answer === "valid") verifiedAt.set(path, Date.now());
      return answer === "valid";
    });
}

export function readMintCLIVersion(path: string, timeout = 5_000): MintCLIVersion | "timeout" | undefined {
  const result = spawnSync(path, ["version", "--json"], {
    encoding: "utf8",
    timeout,
    maxBuffer: 256 * 1024,
  });
  // A read that ran out of time, or was killed, is a busy Mac, not an old Mint (as readVersionAsync).
  // More than 256 KB of answer (ENOBUFS) is an answer this extension cannot use, not a slow one.
  const code = (result.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ETIMEDOUT" || (result.signal && code !== "ENOBUFS")) return "timeout";
  if (result.status !== 0 || result.error) return undefined;
  return parseJSON<MintCLIVersion>(result.stdout || undefined);
}

/** Whether a version like "1.0.80" is at least `minimum`; anything unreadable is not. */
export function isAtLeastVersion(version: string, minimum: string): boolean {
  const parse = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10));
  const have = parse(version);
  const need = parse(minimum);
  if (have.some((part) => !Number.isFinite(part))) return false;
  for (let index = 0; index < Math.max(have.length, need.length); index += 1) {
    const a = have[index] ?? 0;
    const b = need[index] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
}

/**
 * The CLI answers for this extension: Mint, the schema, every capability,
 * and Mint 1.0.80 or later when it says its version. A copy that cannot say
 * (outside Mint.app) is judged by what Mint.app said, in resolveMintCLI.
 */
export function isCompatibleMintCLIVersion(version: MintCLIVersion | undefined): version is MintCLIVersion {
  return Boolean(
    version?.product === "Mint" &&
    Number.isInteger(version.schemaVersion) &&
    (version.schemaVersion ?? 0) >= MINIMUM_SCHEMA_VERSION &&
    REQUIRED_CAPABILITIES.every((capability) => version.capabilities?.includes(capability)) &&
    (version.appVersion === undefined || isAtLeastVersion(version.appVersion, MINIMUM_APP_VERSION)),
  );
}

type Signature = "valid" | "invalid" | "timeout";
type Verdict = "slow" | "untrusted" | "incompatible" | "too-old-incompatible";

/** The candidates the full check visits, each by its real path, in order, once each. */
function resolvedCandidates(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const candidate of cliCandidates()) {
    if (!existsSync(candidate)) continue;
    let resolved = candidate;
    try {
      resolved = realpathSync(candidate);
    } catch {
      // codesign will reject unreadable or unresolved candidates below.
    }
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    out.push(resolved);
  }
  return out;
}

/**
 * Collects each candidate's verdict and gives the answer: the first ready one, else why none is. Mint.app saying it
 * is older than the minimum marks a copy that cannot say its version as from that app.
 */
export class Judge {
  private seen = new Set<Verdict>();
  private appTooOld = false;
  /** The answer for one candidate that passed codesign, or undefined to go on. A read that ran out of time is slow. */
  version(path: string, version: MintCLIVersion | "timeout" | undefined): MintCLIResolution | undefined {
    if (version === "timeout") {
      this.seen.add("slow");
      return undefined;
    }
    if (version?.appVersion !== undefined && !isAtLeastVersion(version.appVersion, MINIMUM_APP_VERSION)) {
      this.appTooOld = true;
    }
    if (!isCompatibleMintCLIVersion(version) || (this.appTooOld && version.appVersion === undefined)) {
      this.seen.add("incompatible");
      return undefined;
    }
    return { status: "ready", path, version };
  }
  signature(signature: Signature): boolean {
    if (signature === "timeout") this.seen.add("slow");
    else if (signature !== "valid") this.seen.add("untrusted");
    return signature === "valid";
  }
  answer(): MintCLIResolution {
    if (this.seen.has("incompatible")) return { status: "incompatible" };
    if (this.seen.has("slow")) return { status: "slow" };
    if (this.seen.has("untrusted")) return { status: "untrusted" };
    return { status: "not-found" };
  }
}

/**
 * The full check, on the calling thread: codesign of each mint-cli (once more with longer when macOS did not finish
 * in time; still not finished: "slow"), then `mint-cli version`. The first frame when nothing is kept and Raycast AI's
 * tools use this one.
 */
export function resolveMintCLI(): MintCLIResolution {
  const judge = new Judge();
  for (const path of resolvedCandidates()) {
    let signature = checkMintCLISignature(path);
    if (signature === "timeout") signature = checkMintCLISignature(path, 15_000);
    if (!judge.signature(signature)) continue;
    const ready = judge.version(path, readMintCLIVersion(path));
    if (ready) return ready;
  }
  return judge.answer();
}

/** One codesign, off Raycast's thread. */
function checkSignatureAsync(path: string, timeout: number): Promise<Signature> {
  return new Promise((resolve) => {
    execFile("/usr/bin/codesign", CODESIGN_ARGS(path), { encoding: "utf8", timeout }, (error) => {
      if (!error) {
        verifiedAt.set(path, Date.now());
        resolve("valid");
      } else resolve((error as { killed?: boolean }).killed ? "timeout" : "invalid");
    });
  });
}

/**
 * `mint-cli version --json`, off Raycast's thread. "timeout": the read ran out of time or was killed, which says the
 * Mac is busy, not that Mint is too old (review 12-03 C-F4: a 5 s read on a loaded Mac turned a current Mint into
 * "Update Mint", and ↵ quit and replaced it). A codesign that runs out of time is "slow" the same way.
 */
export function readVersionAsync(path: string, timeout = 5_000): Promise<MintCLIVersion | "timeout" | undefined> {
  return new Promise((resolve) => {
    execFile(path, ["version", "--json"], { encoding: "utf8", timeout, maxBuffer: 256 * 1024 }, (error, stdout) => {
      if (!error) return resolve(parseJSON<MintCLIVersion>(stdout || undefined));
      const failed = error as { killed?: boolean; signal?: NodeJS.Signals | null; code?: unknown };
      // More than 256 KB of answer is an answer this extension cannot use, not a slow one.
      if (failed.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return resolve(undefined);
      resolve(failed.killed || failed.signal ? "timeout" : undefined);
    });
  });
}

/** The same full check without holding Raycast's thread: what runs after a first frame drawn from a kept answer. */
export async function resolveMintCLIAsync(): Promise<MintCLIResolution> {
  const judge = new Judge();
  for (const path of resolvedCandidates()) {
    let signature = await checkSignatureAsync(path, 5_000);
    if (signature === "timeout") signature = await checkSignatureAsync(path, 15_000);
    if (!judge.signature(signature)) continue;
    const ready = judge.version(path, await readVersionAsync(path));
    if (ready) return ready;
  }
  return judge.answer();
}

/**
 * One mint-cli file as it is on disk: its real path, inode, size and both times. A Mint update (or any change to the
 * file) is a new key, so a kept answer never outlives the copy it was made for.
 */
export function cliFileKey(path: string): string | undefined {
  try {
    const resolved = realpathSync(path);
    const stat = statSync(resolved);
    return [resolved, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join("|");
  } catch {
    return undefined;
  }
}

/** The last ready answer `resolveMintCLI` gave, for the file it was about. */
export type KeptResolution = { key: string; at: number; path: string; version: MintCLIVersion };
/** A kept answer draws the first frame for a day; after that the full check runs first again. */
export const KEPT_RESOLUTION_MS = 24 * 60 * 60_000;

/** What to keep after a full check: only a ready answer, keyed by its file. */
export function keepableResolution(resolution: MintCLIResolution, now = Date.now()): KeptResolution | undefined {
  if (resolution.status !== "ready") return undefined;
  const key = cliFileKey(resolution.path);
  return key ? { key, at: now, path: resolution.path, version: resolution.version } : undefined;
}

/**
 * The kept answer, when it still describes the mint-cli the full check would reach first: the same file (same key)
 * is the first candidate on disk, the answer is under a day old and still compatible. Every command draws its first
 * frame from it instead of waiting on codesign and `mint-cli version` (up to 25 s on a loaded Mac); every request
 * still checks the signature before it runs (`verifyBeforeRequest`), and the full check runs right after the frame.
 */
export function keptResolution(
  kept: KeptResolution | undefined,
  now = Date.now(),
  candidates: string[] = cliCandidates(),
): Extract<MintCLIResolution, { status: "ready" }> | undefined {
  if (!kept || !(now - kept.at >= 0 && now - kept.at < KEPT_RESOLUTION_MS)) return undefined;
  if (!isCompatibleMintCLIVersion(kept.version)) return undefined;
  const first = candidates.find((candidate) => existsSync(candidate));
  if (!first || cliFileKey(first) !== kept.key) return undefined;
  return { status: "ready", path: kept.path, version: kept.version };
}

export function canRevalidateMintCLI(
  currentPath: string | undefined,
  nextResolution: MintCLIResolution,
): nextResolution is Extract<MintCLIResolution, { status: "ready" }> {
  return Boolean(currentPath && nextResolution.status === "ready" && nextResolution.path === currentPath);
}

export function parseJSON<T>(value: string | undefined): T | undefined {
  if (!value) return undefined;

  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

export function parseMintCommandJSON<T extends object>(
  value: string | undefined,
  expectedCapability: MintCommandCapability,
): (T & MintCommandEnvelope) | undefined {
  const payload = parseJSON<Record<string, unknown>>(value);
  if (
    !payload ||
    typeof payload.schemaVersion !== "number" ||
    !Number.isInteger(payload.schemaVersion) ||
    payload.schemaVersion < MINIMUM_SCHEMA_VERSION ||
    payload.capability !== expectedCapability
  ) {
    return undefined;
  }
  return payload as T & MintCommandEnvelope;
}

/** The extension's own language: Mint answers a look in it (Mint 1.2.4), so its words sit beside Raycast's. */
export const SURFACE_LANGUAGE = "en";

/**
 * The JSON a surface request sends. `client` lets Mint report what Raycast
 * started as Raycast's, and `command` which command asked (Mint 1.2); an older
 * Mint ignores both fields. `language` asks Mint for English (1.2.4).
 */
export function surfacePayload(request: Omit<MintSurfaceRequest, "schemaVersion">): string {
  const { keepRemoval, ...rest } = request;
  return JSON.stringify({
    schemaVersion: 2,
    client: "raycast",
    ...(surfaceCommand ? { command: surfaceCommand } : {}),
    language: SURFACE_LANGUAGE,
    ...rest,
    // The person's mark leaves only from Free Disk.
    ...(keepRemoval && surfaceCommand === FREE_DISK_COMMAND ? { keepRemoval } : {}),
  });
}

/**
 * How long a light look (Mint answers it from what it keeps: `autocare.list`, `memory.scan`, `access.check`) may take
 * before this extension ends it. Before every request `mint-cli` checks Mint.app's signature in a process of its own,
 * and keeps the result only inside that process (`MintAppSignatureCheck`, SurfaceCommand.swift): codesign up to 10 s,
 * then once more up to 30 s, each ended with up to 4 s more, so up to 48 s before Mint is even asked. In the 12-03
 * VM with Mint quit, four checks side by side took 10 s and then 21 s (walk/W1-quit-c); Mac Status ended three reads at
 * 30 s, one second short, and only memory.scan (60 s) came back. Once the check passes, Mint answers these within a
 * second (walk/W1-run-a). `test/status-cold-reads.test.mts` holds this above mint-cli's own bound.
 */
export const COLD_READ_MS = 60_000;

/** What a request ended at its limit rejects with: Mint gave no answer in that time. Its words are unchanged. */
class RanOutOfTime extends Error {
  readonly timedOut = true;
}

/** Whether a request failed because it ran out of time, not because Mint answered with an error. */
export function ranOutOfTime(error: unknown): boolean {
  return error instanceof RanOutOfTime;
}

/**
 * One request to Mint. `signal` ends a look when the view that asked goes
 * (usePromise's `abortable` aborts it on unmount and before its next call); a
 * request that changes anything ignores it and always runs to its end.
 * `verify` is the signature check before it (the tests' stand-in CLIs are unsigned scripts).
 */
export function runMintSurface<T extends object>(
  cliPath: string,
  request: Omit<MintSurfaceRequest, "schemaVersion">,
  timeout = 20 * 60_000,
  signal?: AbortSignal,
  verify: (path: string, action: string) => Promise<boolean> = verifyBeforeRequest,
): Promise<T & MintSurfaceResponse> {
  const endable = Boolean(signal) && isLookAction(request.action);
  if (endable && signal?.aborted) return Promise.reject(lookEnded());
  const payload = surfacePayload(request);
  const requestKey = `${cliPath}\u0000${payload}`;
  const existing = inFlightSurfaceRequests.get(requestKey);
  // Never join a look that was ended: it answers AbortError, which usePromise drops, and the view would wait
  // for ever (the VM test of 2026-11-12: React ran the effect twice, the first call was aborted during the
  // signature check, the second joined it, and Free Disk never sent its Scan).
  if (existing && !inFlightSignals.get(existing)?.aborted) return existing as Promise<T & MintSurfaceResponse>;

  const encoded = Buffer.from(payload, "utf8").toString("base64");
  const operation = new Promise<T & MintSurfaceResponse>(
    (resolve, reject) =>
      void verify(cliPath, request.action).then((trusted) => {
        if (endable && signal?.aborted) {
          reject(lookEnded());
          return;
        }
        if (!trusted) {
          reject(new Error("Mint CLI signature could not be verified before this action."));
          return;
        }
        // Ends this look if its view goes first; removed once the request is over, so a closed view never signals a
        // process id macOS may have handed to something else since.
        let onAbort: (() => void) | undefined;
        const child = execFile(
          cliPath,
          ["surface", "--request-base64", encoded],
          { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 },
          (error, stdout, stderr) => {
            if (onAbort) signal?.removeEventListener("abort", onAbort);
            // Killed by `timeout` with no answer from Mint (an ended look has already answered AbortError).
            const ranOut =
              Boolean(error && (error as { killed?: boolean }).killed) &&
              !(endable && signal?.aborted) &&
              !parseMintCommandJSON(stdout || undefined, "surface.v1");
            settleSurfaceAnswer<T>(stdout, stderr, Boolean(error), cliPath, resolve, (failure) =>
              reject(ranOut ? new RanOutOfTime(failure.message) : failure),
            );
          },
        );
        if (endable) {
          onAbort = () => {
            // A view mounted again asks anew instead of joining the ended look.
            if (inFlightSurfaceRequests.get(requestKey) === operation) inFlightSurfaceRequests.delete(requestKey);
            endLook(child);
            reject(lookEnded());
          };
          signal?.addEventListener("abort", onAbort, { once: true });
        }
      }),
  );
  inFlightSurfaceRequests.set(requestKey, operation as Promise<MintSurfaceResponse>);
  inFlightSignals.set(operation as Promise<MintSurfaceResponse>, endable ? signal : undefined);
  // Ended before Mint was asked (during the signature check): the key is free at once for the next call.
  if (endable)
    signal?.addEventListener(
      "abort",
      () => {
        if (inFlightSurfaceRequests.get(requestKey) === operation) inFlightSurfaceRequests.delete(requestKey);
      },
      { once: true },
    );
  const settle = () => {
    if (inFlightSurfaceRequests.get(requestKey) === operation) inFlightSurfaceRequests.delete(requestKey);
    inFlightSignals.delete(operation as Promise<MintSurfaceResponse>);
  };
  void operation.then(settle, settle);
  return operation;
}

/** For a request that ended with no word of Mint's own about it. */
const NOT_FINISHED_WORDS = "This did not finish. Try again in a moment.";

/**
 * What one `mint-cli surface` printed, read as the request's answer: Mint's answer, a blocker's page (`mint-blocker`),
 * or Mint's own words for a failure.
 */
function settleSurfaceAnswer<T extends object>(
  stdout: string | undefined,
  stderr: string | undefined,
  failed: boolean,
  cliPath: string,
  resolve: (response: T & MintSurfaceResponse) => void,
  reject: (error: Error) => void,
): void {
  const response = parseMintCommandJSON<T & MintSurfaceResponse>(stdout || undefined, "surface.v1");
  if (response) {
    if (!response.ok) {
      // Mint itself would not take the request (another edition in Applications, a copy that is not
      // intact, no Mint): the command's page becomes that blocker's one proposal (`mint-blocker.ts`).
      const blocker = blockerFor(response.error, cliPath);
      if (blocker) reject(blockedError(blocker, reportMintBlocked(blocker)));
      else reject(new Error(response.error || NOT_FINISHED_WORDS));
    } else {
      resolve(response);
    }
    return;
  }
  // Mint's own words when it wrote any. Node's message for a killed or failed run repeats the whole command
  // line, the request's base64 included, so a person sees the generic sentence instead.
  const detail = stderr?.trim() || NOT_FINISHED_WORDS;
  reject(new Error(detail));
}

/**
 * Mint's answer as a run left it in its answer file (`runMintSurfaceToFile`), read by a later opening: `answered`
 * with Mint's answer, `refused` with Mint's words, or `pending` while nothing whole is written yet.
 */
export type SavedSurfaceAnswer<T> =
  | { status: "answered"; response: T & MintSurfaceResponse }
  | { status: "refused"; message: string }
  | { status: "pending" };

export function savedSurfaceAnswer<T extends object>(text: string | undefined): SavedSurfaceAnswer<T> {
  const response = parseMintCommandJSON<T & MintSurfaceResponse>(text || undefined, "surface.v1");
  if (!response) return { status: "pending" };
  return response.ok
    ? { status: "answered", response }
    : { status: "refused", message: response.error || NOT_FINISHED_WORDS };
}

/**
 * A request that changes something and must be seen through even when its view goes (2026-11-23, DZG-912): Yukun
 * left Free Disk six seconds into a 59-second delete, Mint finished it, and its answer went to a process that was no
 * longer there, so the next opening offered the same 104 rows again and she deleted them a second time. Mint writes
 * its answer straight into `answerFile` (the file is the process's own output, not a pipe to this view), so whichever
 * opening comes next reads it. `onStarted` gets the process id, by which a later opening knows the run still goes.
 * Answers as `runMintSurface` does while this view is still there.
 */
export function runMintSurfaceToFile<T extends object>(
  cliPath: string,
  request: Omit<MintSurfaceRequest, "schemaVersion">,
  answerFile: string,
  timeout = 30 * 60_000,
  onStarted?: (pid: number) => void,
  verify: (path: string, action: string) => Promise<boolean> = verifyBeforeRequest,
): Promise<T & MintSurfaceResponse> {
  const encoded = Buffer.from(surfacePayload(request), "utf8").toString("base64");
  return new Promise<T & MintSurfaceResponse>(
    (resolve, reject) =>
      void verify(cliPath, request.action).then((trusted) => {
        if (!trusted) {
          reject(new Error("Mint CLI signature could not be verified before this action."));
          return;
        }
        let output: number;
        let errors: number;
        try {
          mkdirSync(dirname(answerFile), { recursive: true, mode: 0o700 });
          output = openSync(answerFile, "w", 0o600);
          errors = openSync(surfaceErrorFile(answerFile), "w", 0o600);
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        let child: ChildProcess;
        try {
          // Its own process group, and no pipe back to this view (2026-11-23): nothing that ends Raycast's process
          // or closes this view reaches it, so a look or a clean finishes and its answer is there for the next opening.
          child = spawn(cliPath, ["surface", "--request-base64", encoded], {
            stdio: ["ignore", output, errors],
            detached: true,
          });
        } catch (error) {
          closeSync(output);
          closeSync(errors);
          reject(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        // The process holds its own copies of the files: these are not needed past the start.
        closeSync(output);
        closeSync(errors);
        const timer = setTimeout(() => child.kill("SIGTERM"), timeout);
        let done = false;
        const finish = (failed: boolean) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          const read = (file: string) => {
            try {
              return readFileSync(file, "utf8");
            } catch {
              return undefined;
            }
          };
          const stderr = (read(surfaceErrorFile(answerFile)) ?? "").slice(0, 64 * 1024);
          settleSurfaceAnswer<T>(read(answerFile), stderr, failed, cliPath, resolve, reject);
        };
        child.on("error", () => finish(true));
        child.on("close", (code) => finish(code !== 0));
        if (child.pid) onStarted?.(child.pid);
      }),
  );
}

/** Where a request run by `runMintSurfaceToFile` writes what it says on stderr. */
export function surfaceErrorFile(answerFile: string): string {
  return `${answerFile}.err`;
}

/** Whether a process this user started still runs (`kill(pid, 0)`): EPERM is a process that exists. */
export function processRuns(pid: number | undefined): boolean {
  if (!pid || !Number.isSafeInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

/**
 * Sizes the way Mint writes them: decimal units, as Finder and the app do, so
 * a number here matches the same number in Mint's window.
 */
export function formatBytes(bytes = 0): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const decimals = [0, 0, 1, 2, 2];
  const unit = Math.min(Math.floor(Math.log10(bytes) / 3), units.length - 1);
  const value = bytes / 1000 ** unit;
  const rounded = Number(value.toFixed(decimals[unit]));
  // 999.96 MB rounds to 1000 MB; say 1 GB instead.
  if (rounded >= 1000 && unit < units.length - 1) return formatBytes(1000 ** (unit + 1));
  return `${rounded} ${units[unit]}`;
}

/** The menu bar dropdown's sizes (formatBytesCompact): one decimal for GB. */
export function formatCompact(bytes = 0): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${Math.round(bytes)} B`;
}

export function formatSignedBytes(bytes = 0): string {
  if (!Number.isFinite(bytes) || bytes === 0) return "0 B";
  return `${bytes > 0 ? "+" : "−"}${formatBytes(Math.abs(bytes))}`;
}

/** A change in the dropdown's sizes: "+1.2 GB", "−62.5 GB". */
export function formatSignedCompact(bytes = 0): string {
  return `${bytes >= 0 ? "+" : "−"}${formatCompact(Math.abs(bytes))}`;
}

export function escapeMarkdown(value: string | undefined): string {
  return (value ?? "").replace(/([\\`*_[\]{}<>|])/g, "\\$1").replace(/\r?\n/g, " ");
}

export function shortPath(path: string, home = homedir()): string {
  if (!home) return path;
  if (path === home) return "~";
  return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** A row's reason and its place, or the one there is: a row that stands for many folders has no place of its own. */
export function whyAndWhere(why: string | undefined, path: string): string {
  return [why, shortPath(path)].filter(Boolean).join(" · ");
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** Opens Mint by its bundle identifier, wherever it is installed. */
/** Opens Mint: by its bundle id, or at `path` right after an install, before macOS has listed it. */
export function openMint(path?: string): void {
  const child = spawn("/usr/bin/open", path ? [path] : ["-b", MINT_BUNDLE_ID], { detached: true, stdio: "ignore" });
  child.on("error", () => undefined);
  child.unref();
}

/** Mint's sign-in (`mint://account/sign-in`, Mint Direct 1.0.24 and later): its account sign-in over the main window. */
export function openMintSignIn(): void {
  const child = spawn("/usr/bin/open", ["-b", MINT_BUNDLE_ID, "mint://account/sign-in"], {
    detached: true,
    stdio: "ignore",
  });
  child.on("error", () => undefined);
  child.unref();
}
