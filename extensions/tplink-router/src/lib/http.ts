import http from "node:http";
import https from "node:https";

export interface HttpResponse {
  status: number;
  text: string;
  setCookie: string[];
  buffer: Buffer;
  headers: Record<string, string | string[] | undefined>;
}

// Reuse TCP connections between requests; the router answers much faster on a warm connection.
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 4, timeout: 30000 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 4, timeout: 30000, rejectUnauthorized: false });

/**
 * Minimal POST helper on node:http(s). Routers serve their HTTPS management page with a
 * self-signed certificate, so certificate checks are off for this local connection.
 */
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
        agent: secure ? httpsAgent : httpAgent,
        rejectUnauthorized: false,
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
        reject(new Error(`Can't reach the router at ${target.host}. Check the Router Address preference.`));
      } else {
        reject(error);
      }
    });
    request.end(body);
  });
}
