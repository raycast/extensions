import http from "node:http";
import type { AddressInfo } from "node:net";
import { BusyApi } from "../src/api/busy-api";
import { BusyClient } from "../src/api/client";

export interface RecordedRequest {
  method: string;
  /** Path after /api/, with the query string. */
  path: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

type Reply = { status?: number; body?: unknown; raw?: string; delayMs?: number };
type Handler = Reply | ((request: RecordedRequest) => Reply);

/** A loopback HTTP server with scripted BUSY Bar responses. Routes are keyed as "METHOD path". */
export class MockBar {
  readonly requests: RecordedRequest[] = [];
  private readonly routes = new Map<string, Handler>();
  private readonly server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const path = (request.url ?? "").replace("/api/", "");
      const recorded = {
        method: request.method ?? "",
        path,
        headers: request.headers,
        body: Buffer.concat(chunks),
      };
      this.requests.push(recorded);
      const handler = this.routes.get(`${recorded.method} ${path.split("?")[0]}`);
      const reply = typeof handler === "function" ? handler(recorded) : handler;
      const { status = 200, body, raw, delayMs = 0 } = reply ?? { status: 404, body: { error: "Not found" } };
      const text = raw ?? JSON.stringify(body ?? { result: "OK" });
      setTimeout(() => {
        response.writeHead(status);
        response.end(text);
      }, delayMs);
    });
  });
  baseUrl = "";

  async start(): Promise<this> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.baseUrl = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  on(route: string, handler: Handler = {}): this {
    this.routes.set(route, handler);
    return this;
  }

  api(options: { password?: string; timeoutMs?: number } = {}): BusyApi {
    return new BusyApi(new BusyClient({ baseUrl: this.baseUrl, timeoutMs: 1000, ...options }));
  }

  calls(): string[] {
    return this.requests.map((request) => `${request.method} ${request.path}`);
  }
}
