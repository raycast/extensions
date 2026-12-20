import { IncomingMessage, Server, ServerResponse, createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryCache } from "../lib/cache";
import { createTransport } from "../lib/transport/detect";
import { Json2Transport } from "../lib/transport/json2";
import { JsonRpcTransport } from "../lib/transport/jsonrpc";
import { Profile } from "../lib/types";
import { testProfile } from "./helpers";

interface RecordedRequest {
  url: string;
  headers: IncomingMessage["headers"];
  body: Record<string, unknown>;
}

let server: Server;
let baseUrl: string;
let json2Available = true;
const requests: RecordedRequest[] = [];

function profileFor(baseUrl: string): Profile {
  return { ...testProfile, url: baseUrl, database: "testdb" };
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        body = {};
      }
      const url = req.url ?? "";
      requests.push({ url, headers: req.headers, body });

      if (url.startsWith("/json/2/")) {
        if (!json2Available) {
          sendJson(res, 404, { message: "Not Found" });
          return;
        }
        const [, , , , method] = url.split("/");
        if (method === "search_read") {
          sendJson(res, 200, [{ id: 1, name: "SO001", state: "sale" }]);
          return;
        }
        if (method === "fields_get") {
          sendJson(res, 200, { name: { string: "Name", type: "char" } });
          return;
        }
        sendJson(res, 400, { message: "Unsupported method" });
        return;
      }

      if (url === "/jsonrpc") {
        const params = (body.params ?? {}) as { service?: string; method?: string; args?: unknown[] };
        if (params.service === "common" && params.method === "authenticate") {
          sendJson(res, 200, { jsonrpc: "2.0", result: 7, id: body.id });
          return;
        }
        if (params.service === "object" && params.method === "execute_kw") {
          const modelMethod = params.args?.[4];
          if (modelMethod === "search_read") {
            sendJson(res, 200, { jsonrpc: "2.0", result: [{ id: 2, name: "SO002", state: "draft" }], id: body.id });
            return;
          }
        }
        sendJson(res, 200, { jsonrpc: "2.0", error: { message: "Unsupported RPC" }, id: body.id });
        return;
      }

      sendJson(res, 404, { message: "Unknown route" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  requests.length = 0;
  json2Available = true;
});

describe("HTTP integration with a local mock Odoo server", () => {
  it("JSON-2 transport sends bearer auth and reads search results", async () => {
    const transport = new Json2Transport({ profile: profileFor(baseUrl), allowInsecureLoopback: true });
    const records = await transport.searchRead("sale.order", [], { fields: ["name"], limit: 5 });
    expect(records).toEqual([{ id: 1, name: "SO001", state: "sale" }]);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("/json/2/sale.order/search_read");
    expect(requests[0].headers.authorization).toBe("bearer secret-key");
    expect(requests[0].headers["x-odoo-database"]).toBe("testdb");
    expect(requests[0].body).toEqual({ domain: [], fields: ["name"], limit: 5 });
  });

  it("legacy JSON-RPC transport authenticates then executes search_read", async () => {
    const transport = new JsonRpcTransport({ profile: profileFor(baseUrl), allowInsecureLoopback: true });
    const records = await transport.searchRead("sale.order", [], { fields: ["name"] });
    expect(records).toEqual([{ id: 2, name: "SO002", state: "draft" }]);
    expect(requests).toHaveLength(2);
    expect(requests[0].body.params).toEqual({
      service: "common",
      method: "authenticate",
      args: ["testdb", "admin", "secret-key"],
    });
    expect(requests[1].url).toBe("/jsonrpc");
  });

  it("auto-detection uses JSON-2 when available and falls back to JSON-RPC when the route is missing", async () => {
    const json2 = await createTransport({
      profile: profileFor(baseUrl),
      apiMode: "auto",
      cache: new MemoryCache(),
      allowInsecureLoopback: true,
    });
    expect(json2.mode).toBe("json2");

    requests.length = 0;
    json2Available = false;
    const legacy = await createTransport({
      profile: profileFor(baseUrl),
      apiMode: "auto",
      cache: new MemoryCache(),
      allowInsecureLoopback: true,
    });
    expect(legacy.mode).toBe("jsonrpc");
    expect(requests[0].url).toBe("/json/2/res.company/search_read");
    expect(requests.some((request) => request.url === "/jsonrpc")).toBe(true);
  });
});

describe("Redirect protection over real HTTP", () => {
  it("does not forward credentials to the redirect target for JSON-RPC or JSON-2", async () => {
    const redirectServer = createServer((_req, res) => {
      res.statusCode = 307;
      res.setHeader("Location", `${baseUrl}/redirect-target`);
      res.end();
    });
    await new Promise<void>((resolve) => redirectServer.listen(0, "127.0.0.1", resolve));
    const address = redirectServer.address();
    const redirectUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
    try {
      requests.length = 0;
      const profile = profileFor(redirectUrl);

      const json2 = new Json2Transport({ profile, allowInsecureLoopback: true });
      await expect(json2.searchRead("sale.order", [], { fields: ["name"] })).rejects.toMatchObject({
        kind: "redirect",
        status: 307,
      });

      const legacy = new JsonRpcTransport({ profile, allowInsecureLoopback: true });
      await expect(legacy.searchRead("sale.order", [], { fields: ["name"] })).rejects.toMatchObject({
        kind: "redirect",
        status: 307,
      });

      expect(requests).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => redirectServer.close(() => resolve()));
    }
  });
});
