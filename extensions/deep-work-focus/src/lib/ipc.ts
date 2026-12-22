import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isHealthFresh, isSessionActive, isTerminalPhase } from "./clock.ts";
import type { Ack, Health, Op, Plan, RequestV1, State } from "./types.ts";
import { isValidUUID, validateAck, validateHealth, validateState } from "./validate.ts";

const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

export const REQUEST_TTL_MS = 5_000;
export const POLL_INTERVAL_MS = 50;
export const POLL_TIMEOUT_MS = 5_000;

export function ensurePrivateDir(dirPath: string): void {
  try {
    const st = fs.lstatSync(dirPath);
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing symlink directory: ${dirPath}`);
    }
    if (!st.isDirectory()) {
      throw new Error(`Expected directory at ${dirPath}`);
    }
    fs.chmodSync(dirPath, 0o700);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
      fs.chmodSync(dirPath, 0o700);
      return;
    }
    throw err;
  }
}

export function readFileNoFollow(filePath: string): string | null {
  let fd: number;
  try {
    fd = fs.openSync(filePath, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | O_NOFOLLOW);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw err;
  }
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) {
      throw new Error(`Not a regular file: ${filePath}`);
    }
    return fs.readFileSync(fd, "utf8");
  } finally {
    fs.closeSync(fd);
  }
}

export function writeAtomicPrivate(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  ensurePrivateDir(dir);
  const base = path.basename(filePath);
  const tempPath = path.join(dir, `.${base}.tmp.${randomUUID()}`);
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | O_NOFOLLOW;
  const fd = fs.openSync(tempPath, flags, 0o600);
  try {
    const buf = Buffer.from(content, "utf8");
    let offset = 0;
    while (offset < buf.length) {
      const written = fs.writeSync(fd, buf, offset, buf.length - offset);
      offset += written;
    }
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore double close
    }
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function writeAtomicJson(filePath: string, value: unknown): void {
  writeAtomicPrivate(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export function supportPaths(supportPath: string) {
  return {
    root: supportPath,
    requests: path.join(supportPath, "requests"),
    replies: path.join(supportPath, "replies"),
    events: path.join(supportPath, "events"),
    claims: path.join(supportPath, "hook-claims"),
    apiCache: path.join(supportPath, "api-cache"),
    session: path.join(supportPath, "session.json"),
    health: path.join(supportPath, "health.json"),
    catalog: path.join(supportPath, "catalog.json"),
    catalogLock: path.join(supportPath, "catalog.lock"),
  };
}

export function readSessionState(supportPath: string): State | null {
  const raw = readFileNoFollow(supportPaths(supportPath).session);
  if (raw === null) return null;
  try {
    return validateState(JSON.parse(raw));
  } catch (cause) {
    throw new Error("Cannot read session.json. A session may still be active. Retry after the daemon updates it.", {
      cause,
    });
  }
}

export function readHealth(supportPath: string): Health | null {
  const raw = readFileNoFollow(supportPaths(supportPath).health);
  if (raw === null) return null;
  try {
    return validateHealth(JSON.parse(raw));
  } catch {
    return null;
  }
}

export type SessionSnapshot = {
  state: State | null;
  health: Health | null;
  active: boolean;
  healthy: boolean;
  needsRecovery: boolean;
};

export function inspectSession(supportPath: string, now: number = Date.now()): SessionSnapshot {
  const state = readSessionState(supportPath);
  const health = readHealth(supportPath);
  const active = isSessionActive(state);
  const healthy = isHealthFresh(health, state, now);
  const needsRecovery = active && !healthy;
  return { state, health, active, healthy, needsRecovery };
}

export type ControlOutcome =
  | { status: "acked"; ack: Ack }
  | { status: "timeout"; requestId: string; latestState: State | null }
  | { status: "spawn_error"; requestId: string; message: string };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function pollReply(
  supportPath: string,
  requestId: string,
  timeoutMs: number = POLL_TIMEOUT_MS,
  intervalMs: number = POLL_INTERVAL_MS,
): Promise<Ack | null> {
  if (!isValidUUID(requestId)) {
    throw new Error("Invalid requestId UUID");
  }
  const replyPath = path.join(supportPaths(supportPath).replies, `${requestId}.json`);
  const deadline = performance.now() + timeoutMs;

  while (performance.now() <= deadline) {
    const raw = readFileNoFollow(replyPath);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      const ack = validateAck(parsed);
      if (ack.requestId !== requestId) throw new Error("Mismatched daemon reply");
      return ack;
    }
    await sleep(intervalMs);
  }
  return null;
}

export function writeRequestFile(supportPath: string, req: RequestV1): string {
  if (!isValidUUID(req.requestId) || !isValidUUID(req.sessionId)) {
    throw new Error("Request and session IDs must be valid UUIDs");
  }
  const paths = supportPaths(supportPath);
  ensurePrivateDir(paths.root);
  ensurePrivateDir(paths.requests);
  ensurePrivateDir(paths.replies);
  const reqPath = path.join(paths.requests, `${req.requestId}.json`);
  writeAtomicJson(reqPath, req);
  return reqPath;
}

async function launchDaemon(
  method: "startDaemon" | "recoverDaemon",
  supportPath: string,
  id: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const bridge = await import("../daemon-bridge.ts");
    if (await bridge[method](supportPath, id)) return { ok: true };
    return { ok: false, message: "Could not launch the focus daemon." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

export async function startSession(
  supportPath: string,
  plan: Plan,
  opts?: { requestId?: string; sessionId?: string; timeoutMs?: number },
): Promise<ControlOutcome> {
  const requestId = opts?.requestId ?? randomUUID();
  const sessionId = opts?.sessionId ?? randomUUID();
  const req: RequestV1 = {
    v: 1,
    requestId,
    sessionId,
    expiresAt: Date.now() + REQUEST_TTL_MS,
    op: "start",
    plan,
  };

  writeRequestFile(supportPath, req);

  const spawned = await launchDaemon("startDaemon", supportPath, requestId);

  if (!spawned.ok) {
    return { status: "spawn_error", requestId, message: spawned.message };
  }

  const ack = await pollReply(supportPath, requestId, opts?.timeoutMs ?? POLL_TIMEOUT_MS);
  if (ack) {
    return { status: "acked", ack };
  }

  let latestState: State | null = null;
  try {
    latestState = readSessionState(supportPath);
  } catch {
    latestState = null;
  }
  return { status: "timeout", requestId, latestState };
}

export async function sendControl(
  supportPath: string,
  sessionId: string,
  op: Exclude<Op, { op: "start" }>,
  opts?: { requestId?: string; timeoutMs?: number },
): Promise<ControlOutcome> {
  const requestId = opts?.requestId ?? randomUUID();
  const req: RequestV1 = {
    ...op,
    v: 1,
    requestId,
    sessionId,
    expiresAt: Date.now() + REQUEST_TTL_MS,
  };

  writeRequestFile(supportPath, req);

  const ack = await pollReply(supportPath, requestId, opts?.timeoutMs ?? POLL_TIMEOUT_MS);
  if (ack) {
    return { status: "acked", ack };
  }

  let latestState: State | null = null;
  try {
    latestState = readSessionState(supportPath);
  } catch {
    latestState = null;
  }
  return { status: "timeout", requestId, latestState };
}

export async function recoverSession(
  supportPath: string,
  sessionId: string,
): Promise<{ ok: true; state: State | null } | { ok: false; message: string }> {
  if (!isValidUUID(sessionId)) {
    return { ok: false, message: "Invalid session ID" };
  }

  // Allow a waking daemon a heartbeat interval before trying to recover.
  let snapshot = inspectSession(supportPath);
  if (snapshot.needsRecovery && snapshot.state?.id === sessionId) {
    await sleep(2100);
    snapshot = inspectSession(supportPath);
  }
  const current = snapshot.state;
  if (snapshot.healthy || !current || current.id !== sessionId || isTerminalPhase(current.phase)) {
    return { ok: true, state: current };
  }

  const spawned = await launchDaemon("recoverDaemon", supportPath, sessionId);
  if (!spawned.ok) {
    return { ok: false, message: spawned.message };
  }

  const deadline = performance.now() + 2500;
  while (performance.now() <= deadline) {
    const snap = inspectSession(supportPath);
    if (!snap.active || snap.healthy) {
      return { ok: true, state: snap.state };
    }
    await sleep(75);
  }

  return { ok: false, message: "Recovery launched, but daemon health did not refresh in time." };
}

export function formatFailureMessage(error: string): string {
  switch (error) {
    case "busy":
      return "A focus session is already active.";
    case "stale":
      return "The session changed before your update applied. Please reload and try again.";
    case "idle":
      return "No active focus session.";
    case "expired":
      return "The request expired before the daemon could process it.";
    case "invalid":
      return "The session request was invalid.";
    case "permission":
      return "Missing macOS permissions for this operation.";
    case "unavailable":
      return "The focus daemon is unavailable.";
    default:
      return `Focus daemon returned error: ${error}`;
  }
}
