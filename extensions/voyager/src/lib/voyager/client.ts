import * as net from "node:net";
import { randomUUID } from "node:crypto";
import { decodeResponse, encodeRequest, MAX_RESPONSE_BYTES } from "./protocol.ts";
import type { Envelope, RequestParams, RequestType } from "./protocol.ts";

export const RESPONSE_TIMEOUT_MS = 25_000;

export type ClientResult =
  | { kind: "response"; envelope: Envelope }
  /** The socket file is missing or the connection was refused: the app is not running or not serving. */
  | { kind: "no_socket" }
  | { kind: "timeout" }
  | { kind: "oversize" }
  | { kind: "malformed" }
  | { kind: "io_error" };

export type ClientOptions = {
  timeoutMs?: number;
  maxResponseBytes?: number;
  requestId?: string;
};

const NO_SOCKET_CODES = new Set(["ENOENT", "ECONNREFUSED", "ENOTDIR"]);

/** Opens one connection per request and reads one response line. Raw error strings never leave this module. */
export function sendRequest(
  socketPath: string,
  type: RequestType,
  params: RequestParams = {},
  options: ClientOptions = {},
): Promise<ClientResult> {
  const timeoutMs = options.timeoutMs ?? RESPONSE_TIMEOUT_MS;
  const maxBytes = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;
  const requestId = options.requestId ?? randomUUID();

  return new Promise<ClientResult>((resolve) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let settled = false;
    const socket = net.createConnection(socketPath);

    const finish = (result: ClientResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ kind: "timeout" }), timeoutMs);

    socket.on("connect", () => {
      socket.write(encodeRequest(type, requestId, params));
    });

    socket.on("data", (chunk: Buffer) => {
      const newline = chunk.indexOf(0x0a);
      const lineBytes = received + (newline === -1 ? chunk.length : newline);
      if (lineBytes > maxBytes) {
        finish({ kind: "oversize" });
        return;
      }
      if (newline === -1) {
        chunks.push(chunk);
        received += chunk.length;
        return;
      }
      chunks.push(chunk.subarray(0, newline));
      const decoded = decodeResponse(Buffer.concat(chunks).toString("utf8"));
      if (!decoded.ok || decoded.envelope.requestId !== requestId) {
        finish({ kind: "malformed" });
        return;
      }
      finish({ kind: "response", envelope: decoded.envelope });
    });

    socket.on("end", () => finish(received > 0 ? { kind: "malformed" } : { kind: "io_error" }));
    socket.on("close", () => finish({ kind: "io_error" }));
    socket.on("error", (error: NodeJS.ErrnoException) => {
      finish(
        error.code !== undefined && NO_SOCKET_CODES.has(error.code) ? { kind: "no_socket" } : { kind: "io_error" },
      );
    });
  });
}
