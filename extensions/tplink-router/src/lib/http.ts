import { Cache } from "@raycast/api";
import http from "node:http";
import https from "node:https";
import type { Socket } from "node:net";
import tls from "node:tls";

export interface HttpResponse {
  status: number;
  text: string;
  setCookie: string[];
  buffer: Buffer;
  headers: Record<string, string | string[] | undefined>;
}

// Reuse TCP connections between requests; the router answers much faster on a warm connection.
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 4, timeout: 30000 });

// Routers serve HTTPS with a self-signed certificate that no CA can vouch for, so the extension trusts the
// certificate it first sees for an address and refuses a different one later (trust on first use).
const pins = new Cache({ namespace: "tls-pins" });
export const CERTIFICATE_CHANGED = "The router's HTTPS certificate changed since the extension first connected to it";

/** Forgets the trusted certificate of an address, after the user confirms the router was reset or replaced. */
export function forgetCertificate(host: string) {
  pins.remove(host);
}

function pinnedConnection(host: string) {
  return (options: tls.ConnectionOptions, callback: (error: Error | null, socket?: Socket) => void) => {
    let settled = false;
    const finish = (error: Error | null, socket?: Socket) => {
      if (settled) return;
      settled = true;
      callback(error, socket);
    };
    const socket = tls.connect({ ...options, rejectUnauthorized: false });
    socket.once("secureConnect", () => {
      // Checked before any request (and so the password) is sent over this connection.
      const fingerprint = socket.getPeerCertificate().fingerprint256;
      const pinned = pins.get(host);
      if (pinned && pinned !== fingerprint) {
        socket.destroy();
        finish(new Error(`${CERTIFICATE_CHANGED}.`));
        return;
      }
      if (!pinned && fingerprint) pins.set(host, fingerprint);
      finish(null, socket);
    });
    socket.once("error", (error) => finish(error));
    // Returning nothing makes node wait for the callback, i.e. for the certificate check.
    return undefined as unknown as Socket;
  };
}

/** Minimal POST helper on node:http(s); HTTPS connections are checked against the trusted certificate. */
export function post(url: string, body: string | Buffer, headers: Record<string, string>, timeoutMs: number) {
  return new Promise<HttpResponse>((resolve, reject) => {
    const target = new URL(url);
    const secure = target.protocol === "https:";
    const transport = secure ? https : http;
    const request = transport.request(
      target,
      {
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(body).toString() },
        timeout: timeoutMs,
        ...(secure ? { createConnection: pinnedConnection(target.host) as never } : { agent: httpAgent }),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const buffer = Buffer.concat(chunks);
          resolve({
            status: response.statusCode ?? 0,
            text: buffer.toString("utf8"),
            setCookie: response.headers["set-cookie"] ?? [],
            buffer,
            headers: response.headers,
          });
        });
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new Error(`The router at ${target.host} didn't answer in time.`)));
    request.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED" || error.code === "EHOSTUNREACH" || error.code === "ENOTFOUND") {
        reject(
          Object.assign(new Error(`Can't reach the router at ${target.host}. Check the Router Address preference.`), {
            code: error.code,
          }),
        );
      } else {
        reject(error);
      }
    });
    request.end(body);
  });
}
