import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { Server, Socket, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A fresh folder and a socket path inside it. */
export function makeSocketPath(): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "pt-"));
  return { path: join(dir, "peaktock.sock"), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export type FakePeakTock = {
  /** Every request line received, in order. */
  requests: string[];
  /** Connections accepted so far. */
  connectionCount: () => number;
  close: () => Promise<void>;
};

/**
 * A fake PeakTock on a Unix socket. For each connection, `respond` gets the
 * first request line and the socket. It can reply, stay silent or close.
 */
export async function startFakePeakTock(
  path: string,
  respond: (request: string, socket: Socket) => void,
): Promise<FakePeakTock> {
  const requests: string[] = [];
  const sockets = new Set<Socket>();
  let connections = 0;
  const server: Server = createServer((socket) => {
    connections++;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      const line = buffer.slice(0, newline);
      buffer = "";
      requests.push(line);
      respond(line, socket);
    });
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));
  return {
    requests,
    connectionCount: () => connections,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

/** Leaves a socket node that nothing listens on, as a PeakTock crash would. */
export function leaveStaleSocket(path: string): void {
  const script = `require("node:net").createServer().listen(${JSON.stringify(path)}, () => process.kill(process.pid, "SIGKILL"))`;
  spawnSync(process.execPath, ["-e", script]);
}

export type SharingPeakTockOptions = {
  /** The stats line sent to `today` while sharing is on. */
  stats: string;
  /** Delay before the stats reply. */
  statsDelayMs?: number;
  /** `confirm` like PeakTock, or a Disconnect that PeakTock never confirms. */
  disconnect?: "confirm" | "silent" | "error";
  /**
   * Sends a delayed stats reply even if sharing was turned off meanwhile,
   * which PeakTock never does. Proves the card drops late replies on its own.
   */
  lateStatsAfterDisconnect?: boolean;
};

export type SharingPeakTock = FakePeakTock & {
  /** In memory only, off at every start, as in PeakTock. */
  isSharing: () => boolean;
  /** Stats lines written to a socket the client still had open. */
  statsSent: () => number;
  options: SharingPeakTockOptions;
};

/** A fake PeakTock that owns the sharing decision in memory, like `RaycastStatsServer`. */
export async function startSharingPeakTock(path: string, options: SharingPeakTockOptions): Promise<SharingPeakTock> {
  let sharing = false;
  let statsSent = 0;
  const reply = (socket: Socket, line: string) => {
    if (!socket.destroyed && socket.writable) socket.end(`${line}\n`);
  };
  const fake = await startFakePeakTock(path, (request, socket) => {
    const { v, op } = JSON.parse(request) as { v: unknown; op: string };
    // Like PeakTock: the version is checked before any operation runs.
    if (v !== 2) {
      reply(socket, '{"error":"unsupportedVersion","v":2}');
    } else if (op === "connect") {
      sharing = true;
      reply(socket, '{"sharing":"on","v":2}');
    } else if (op === "disconnect") {
      const mode = options.disconnect ?? "confirm";
      if (mode === "confirm") {
        sharing = false;
        reply(socket, '{"sharing":"off","v":2}');
      } else if (mode === "error") {
        reply(socket, '{"error":"busy","v":2}');
      }
    } else if (!sharing) {
      reply(socket, '{"error":"notConnected","v":2}');
    } else {
      const send = () => {
        if (!sharing && !options.lateStatsAfterDisconnect) return reply(socket, '{"error":"notConnected","v":2}');
        if (!socket.destroyed && socket.writable) statsSent++;
        reply(socket, options.stats);
      };
      if (options.statsDelayMs) setTimeout(send, options.statsDelayMs);
      else send();
    }
  });
  return { ...fake, isSharing: () => sharing, statsSent: () => statsSent, options };
}
