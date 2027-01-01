// The extension's one network seam. Every request goes to the Bevia app on this computer and nowhere else: the host
// is fixed here and no caller can change it.

import * as http from "node:http";

const HOST = "127.0.0.1";

export interface HttpReply {
  status: number;
  json: unknown;
}

export function call(
  port: number,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  token?: string,
  timeoutMs = 300_000,
): Promise<HttpReply> {
  return new Promise((resolve, reject) => {
    if (!Number.isInteger(port) || port < 1024 || port > 65535 || !path.startsWith("/")) {
      reject(new Error("not a local Bevia address"));
      return;
    }
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      {
        host: HOST,
        port,
        method,
        path,
        headers: {
          ...(payload !== null
            ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) }
            : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json: unknown = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}
