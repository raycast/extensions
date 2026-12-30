import { environment } from "@raycast/api";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Darwin's stable open(2) flag is not exposed by Node's fs.constants.
// https://github.com/apple-oss-distributions/xnu/blob/main/bsd/sys/fcntl.h
const O_EXLOCK = 0x00000020;
const WAIT_MS = 30_000;

type Release = () => Promise<void>;

export class SessionLockTimeoutError extends Error {
  constructor() {
    super("Another Reassign command is still updating the session. Try again.");
    this.name = "SessionLockTimeoutError";
  }
}

/** Hold the kernel lock until every awaited credential operation has settled. */
export async function withSessionLock<T>(action: () => Promise<T>): Promise<T> {
  // Each lock is platform-specific. Never silently run the action unlocked.
  let release: Release;
  if (process.platform === "darwin") release = await lockFile();
  else if (process.platform === "win32") release = await lockPipe();
  else throw new Error("Reassign session locking requires macOS or Windows");

  try {
    return await action();
  } finally {
    await release();
  }
}

// Nonblocking acquisition keeps Node's filesystem workers free for the owner.
// Only waiters time out: a live owner's lock never expires on sleep or a slow
// Raycast setTokens/removeTokens/LocalStorage write, none of which is abortable.
async function acquire(attempt: () => Promise<Release | undefined>): Promise<Release> {
  const deadline = performance.now() + WAIT_MS;
  for (;;) {
    const release = await attempt();
    if (release) return release;
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw new SessionLockTimeoutError();
    await delay(Math.min(100, remaining));
  }
}

async function lockFile(): Promise<Release> {
  await mkdir(environment.supportPath, { recursive: true });
  const path = join(environment.supportPath, "oauth-session");
  const flags = constants.O_CREAT | constants.O_RDWR | constants.O_NONBLOCK | constants.O_NOFOLLOW | O_EXLOCK;
  return acquire(async () => {
    try {
      const handle = await open(path, flags, 0o600);
      // Keep the file: unlinking would let another process lock a different inode.
      // Closing (or process exit) releases ownership; timestamps never do.
      return () => handle.close();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EAGAIN" && code !== "EWOULDBLOCK") throw error;
      return undefined;
    }
  });
}

// Windows has no O_EXLOCK or flock. Only one process can own a pipe name, and
// the OS removes the name when the owner closes it or exits.
async function lockPipe(): Promise<Release> {
  // Pipe names are machine-wide. The support path holds the user profile path.
  // Windows paths ignore case, so one folder must give one name.
  const hash = createHash("sha256").update(environment.supportPath.toLowerCase()).digest("hex").slice(0, 32);
  const name = `\\\\.\\pipe\\reassign-oauth-session-${hash}`;
  return acquire(async () => {
    // A connected client delays the close callback, so do not keep clients.
    const server = createServer((socket) => socket.destroy());
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(name, () => {
          server.off("error", reject);
          resolve();
        });
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
      return undefined;
    }
    // An accept error does not release the pipe, and any local process can cause
    // one. Ignore it, but keep a listener so that it does not stop the process.
    server.on("error", () => undefined);
    return () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
  });
}
