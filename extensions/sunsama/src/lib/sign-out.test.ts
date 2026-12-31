import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
let tokens: Record<string, unknown> | undefined;
const authorize = vi.fn();
let onTool = async () => undefined as void;
const caches = new Map<string, Map<string, string>>();

vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));
vi.mock("@raycast/api", () => ({
  environment: { launchType: "userInitiated" },
  LaunchType: { Background: "background", UserInitiated: "userInitiated" },
  Toast: { Style: {} },
  Color: {},
  showToast: vi.fn(),
  LocalStorage: {
    getItem: async (key: string) => store.get(key),
    setItem: async (key: string, value: string) => void store.set(key, value),
    removeItem: async (key: string) => void store.delete(key),
  },
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      getTokens = async () => tokens;
      setTokens = async (set: Record<string, unknown>) => void (tokens = set);
      removeTokens = async () => void (tokens = undefined);
      authorizationRequest = async () => ({ codeVerifier: "v" });
      authorize = authorize;
    },
  },
  Cache: class {
    storageDirectory = "caches";
    private name: string;
    constructor(options?: { namespace?: string }) {
      this.name = options?.namespace ?? "";
    }
    clear = () => void caches.set(this.name, new Map());
  },
}));
vi.mock("node:fs", async (original) => ({
  ...(await original<typeof import("node:fs")>()),
  existsSync: () => true,
  readdirSync: () => [
    { name: "tasks", isDirectory: () => true },
    { name: "objectives", isDirectory: () => true },
    { name: "journal", isDirectory: () => false },
  ],
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** A server whose stored access token has expired; `onRefresh` runs mid-refresh. */
function serve(onRefresh: () => Promise<void>, onRead = onRefresh) {
  const refreshed = vi.fn();
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === "/token") {
      refreshed();
      await onRefresh();
      return json({
        access_token: "new",
        token_type: "Bearer",
        refresh_token: "r2",
      });
    }
    if (path.includes("oauth-authorization-server")) {
      return json({
        issuer: "https://api.sunsama.com",
        authorization_endpoint: "https://api.sunsama.com/authorize",
        token_endpoint: "https://api.sunsama.com/token",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (path !== "/mcp") return new Response("", { status: 404 });
    if (init?.method === "GET") return new Response("", { status: 405 });
    if (new Headers(init?.headers).get("authorization") !== "Bearer new") {
      return new Response("", { status: 401 });
    }
    const message = JSON.parse(String(init?.body));
    if (message.method === "initialize") {
      return json({
        jsonrpc: "2.0",
        id: message.id,
        result: {
          protocolVersion: message.params.protocolVersion,
          capabilities: { resources: {}, tools: {} },
          serverInfo: { name: "test", version: "1" },
        },
      });
    }
    if (message.method === "tools/call") {
      await onTool();
      const text = '{"channels":[{"id":"1","name":"Work"}]}';
      return json({
        jsonrpc: "2.0",
        id: message.id,
        result: { content: [{ type: "text", text }] },
      });
    }
    if (message.method !== "resources/read") {
      return new Response(null, { status: 202 });
    }
    await onRead();
    return json({
      jsonrpc: "2.0",
      id: message.id,
      result: { contents: [{ uri: message.params.uri, text: '{"ok":true}' }] },
    });
  });
  return refreshed;
}

beforeEach(() => {
  vi.resetModules();
  store.clear();
  store.set("sunsama-mcp-client-info", JSON.stringify({ client_id: "c" }));
  tokens = { accessToken: "old", refreshToken: "r1" };
  authorize.mockReset();
  onTool = async () => undefined;
  // Nothing may reach the real server; `serve` replaces this.
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network")));
});

describe("signOut", () => {
  it("lets a refresh through when nobody signs out", async () => {
    const refreshed = serve(async () => undefined);
    const mcp = await import("./mcp");
    expect(await mcp.readResourceJson("sunsama://x")).toEqual({ ok: true });
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(tokens?.refreshToken).toBe("r2");
  });

  it("keeps a refresh under way from signing back in", async () => {
    let signOut = async () => undefined as void;
    const refreshed = serve(() => signOut());
    const mcp = await import("./mcp");
    signOut = mcp.signOut;
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow(
      "sign-in required",
    );
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(tokens).toBeUndefined();
    expect(authorize).not.toHaveBeenCalled();
  });

  it("leaves a later sign-in's tokens alone", async () => {
    let signOut = async () => undefined as void;
    serve(async () => {
      await signOut();
      tokens = { accessToken: "other", refreshToken: "other-r" };
    });
    const mcp = await import("./mcp");
    signOut = mcp.signOut;
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow();
    expect(tokens).toEqual({ accessToken: "other", refreshToken: "other-r" });
  });

  it("discards data that arrives after signing out", async () => {
    let signOut = async () => undefined as void;
    serve(
      async () => undefined,
      () => signOut(),
    );
    const mcp = await import("./mcp");
    signOut = mcp.signOut;
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow(
      "sign-in required",
    );
  });
});

describe("stored account data", () => {
  const picks = ["sunsama-default-channel", "sunsama-last-channel"];
  beforeEach(() => {
    caches.clear();
    for (const key of ["sunsama-channels", ...picks]) store.set(key, "[1]");
  });

  it("is cleared on sign-out, with every loader's cache", async () => {
    const { signOut } = await import("./mcp");
    await signOut();
    expect([...store.keys()]).toEqual(["sunsama-mcp-sign-out"]);
    expect([...caches.keys()].sort()).toEqual(["", "objectives", "tasks"]);
  });

  it("is cleared after a logout from Raycast's settings", async () => {
    serve(async () => undefined);
    authorize.mockRejectedValue(new Error("dismissed"));
    tokens = undefined;
    const mcp = await import("./mcp");
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow();
    for (const key of ["sunsama-channels", ...picks]) {
      expect(store.has(key), key).toBe(false);
    }
    expect(caches.size).toBe(3);
  });

  it("is cleared by the check that runs before a command shows", async () => {
    const mcp = await import("./mcp");
    expect(await mcp.clearIfSignedOut()).toBe(true);
    expect(store.has("sunsama-channels")).toBe(true);
    expect(caches.size).toBe(0);

    tokens = undefined;
    expect(await mcp.clearIfSignedOut()).toBe(false);
    expect(store.has("sunsama-channels")).toBe(false);
    expect(caches.size).toBe(3);
  });

  it("keeps the default channel when the sign-in only expired", async () => {
    serve(async () => undefined);
    authorize.mockRejectedValue(new Error("dismissed"));
    tokens = undefined;
    store.set("sunsama-mcp-expired", "true");
    const mcp = await import("./mcp");
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow();
    expect(store.has("sunsama-channels")).toBe(false);
    for (const key of picks) expect(store.has(key), key).toBe(true);
  });

  it("isn't brought back by a refresh during that logout", async () => {
    serve(async () => {
      tokens = undefined;
    });
    authorize.mockRejectedValue(new Error("dismissed"));
    const mcp = await import("./mcp");
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow();
    expect(tokens).toBeUndefined();
  });

  it("isn't brought back by a channel sweep under way", async () => {
    tokens = { accessToken: "new", refreshToken: "r2" };
    let calls = 0;
    // Before the import, which is when `mcp` takes hold of `fetch`.
    serve(async () => undefined);
    const mcp = await import("./mcp");
    const client = await import("./sunsama-client");
    onTool = async () => {
      if (++calls === 10) await mcp.signOut();
    };
    await expect(client.refreshChannels()).rejects.toThrow("sign-in required");
    expect(store.has("sunsama-channels")).toBe(false);
    expect(authorize).not.toHaveBeenCalled();
  });
});
