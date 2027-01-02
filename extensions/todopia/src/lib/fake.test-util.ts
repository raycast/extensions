// Test doubles: LocalStorage as a Map, todopia's /oauth/token and /mcp behind a fetch, the token store, the
// browser step. Imported by the *.test.ts files only.

import { Auth, Authorizer, TokenResponse, Tokens, TokenStore } from "./auth";
import type { Fetch } from "./mcp";
import { KV, Queue } from "./queue";
import { Deps } from "./send";

export class MemoryKV implements KV {
  readonly map = new Map<string, string>();
  async getItem(k: string) {
    return this.map.get(k);
  }
  async setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  async removeItem(k: string) {
    this.map.delete(k);
  }
  async allItems() {
    return Object.fromEntries(this.map);
  }
}

export const SERVER = "https://todopia.test";

/** uuidv7 is a UUIDv7 minted at ms (the rest zero but the version and variant). */
export function uuidv7(ms: number, n = 0): string {
  const h = ms.toString(16).padStart(12, "0") + "7000" + "8" + n.toString(16).padStart(15, "0");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** What the fake does with the next request to a path, instead of answering it. */
export type Fault =
  /** fetch throws as undici does when there is no network (the request never left). */
  | { kind: "offline" }
  /** The request reaches todopia and is handled, but the answer is lost (fetch throws a reset). */
  | { kind: "lost" }
  /** An HTTP status without handling the request. */
  | { kind: "status"; status: number }
  /** The tool answers isError with this text, changing nothing. */
  | { kind: "refuse"; message: string };

/** FakeTodopia answers /oauth/token and /mcp (create_tasks, find_tasks) like the server, with scripted faults. */
export class FakeTodopia {
  now = 1_800_000_000_000;
  tasks: { id: string; title: string; description?: string }[] = [];
  /** The access tokens it takes, and the refresh token it expects next. */
  access = new Set(["tpa_1"]);
  refresh = "tpr_1";
  faults: { path: string; tool?: string; fault: Fault }[] = [];
  calls: { path: string; tool?: string; body: unknown }[] = [];
  private minted = 0;

  fail(path: "/mcp" | "/oauth/token", fault: Fault, tool?: string) {
    this.faults.push({ path, tool, fault });
  }

  readonly fetch: Fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname;
    const raw = String(init?.body ?? "");
    let tool: string | undefined;
    let body: unknown = raw;
    if (path === "/mcp") {
      body = JSON.parse(raw);
      tool = (body as { params: { name: string } }).params.name;
    }
    this.calls.push({ path, tool, body });
    const i = this.faults.findIndex((f) => f.path === path && (f.tool === undefined || f.tool === tool));
    const fault = i >= 0 ? this.faults.splice(i, 1)[0].fault : undefined;
    if (fault?.kind === "offline") {
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }),
      });
    }
    if (fault?.kind === "status") return json(fault.status, { error: "x" });
    const answer = path === "/oauth/token" ? this.token(new URLSearchParams(raw)) : this.mcp(init, body, fault);
    if (fault?.kind === "lost") {
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }),
      });
    }
    return answer;
  };

  private token(p: URLSearchParams): Response {
    if (p.get("grant_type") === "refresh_token") {
      if (p.get("refresh_token") !== this.refresh) return json(400, { error: "invalid_grant" });
    } else if (p.get("code") !== "tpc_good") {
      return json(400, { error: "invalid_grant", error_description: "bad code" });
    }
    this.minted++;
    const at = `tpa_m${this.minted}`;
    this.access.add(at);
    this.refresh = `tpr_m${this.minted}`;
    return json(200, {
      access_token: at,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: this.refresh,
      scope: "tasks:read tasks:write",
    });
  }

  private mcp(init: RequestInit | undefined, body: unknown, fault: Fault | undefined): Response {
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    if (!this.access.has(auth.replace(/^Bearer /, ""))) return json(401, {});
    const { id, params } = body as { id: number; params: { name: string; arguments: Record<string, unknown> } };
    if (fault?.kind === "refuse") {
      return json(200, {
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: fault.message }] },
      });
    }
    const a = params.arguments;
    let out: unknown;
    if (params.name === "create_tasks") {
      const done = (a.tasks as { title: string; description?: string }[]).map((t, n) => {
        const task = { id: uuidv7(this.now, this.tasks.length + n), title: t.title, description: t.description };
        return task;
      });
      this.tasks.push(...done);
      out = { action_id: "x", summary: "Created 1 task", zone: "UTC", done, failed: [] };
    } else if (params.name === "find_tasks") {
      const text = String(a.text).toLowerCase();
      out = { zone: "UTC", tasks: this.tasks.filter((t) => t.title.toLowerCase().includes(text)).reverse(), page: 1 };
    } else {
      return json(200, { jsonrpc: "2.0", id, error: { code: -32602, message: "unknown tool" } });
    }
    return json(200, {
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out },
    });
  }
}

function json(status: number, v: unknown): Response {
  return new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
}

export class MemoryTokens implements TokenStore {
  constructor(public tokens?: Tokens) {}
  async get() {
    return this.tokens;
  }
  async set(r: TokenResponse) {
    this.tokens = { accessToken: r.access_token, refreshToken: r.refresh_token, expired: false };
  }
  async remove() {
    this.tokens = undefined;
  }
}

/** A browser step that returns code (or throws when the person closes it). */
export function authorizer(code: string | Error = "tpc_good"): Authorizer & { opened: number } {
  const a = {
    opened: 0,
    async authorize() {
      a.opened++;
      if (code instanceof Error) throw code;
      return {
        code,
        verifier: "v".repeat(43),
        redirectURI: "com.raycast:/oauth",
        clientId: "https://raycast.test/cimd.json",
      };
    },
  };
  return a;
}

export function setup(opts: { interactive?: boolean; tokens?: Tokens; authorizer?: Authorizer } = {}) {
  const kv = new MemoryKV();
  const server = new FakeTodopia();
  const tokens = new MemoryTokens(
    "tokens" in opts ? opts.tokens : { accessToken: "tpa_1", refreshToken: "tpr_1", expired: false },
  );
  const az = opts.authorizer ?? authorizer();
  const queue = new Queue(kv);
  const refused: { title: string; reason: string }[] = [];
  const deps: Deps = {
    queue,
    auth: new Auth(server.fetch, SERVER, tokens, az),
    fetch: server.fetch,
    server: SERVER,
    now: () => server.now,
    owner: "run-1",
    interactive: opts.interactive ?? true,
    onRefused: async (c, reason) => {
      refused.push({ title: c.title, reason });
    },
  };
  return { kv, server, tokens, queue, deps, refused, authorizer: az };
}
