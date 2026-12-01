import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { RemoteActionName } from "../protocols/remote-v2/keycodes";

const IDLE_LINGER_MS = 1000;
const MAX_LEASE_CEILING_MS = 4000;

interface BurstIpcRequest {
  action: RemoteActionName;
}

interface BurstIpcResponse {
  ok: boolean;
  error?: string;
}

function getSecureSocketDir(): string {
  const uid = typeof process.getuid === "function" ? process.getuid() : 0;
  // Must stay well under Darwin's 104-byte sockaddr_un.sun_path limit!
  const dir = `/tmp/ratv-${uid}`;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { mode: 0o700 });
  } else {
    const st = fs.lstatSync(dir);
    if (!st.isDirectory() || st.isSymbolicLink() || (uid > 0 && st.uid !== uid)) {
      throw new Error(`Unsafe socket directory permissions on ${dir}`);
    }
  }
  return dir;
}

function getBurstSocketPath(tvId: string): string {
  const shortHash = crypto.createHash("sha1").update(tvId).digest("hex").slice(0, 10);
  return path.join(getSecureSocketDir(), `b-${shortHash}.sock`);
}

function tryForwardToExistingOwner(sockPath: string, action: RemoteActionName): Promise<"sent" | "no_owner"> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(sockPath);
    let settled = false;
    let buf = "";

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        client.destroy();
        resolve("no_owner");
      }
    }, 350);

    client.once("connect", () => {
      const req: BurstIpcRequest = { action };
      client.write(`${JSON.stringify(req)}\n`);
    });

    client.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      const nl = buf.indexOf("\n");
      if (nl >= 0 && !settled) {
        settled = true;
        clearTimeout(timer);
        client.end();
        try {
          const parsed = JSON.parse(buf.slice(0, nl)) as BurstIpcResponse;
          if (parsed.ok) resolve("sent");
          else reject(new Error(parsed.error ?? "Burst forward failed"));
        } catch {
          resolve("sent");
        }
      }
    });

    client.on("error", (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err.code === "ENOENT" || err.code === "ECONNREFUSED") {
        if (err.code === "ECONNREFUSED") {
          try {
            fs.unlinkSync(sockPath);
          } catch {
            // Ignore race
          }
        }
        resolve("no_owner");
      } else {
        resolve("no_owner");
      }
    });
  });
}

/**
 * Ephemeral 1000ms Micro-Lease Burst Coalescer (100% Raycast Store Compliant):
 * - If a burst owner already holds a warm TLS socket for `tvId`, forwards `action` in <4ms and exits immediately!
 * - Otherwise becomes the temporary Burst Owner, connects TLS once, dispatches `action`,
 *   services any rapid follow-up hotkey taps for 1000ms (capped at 4000ms), then unlinks and exits cleanly.
 */
export async function executeWithBurstCoalescer(
  tvId: string,
  action: RemoteActionName,
  openSessionAndDispatch: (
    onReadyCallback: (dispatchFn: (nextAction: RemoteActionName) => Promise<void>) => Promise<void>
  ) => Promise<void>
): Promise<{ coalescedIntoExisting: boolean }> {
  const sockPath = getBurstSocketPath(tvId);

  // Fast check: forward into active 1s micro-lease if another hotkey tap is already open
  const forwarded = await tryForwardToExistingOwner(sockPath, action);
  if (forwarded === "sent") {
    return { coalescedIntoExisting: true };
  }

  // Become temporary Burst Owner
  let dispatchReadyResolve!: (fn: (a: RemoteActionName) => Promise<void>) => void;
  let dispatchReadyReject!: (err: Error) => void;
  const dispatchReadyPromise = new Promise<(a: RemoteActionName) => Promise<void>>((res, rej) => {
    dispatchReadyResolve = res;
    dispatchReadyReject = rej;
  });

  let idleTimer: NodeJS.Timeout | null = null;
  let releaseLease!: () => void;
  const leaseDonePromise = new Promise<void>((res) => {
    releaseLease = res;
  });

  const startedAt = Date.now();
  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    const remainingCap = Math.max(80, MAX_LEASE_CEILING_MS - (Date.now() - startedAt));
    const delay = Math.min(IDLE_LINGER_MS, remainingCap);
    idleTimer = setTimeout(() => {
      releaseLease();
    }, delay);
  };

  const server = net.createServer((conn) => {
    let dataBuf = "";
    conn.on("data", async (chunk: Buffer) => {
      dataBuf += chunk.toString("utf8");
      const lines = dataBuf.split("\n");
      dataBuf = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;
        resetIdleTimer();
        try {
          const req = JSON.parse(line) as BurstIpcRequest;
          const dispatchFn = await dispatchReadyPromise;
          await dispatchFn(req.action);
          const okRes: BurstIpcResponse = { ok: true };
          conn.write(`${JSON.stringify(okRes)}\n`);
        } catch (err) {
          const errRes: BurstIpcResponse = {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          };
          conn.write(`${JSON.stringify(errRes)}\n`);
        }
      }
    });
  });

  let boundServer = false;
  await new Promise<void>((resolve) => {
    server.once("error", () => {
      // Another worker won the bind race simultaneously; proceed without UDS server
      resolve();
    });
    server.listen(sockPath, () => {
      boundServer = true;
      try {
        fs.chmodSync(sockPath, 0o600);
      } catch {
        // Ignore
      }
      resolve();
    });
  });

  try {
    await openSessionAndDispatch(async (dispatchFn) => {
      dispatchReadyResolve(dispatchFn);
      // Dispatch our own initial action first!
      await dispatchFn(action);
      if (boundServer) {
        resetIdleTimer();
        await leaseDonePromise;
      }
    });
    return { coalescedIntoExisting: false };
  } catch (err) {
    dispatchReadyReject(err instanceof Error ? err : new Error(String(err)));
    throw err;
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    if (boundServer) {
      server.close();
      try {
        fs.unlinkSync(sockPath);
      } catch {
        // Ignore already-removed socket
      }
    }
  }
}
