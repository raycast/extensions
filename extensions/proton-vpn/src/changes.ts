import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { homedir, tmpdir } from "node:os";
import { open, unlink, lstat, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";

import type { SetupHint } from "./onboarding";
import type { Selection } from "./servers";
import type { Report } from "./status";

type Snapshot = NonNullable<Report["status"]>;

export async function pendingChange(supportPath: string) {
  const path = join(supportPath, "connection-change.lock");
  try {
    await lstat(path);
    return path;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : path;
  }
}

type Destination = Partial<Pick<Snapshot, "server" | "country" | "city">> &
  ({ secureCore: true; entry: string; country: string } | { secureCore: false; entry?: never });

export type Change =
  | { kind: "select"; destination: Selection }
  | { kind: "disconnect" }
  | { kind: "connect"; destination: Destination }
  | { kind: "toggle" }
  | { kind: "reconnect" };
export type Operation =
  | Exclude<Change, { kind: "toggle" | "reconnect" }>
  | { kind: "reconnect"; destination: Destination & { server: string }; previous: string };

const serverName = /^[A-Z]{2}(?:-[A-Z]{2}|-FREE)?#[0-9]+(?:-TOR)?$/;

export function secureCoreReconnectNotice(version?: string) {
  // Homebrew appends _N for formula revisions. Keep the warning for unrecognized builds.
  const release = version?.match(/^(\d+)\.(\d+)\.(\d+)(?:_\d+)?$/);
  if (release) {
    const [major, minor, patch] = release.slice(1).map(Number);
    if (major > 1 || (major === 1 && (minor > 2 || (minor === 2 && patch >= 9)))) {
      return "If the tunnel drops, the CLI retries this route and may switch servers. Incomplete server data can still lead to a different entry or a regular server.";
    }
  }
  return "If the tunnel drops, the CLI may switch entry countries or use a regular server. Upgrade to CLI 1.2.9 or later.";
}

export function selectionArgs(target: Selection): string[] {
  if (target.secureCore === true) {
    if (
      !target.entry ||
      !target.country ||
      !target.city?.trim() ||
      !/^[A-Z]{2}$/.test(target.code) ||
      !/^[A-Z]{2}$/.test(target.entryCode) ||
      target.code === target.entryCode ||
      !/^[A-Z]{2}-[A-Z]{2}#[0-9]+$/.test(target.server) ||
      !target.server.startsWith(target.entryCode + "-" + target.code + "#")
    )
      throw new Error("Invalid Secure Core route");
    return ["connect", target.server];
  }
  if (!/^[A-Z]{2}$/.test(target.code) || target.secureCore !== false) throw new Error("Invalid country");
  if (target.server !== undefined) {
    if (!serverName.test(target.server) || !target.server.startsWith(target.code) || target.server.endsWith("-TOR"))
      throw new Error("Invalid server");
    return ["connect", target.server];
  }
  if (target.city !== undefined) {
    if (!target.city.trim() || target.city.startsWith("-") || /[^\p{L}\p{M}\p{N} .’'()-]/u.test(target.city))
      throw new Error("Invalid city");
    return ["connect", "--city", target.city];
  }
  return ["connect", "--country", target.code];
}

export function resolveChange(request: Change, current: Snapshot): Operation | undefined {
  if (request.kind === "toggle") {
    if (current.state === "Connected") return { kind: "disconnect" };
    if (current.state === "Disconnected") return { kind: "connect", destination: { secureCore: false } };
    return;
  }
  if (request.kind !== "reconnect") return request;
  const { server, country, city, secureCore, entry, session, state } = current;
  if (
    (state !== "Connected" && state !== "Dropped") ||
    !server ||
    !serverName.test(server) ||
    !country ||
    !session ||
    secureCore === undefined ||
    current.available === false ||
    current.free === true
  )
    return;
  if (secureCore && (!entry || !city)) return;
  const destination =
    secureCore && entry
      ? { server, country, city, secureCore: true as const, entry }
      : { server, country, city, secureCore: false as const };
  return { kind: "reconnect", destination, previous: session };
}

function verify(change: Operation, current: Snapshot) {
  if (change.kind === "disconnect") return current.state === "Disconnected" ? "confirmed" : "pending";
  if (current.state !== "Connected") return "pending";
  if (!current.server || !current.country || current.secureCore === undefined) return "unverified";
  if (change.kind === "select" && change.destination.secureCore && !current.city) return "unverified";
  for (const field of ["secureCore", "country", "city", "server", "entry"] as const) {
    const expected = change.destination[field];
    if (expected === undefined) continue;
    if (current[field] === undefined) return "unverified";
    if (current[field] !== expected) return "mismatch";
  }
  if (change.kind === "select" && change.destination.secureCore && !current.session) return "unverified";
  if (change.kind === "reconnect" && (!current.session || current.session === change.previous)) return "unverified";
  return "confirmed";
}

// A surviving old tunnel or a different session on the next read is not an arrival.
export function confirmedArrival(verified: Report["status"], current: Report["status"]) {
  return (
    verified?.state === "Connected" &&
    current?.state === "Connected" &&
    (["session", "server", "country", "city", "secureCore", "entry"] as const).every(
      (field) => verified[field] === current[field],
    )
  );
}

// All connection commands must share this directory. A process interrupted
// before cleanup leaves a marker for manual review, never an automatic retry.
export async function withChangeLock<T>(
  supportPath: string,
  work: (fd: number) => Promise<T>,
): Promise<T | "busy" | "unverified"> {
  const path = join(supportPath, "connection-change.lock");
  let lock;
  try {
    await mkdir(supportPath, { recursive: true });
    lock = await open(path, "wx", 0o600);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EEXIST" ? "busy" : "unverified";
  }

  let owned;
  try {
    owned = await lock.stat();
    return await work(lock.fd);
  } catch {
    return "unverified";
  } finally {
    // Only unlink the inode we created; never remove a replacement lock owned by another operation.
    if (owned) {
      try {
        const current = await lstat(path);
        if (current.dev === owned.dev && current.ino === owned.ino) await unlink(path);
      } catch {
        // Leave cleanup intact if the marker is already gone or unreadable.
      }
    }
    await lock.close().catch(() => undefined);
  }
}

// Views stop waiting for the CLI after this long. The CLI is never killed, and the lock stays until it exits.
export const patienceMs = 120_000;

const readbackDelays = [150, 300, 600, 1000] as const;

export async function guardedChange(
  supportPath: string,
  request: Change,
  read: () => Promise<Report>,
  apply: (before: Report, change: Operation, lockFD: number) => Promise<void | "review" | "changed" | "unavailable">,
  confirmed?: (after: Report) => Promise<void | "dns" | "repair">,
  hooks?: {
    afterFailure?: (before: Report, after: Report) => Promise<void | "dns" | "repair">;
    onUnchanged?: (before: Report, change: Operation) => Promise<void | "dns" | "repair">;
  },
) {
  return withChangeLock(supportPath, async (fd) => {
    const before = await read();
    const { status: initial, officialApp } = before;
    if (!initial?.state || initial.state === "Connecting") return "unverified";
    const change = resolveChange(request, initial);
    if (!change) return "blocked";
    if (change.kind !== "disconnect" && (officialApp !== false || initial.helper !== "present")) return "blocked";
    if (change.kind === "select") {
      if (initial.state === "Dropped") return "blocked";
      if (change.destination.secureCore && initial.state === "Connected" && !initial.session) return "unverified";
      if (initial.state === "Connected" && verify(change, initial) === "confirmed") return "unchanged";
    }
    if (change.kind === "connect" && initial.state !== "Disconnected") return "blocked";
    if (change.kind === "disconnect" && initial.state === "Disconnected") {
      const extra = await hooks?.onUnchanged?.(before, change);
      if (extra === "repair") return "unchanged-repair";
      if (extra === "dns") return "unchanged-dns";
      return "unchanged";
    }

    // Only passive reads have deadlines. Do not abort an in-flight network change.
    let failed = false;
    try {
      const stop = await apply(before, change, fd);
      if (stop) return stop;
    } catch {
      failed = true;
    }
    if (failed) {
      const after = await read();
      const extra = await hooks?.afterFailure?.(before, after);
      if (extra === "repair") return "failed-repair";
      if (extra === "dns") return "failed-dns";
      return "unverified";
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const after = await read();
      const current = after.status;
      if (!current?.state) return "unverified";
      const result = verify(change, current);
      if (
        result === "confirmed" &&
        change.kind === "select" &&
        change.destination.secureCore &&
        initial.state === "Connected" &&
        current.session === initial.session
      )
        return "unverified";
      if (result === "confirmed") return (await confirmed?.(after)) ?? result;
      if (result !== "pending") return result;
      if (attempt < readbackDelays.length) await pause(readbackDelays[attempt]);
    }
    return "unverified";
  });
}

const run = promisify(execFile);

// Match only recognized diagnostics. Never forward CLI text to Raycast.
const diagnostics = [
  [/NetShield feature is not available on your current subscription plan/i, "NetShield needs a paid plan."],
  [/keychain is locked/i, "Unlock your login Keychain.", "keychain"],
  [/session (?:has )?expired/i, "VPN session expired. Sign in again.", "expired"],
  [/authentication required|please sign in|log in required/i, "Sign in again with the CLI.", "signin"],
  [/not available on the free plan|requires a paid plan/i, "Choosing a server needs a paid plan."],
  [
    /invalid server id|no servers found|no servers available|server (?:is )?(?:not reachable|unavailable)/i,
    "That server is unavailable.",
  ],
  [/network connectivity issues|connection timed out|proton api is not reachable/i, "Network connectivity issue."],
  [
    /permission denied|operation not permitted|one-time setup|password is required/i,
    "Review the helper permissions.",
    "permissions",
  ],
  [/2fa required/i, "Traffic may be blocked. Sign in via Terminal.", "signin"],
] as const;

export class ClientFailure extends Error {
  hint?: SetupHint;
  constructor(message: string, hint?: SetupHint) {
    super(message);
    this.hint = hint;
  }
}

const netShieldValues = ["off", "malware-only", "malware-ads-trackers", "malware-ads-trackers-adult"] as const;

// Why NetShield can’t be changed right now, as a title and what to do about it.
export function netShieldIssue(report: Report): { title: string; text: string } | undefined {
  const { status, officialApp, executable } = report;
  if (report.pending)
    return {
      title: "VPN Change Pending",
      text: "Wait for the CLI to finish, then refresh. If the warning remains, open **Connection Status** and choose **Review Interrupted Change**.",
    };
  if (!status?.state || !executable || status.helper !== "present")
    return report.error
      ? { title: "NetShield Not Checked", text: report.error }
      : { title: "Finish Setup", text: "Open **Set up Proton VPN** to check sign-in and the CLI helper." };
  if (officialApp !== false)
    return officialApp
      ? {
          title: "Official App Running",
          text: "The official app has its own connection and NetShield setting. Quit it, then refresh to change the CLI’s setting.",
        }
      : {
          title: "Official App Not Checked",
          text: "Raycast couldn’t tell whether the official app is running. Quit it if it’s open, then refresh.",
        };
  if (status.state === "Connecting")
    return { title: "Connection in Progress", text: "Wait for the connection to finish, then refresh." };
  if (status.state === "Dropped")
    return {
      title: "Connection Dropped",
      text: "Open **Connection Status** and disconnect or reconnect before changing NetShield.",
    };
  if (
    status.state === "Connected" &&
    (!status.session ||
      !status.server ||
      !status.country ||
      status.secureCore === undefined ||
      (status.secureCore && !status.entry))
  )
    return {
      title: "Route Not Verified",
      text: "Raycast needs to verify the active session and route before changing NetShield. Check **Connection Status**, then refresh.",
    };
  if (status.free)
    return {
      title: "Paid Plan Needed",
      text: "The CLI’s saved plan is Free. NetShield requires a paid plan. If you’ve upgraded, check your plan in the CLI, then refresh.",
    };
  if (status.customDNS)
    return {
      title: "Custom DNS Is On",
      text: "NetShield requires Proton DNS. Turn off custom DNS in the CLI, then refresh.",
    };
  if (status.customDNS === undefined || (!status.netshieldUnset && netShieldValues[status.level ?? -1] === undefined))
    return {
      title: "Settings Not Verified",
      text: "Raycast couldn’t read the NetShield level or DNS setting. Check the CLI installation, then refresh.",
    };
}

function sameContext(displayed: Report, fresh: Report) {
  return (
    displayed.executable === fresh.executable &&
    (["state", "session", "server", "country", "city", "secureCore", "entry", "customDNS", "free"] as const).every(
      (field) => displayed.status?.[field] === fresh.status?.[field],
    )
  );
}

// The locked readback and the refreshed list must agree before we announce a save.
export function confirmedNetShield(before: Report, after: Report, level: number) {
  return after.status?.level === level && !netShieldIssue(after) && sameContext(before, after);
}

export async function setNetShield(supportPath: string, displayed: Report, level: number, read: () => Promise<Report>) {
  const value = netShieldValues[level];
  if (!Number.isInteger(level) || !value || netShieldIssue(displayed)) return "blocked";
  return withChangeLock(supportPath, async (fd) => {
    const before = await read();
    if (
      !before.executable ||
      netShieldIssue(before) ||
      !sameContext(displayed, before) ||
      before.status?.level !== displayed.status?.level
    )
      return "changed";
    if (before.status?.level === level) return "unchanged";

    // The CLI can persist the setting before applying it to a live tunnel.
    // Always read back, even on failure. Never repeat the write.
    let failure: ClientFailure | undefined;
    try {
      await runCommand(before.executable, ["set", "netshield", value], fd);
    } catch (error) {
      failure = error instanceof ClientFailure ? error : new ClientFailure("The CLI could not change NetShield.");
    }
    const after = await read();
    if (failure) {
      const saved = after.status?.level === level && after.executable === before.executable;
      const contextChanged = !sameContext(before, after) || !!netShieldIssue(after);
      return { failure: failure.message, hint: failure.hint, saved, contextChanged };
    }
    return confirmedNetShield(before, after, level) ? "confirmed" : "unverified";
  });
}

const generic = "The CLI command failed.";

export async function runClient(
  executable: string,
  kind: Operation["kind"],
  target?: string | Selection,
  lockFD?: number,
) {
  let args: string[];
  if (kind === "select" && typeof target === "object") args = selectionArgs(target);
  else if (kind === "reconnect" && typeof target === "string" && serverName.test(target))
    args = target.includes("-FREE#") ? ["connect", target] : [target];
  else if (kind === "connect" || kind === "disconnect") args = [kind === "connect" ? "fastest" : "off"];
  else throw new ClientFailure(generic);
  return runCommand(executable, args, lockFD);
}

function runCommand(executable: string, args: string[], lockFD?: number) {
  return new Promise<void>((resolve, reject) => {
    // The CLI inherits an open handle to the marker. If Raycast exits first,
    // recovery can still detect the running CLI. stdin is never interactive.
    const child = spawn(executable, args, {
      cwd: homedir(),
      stdio: ["ignore", "pipe", "pipe", lockFD ?? "ignore"],
      env: {
        HOME: homedir(),
        TMPDIR: tmpdir(),
        PATH: "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin",
        LANG: "en_US.UTF-8",
        PYTHONNOUSERSITE: "1",
        PYTHONDONTWRITEBYTECODE: "1",
      },
    });
    let diagnostic: (typeof diagnostics)[number] | undefined;
    const scan = (stream: NodeJS.ReadableStream | null) => {
      let tail = "";
      stream?.setEncoding("utf8").on("data", (chunk: string) => {
        const message = tail + chunk;
        diagnostic ??= diagnostics.find(([pattern]) => pattern.test(message));
        tail = message.slice(-64);
      });
    };
    scan(child.stdout);
    scan(child.stderr);
    child.once("error", (error: NodeJS.ErrnoException) =>
      reject(
        new ClientFailure(
          error.code === "EACCES" || error.code === "EPERM" ? "Check Raycast’s CLI permissions." : generic,
          error.code === "EACCES" || error.code === "EPERM" ? "permissions" : undefined,
        ),
      ),
    );
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(new ClientFailure(diagnostic?.[1] ?? generic, diagnostic?.[2])),
    );
  });
}

async function noOpenHandles(filePath: string) {
  try {
    await run("/usr/sbin/lsof", ["-nP", "-t", filePath], { timeout: 5000 });
    return false;
  } catch (error) {
    const failure = error as { code?: number; stderr?: string; stdout?: string };
    return failure.code === 1 && !failure.stderr && !failure.stdout;
  }
}

async function hasLiveClientOperation() {
  const pattern =
    "[/]protonvpn (off|fastest|connect|disconnect|set|[A-Z]{2}(-[A-Z]{2}|-FREE)?#[0-9]+)( |$)|[/]proton-vpn-cli-macos-helper( |$)|[/]wg-quick( |$)";
  try {
    await run("/usr/bin/pgrep", ["-f", pattern], { timeout: 5000 });
    return true;
  } catch (error) {
    const failure = error as { code?: number; stderr?: string; stdout?: string };
    // Only exit code 1 with empty output proves no matching process was found.
    return !(failure.code === 1 && !failure.stderr && !failure.stdout);
  }
}

async function acquireReviewLock(reviewPath: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(reviewPath, "wx", 0o600);
      return { handle, stat: await handle.stat() };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || attempt === 1) return undefined;
      try {
        const stale = await lstat(reviewPath);
        if (!stale.isFile() || stale.uid !== process.getuid?.() || !(await noOpenHandles(reviewPath))) return undefined;
        const current = await lstat(reviewPath);
        if (current.dev !== stale.dev || current.ino !== stale.ino) return undefined;
        await unlink(reviewPath);
      } catch {
        return undefined;
      }
    }
  }
}

// Recovery is user-initiated. Never infer that an old marker is abandoned from its age.
export async function clearInterruptedChange(
  supportPath: string,
  read: () => Promise<Report>,
  activeProcessCheck = hasLiveClientOperation,
) {
  const path = join(supportPath, "connection-change.lock");
  const reviewPath = path + ".review";
  const reviewLock = await acquireReviewLock(reviewPath);
  if (!reviewLock) return false;

  try {
    const original = await lstat(path);
    if (!original.isFile() || original.uid !== process.getuid?.() || original.size !== 0) return false;
    const { status } = await read();
    if (!status?.state || status.state === "Connecting") return false;
    const [closed, active] = await Promise.all([noOpenHandles(path), activeProcessCheck()]);
    if (!closed || active) return false;
    const current = await lstat(path);
    if (original.dev !== current.dev || original.ino !== current.ino) return false;
    await unlink(path);
    return true;
  } catch {
    return false;
  } finally {
    try {
      const current = await lstat(reviewPath);
      if (current.dev === reviewLock.stat.dev && current.ino === reviewLock.stat.ino) await unlink(reviewPath);
    } catch {
      // Ignore already-removed review lock.
    }
    await reviewLock.handle.close().catch(() => undefined);
  }
}
