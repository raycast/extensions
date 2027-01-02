import net from "node:net";
import os from "node:os";
import path from "node:path";
import {
  LokiiRequest,
  SearchPage,
  WireResponse,
  normalizeSearchResponse,
} from "./protocol";

const DEFAULT_QUERY_TIMEOUT_MS = 3000;
const DEFAULT_PROBE_TIMEOUT_MS = 500;
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;

export type LokiiClientErrorCode =
  "NOT_RUNNING" | "TIMEOUT" | "PROTOCOL_ERROR" | "IO_ERROR" | "ABORTED";

export class LokiiClientError extends Error {
  readonly code: LokiiClientErrorCode;

  constructor(code: LokiiClientErrorCode, message: string) {
    super(message);
    this.name = "LokiiClientError";
    this.code = code;
  }
}

export interface SocketQueryOptions {
  socketPath?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function expandHomePrefix(rawPath: string, homeDir: string): string {
  if (rawPath === "~") {
    return homeDir;
  }
  if (rawPath.startsWith("~/")) {
    return path.join(homeDir, rawPath.slice(2));
  }
  return rawPath;
}

export function resolveSocketPath(
  configuredPath?: string,
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir(),
): string {
  const custom = configuredPath?.trim();
  if (custom) {
    return expandHomePrefix(custom, homeDir);
  }

  const envConfigDir = env.LOKII_CONFIG_DIR?.trim();
  if (envConfigDir) {
    return path.join(expandHomePrefix(envConfigDir, homeDir), "query.sock");
  }

  return path.join(homeDir, ".config", "lokii", "query.sock");
}

function mapSocketError(
  err: NodeJS.ErrnoException,
  resolvedSocketPath: string,
): LokiiClientError {
  if (err.code === "ENOENT" || err.code === "ECONNREFUSED") {
    return new LokiiClientError(
      "NOT_RUNNING",
      `Lokii is not listening on ${resolvedSocketPath}. Start Lokii and try again.`,
    );
  }
  return new LokiiClientError(
    "IO_ERROR",
    `Failed to communicate with Lokii: ${err.message}`,
  );
}

export async function queryLokiiSocket(
  request: LokiiRequest,
  options: SocketQueryOptions = {},
): Promise<SearchPage> {
  if (options.signal?.aborted) {
    throw new LokiiClientError("ABORTED", "Search request was aborted.");
  }

  const resolvedPath = resolveSocketPath(options.socketPath);
  const timeoutMs = options.timeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS;

  return new Promise<SearchPage>((resolve, reject) => {
    const socket = net.createConnection({ path: resolvedPath });
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      options.signal?.removeEventListener("abort", onAbort);
      socket.removeAllListeners();
    };

    const fail = (error: LokiiClientError) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      socket.destroy();
      reject(error);
    };

    const succeed = (rawLine: string) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      socket.destroy();

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawLine);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        reject(
          new LokiiClientError(
            "PROTOCOL_ERROR",
            `Invalid JSON response from Lokii: ${reason}`,
          ),
        );
        return;
      }

      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        reject(
          new LokiiClientError(
            "PROTOCOL_ERROR",
            "Malformed response payload from Lokii.",
          ),
        );
        return;
      }

      const wire = parsed as WireResponse;
      if (typeof wire.error === "string" && wire.error.length > 0) {
        reject(new LokiiClientError("PROTOCOL_ERROR", wire.error));
        return;
      }

      resolve(normalizeSearchResponse(wire));
    };

    const onAbort = () => {
      fail(new LokiiClientError("ABORTED", "Search request was aborted."));
    };

    options.signal?.addEventListener("abort", onAbort, { once: true });

    socket.setTimeout(timeoutMs, () => {
      fail(
        new LokiiClientError(
          "TIMEOUT",
          `Lokii query timed out after ${timeoutMs}ms.`,
        ),
      );
    });

    socket.on("connect", () => {
      try {
        socket.write(`${JSON.stringify(request)}\n`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        fail(
          new LokiiClientError(
            "IO_ERROR",
            `Failed to send query to Lokii: ${message}`,
          ),
        );
      }
    });

    socket.on("data", (chunk: Buffer) => {
      const newlineIndex = chunk.indexOf(0x0a);
      if (newlineIndex >= 0) {
        const slice = chunk.subarray(0, newlineIndex);
        if (totalBytes + slice.length > MAX_RESPONSE_BYTES) {
          fail(
            new LokiiClientError(
              "PROTOCOL_ERROR",
              "Lokii response exceeded size limit.",
            ),
          );
          return;
        }
        chunks.push(slice);
        totalBytes += slice.length;
        const line = Buffer.concat(chunks, totalBytes).toString("utf8").trim();
        if (line.length === 0) {
          fail(
            new LokiiClientError(
              "PROTOCOL_ERROR",
              "Lokii returned an empty response.",
            ),
          );
          return;
        }
        succeed(line);
        return;
      }

      if (totalBytes + chunk.length > MAX_RESPONSE_BYTES) {
        fail(
          new LokiiClientError(
            "PROTOCOL_ERROR",
            "Lokii response exceeded size limit.",
          ),
        );
        return;
      }
      chunks.push(chunk);
      totalBytes += chunk.length;
    });

    socket.on("end", () => {
      if (settled) {
        return;
      }
      const line = Buffer.concat(chunks, totalBytes).toString("utf8").trim();
      if (line.length === 0) {
        fail(
          new LokiiClientError(
            "PROTOCOL_ERROR",
            "Lokii closed the connection without a response.",
          ),
        );
        return;
      }
      succeed(line);
    });

    socket.on("error", (err: NodeJS.ErrnoException) => {
      fail(mapSocketError(err, resolvedPath));
    });
  });
}

export async function probeLokiiSocket(
  options: SocketQueryOptions = {},
): Promise<boolean> {
  if (options.signal?.aborted) {
    return false;
  }

  const resolvedPath = resolveSocketPath(options.socketPath);
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;

  return new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ path: resolvedPath });
    let settled = false;

    const finish = (reachable: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      options.signal?.removeEventListener("abort", onAbort);
      socket.removeAllListeners();
      socket.destroy();
      resolve(reachable);
    };

    const onAbort = () => finish(false);
    options.signal?.addEventListener("abort", onAbort, { once: true });

    socket.setTimeout(timeoutMs, () => finish(false));
    socket.on("connect", () => finish(true));
    socket.on("error", () => finish(false));
  });
}
