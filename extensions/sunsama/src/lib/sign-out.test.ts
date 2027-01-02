import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
let tokens: Record<string, unknown> | undefined;
const authorize = vi.fn();
let onTool = async () => undefined as void;
/** The access token the server takes. */
let accepted = "new";
/** Replaces the server's answer to a refresh, but not to a sign-in. */
let refusal: (() => Response) | undefined;
/** One reply to a tool call in place of the usual one. */
let failure: Response | undefined;
/** Runs when a request is turned away for its access token. */
let onRefused = () => undefined as void;
let onStore: (key: string) => void = () => undefined;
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
    setItem: async (key: string, value: string) => {
      store.set(key, value);
      onStore(key);
    },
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
      const grant = new URLSearchParams(String(init?.body)).get("grant_type");
      if (refusal && grant === "refresh_token") return refusal();
      return json({
        access_token: accepted,
        token_type: "Bearer",
        refresh_token: "r2",
      });
    }
    if (path.includes("oauth-authorization-server")) {
      return json({
        issuer: "https://api.sunsama.com",
        authorization_endpoint: "https://api.sunsama.com/authorize",
        token_endpoint: "https://api.sunsama.com/token",
        registration_endpoint: "https://api.sunsama.com/register",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (path === "/register") {
      return json({ ...JSON.parse(String(init?.body)), client_id: "c" }, 201);
    }
    if (path !== "/mcp") return new Response("", { status: 404 });
    if (init?.method === "GET") return new Response("", { status: 405 });
    if (
      new Headers(init?.headers).get("authorization") !== `Bearer ${accepted}`
    ) {
      onRefused();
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
      if (failure) return failure;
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
  onStore = () => undefined;
  onRefused = () => undefined;
  accepted = "new";
  refusal = undefined;
  failure = undefined;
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
    expect([...store.keys()]).toEqual(["sunsama-mcp-session"]);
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

  it("isn't trusted from a version that kept it through a sign-out", async () => {
    const pick = { id: "1", name: "Work" };
    store.set("sunsama-default-channel", JSON.stringify(pick));
    const client = await import("./sunsama-client");
    expect(await client.getDefaultChannel()).toBeNull();
    await client.setDefaultChannel(pick, undefined);
    expect(await client.getDefaultChannel()).toEqual(pick);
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

  it("isn't listed from storage after that logout", async () => {
    serve(async () => undefined);
    authorize.mockRejectedValue(new Error("dismissed"));
    tokens = undefined;
    const { default: getChannels } = await import("../tools/get-channels");
    await expect(getChannels()).rejects.toThrow("sign-in required");
    expect(store.has("sunsama-channels")).toBe(false);
  });

  it("isn't saved once signed out", async () => {
    store.clear();
    tokens = undefined;
    const client = await import("./sunsama-client");
    await client.rememberLastChannel("Work", undefined);
    await expect(
      client.setDefaultChannel({ id: "1", name: "Work" }, undefined),
    ).rejects.toThrow("sign-in required");
    expect(store.size).toBe(0);
  });
});

describe("a logout from Raycast's settings", () => {
  it("isn't undone when it lands while a refresh is being stored", async () => {
    // Armed once the server has answered; the issuer is the last write before.
    serve(async () => {
      onStore = (key) => {
        if (key === "sunsama-mcp-token-issuer") tokens = undefined;
      };
    });
    const mcp = await import("./mcp");
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow();
    expect(tokens).toBeUndefined();
  });

  it("discards data that arrives after it", async () => {
    serve(
      async () => undefined,
      async () => void (tokens = undefined),
    );
    const mcp = await import("./mcp");
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow(
      "sign-in required",
    );
  });

  it("discards it even once someone else has signed in", async () => {
    let clear = async () => undefined as unknown;
    serve(
      async () => undefined,
      async () => {
        tokens = undefined;
        await clear();
        store.set("sunsama-mcp-session", "second");
        tokens = { accessToken: "other", refreshToken: "other-r" };
      },
    );
    const mcp = await import("./mcp");
    clear = mcp.clearIfSignedOut;
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow(
      "sign-in required",
    );
    expect(tokens?.accessToken).toBe("other");
  });

  it("still lets the user sign in again", async () => {
    serve(async () => undefined);
    authorize.mockResolvedValue({ authorizationCode: "code" });
    tokens = undefined;
    const mcp = await import("./mcp");
    expect(await mcp.readResourceJson("sunsama://x")).toEqual({ ok: true });
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(tokens).toMatchObject({ accessToken: "new" });
  });
});

describe("an expired sign-in", () => {
  const refusals = {
    standard: () => json({ error: "invalid_grant" }, 400),
    unusual: () => new Response("token revoked", { status: 401 }),
    "another standard one": () => json({ error: "invalid_token" }, 401),
  };

  it("asks once, on the next try, when it ends with a form open", async () => {
    tokens = { accessToken: "new", refreshToken: "r1" };
    serve(async () => undefined);
    authorize.mockResolvedValue({ authorizationCode: "code" });
    const mcp = await import("./mcp");
    await mcp.callTool("create_task");

    accepted = "newer";
    refusal = refusals.standard;
    const called = vi.fn();
    onTool = async () => called();
    await expect(mcp.callTool("create_task")).rejects.toThrow(
      "sign-in required",
    );
    expect(authorize).not.toHaveBeenCalled();

    await mcp.callTool("create_task");
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(called).toHaveBeenCalledTimes(1);
  });

  it.each(Object.entries(refusals))(
    "asks to sign in again after a refusal (%s)",
    async (_name, reply) => {
      serve(async () => undefined);
      refusal = reply;
      authorize.mockResolvedValue({ authorizationCode: "code" });
      const mcp = await import("./mcp");
      expect(await mcp.readResourceJson("sunsama://x")).toEqual({ ok: true });
      expect(authorize).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["an outage", () => new Response("", { status: 503 })],
    ["a wrong address", () => new Response("", { status: 404 })],
    [
      "a lost connection",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("keeps the sign-in through %s", async (_name, reply) => {
    serve(async () => undefined);
    refusal = reply;
    const mcp = await import("./mcp");
    await expect(mcp.readResourceJson("sunsama://x")).rejects.toThrow(
      "Couldn't reach Sunsama",
    );
    expect(authorize).not.toHaveBeenCalled();
    expect(tokens?.refreshToken).toBe("r1");

    // And it works again once Sunsama does.
    refusal = undefined;
    expect(await mcp.readResourceJson("sunsama://x")).toEqual({ ok: true });
  });

  it("isn't read into an error page that mentions 401", async () => {
    tokens = { accessToken: "new", refreshToken: "r1" };
    serve(async () => undefined);
    const mcp = await import("./mcp");
    await mcp.callTool("create_task");
    failure = new Response("request 84011429 failed", { status: 502 });
    await expect(mcp.callTool("create_task")).rejects.toThrow("84011429");
  });

  it("isn't read into another failure that quotes one", async () => {
    tokens = { accessToken: "new", refreshToken: "r1" };
    serve(async () => undefined);
    const mcp = await import("./mcp");
    await mcp.callTool("create_task");
    const called = vi.fn();
    onTool = async () => called();
    failure = new Response(
      "Server returned 401 after successful authentication",
      {
        status: 502,
      },
    );
    await expect(mcp.callTool("create_task")).rejects.toThrow("401 after");
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("sends a change again, once, after missing a renewal", async () => {
    serve(async () => undefined);
    const mcp = await import("./mcp");
    await mcp.callTool("create_task");
    // Turned away, renewed, and turned away again on the same connection.
    accepted = "newer";
    refusal = () => {
      refusal = undefined;
      accepted = "newest";
      return json({
        access_token: "newer",
        token_type: "Bearer",
        refresh_token: "r3",
      });
    };
    const called = vi.fn();
    onTool = async () => called();
    await mcp.callTool("create_task");
    expect(called).toHaveBeenCalledTimes(1);
    expect(authorize).not.toHaveBeenCalled();
  });
});

describe("refreshing channels", () => {
  beforeEach(() => {
    tokens = { accessToken: "new", refreshToken: "r2" };
    store.set("sunsama-channels", '[{"id":"9","name":"Saved"}]');
    let calls = 0;
    onTool = async () => {
      if (++calls === 10) throw new Error("lost connection");
    };
    serve(async () => undefined);
  });

  it("sweeps once when asked twice at the same time", async () => {
    store.delete("sunsama-channels");
    const called = vi.fn();
    onTool = async () => called();
    const client = await import("./sunsama-client");
    await client.refreshChannels();
    const once = called.mock.calls.length;
    called.mockClear();
    await Promise.all([client.refreshChannels(), client.refreshChannels()]);
    expect(called).toHaveBeenCalledTimes(once);
  });

  it("keeps the saved list when a lookup fails", async () => {
    const client = await import("./sunsama-client");
    await expect(client.refreshChannels()).rejects.toThrow("lost connection");
    expect(store.get("sunsama-channels")).toContain("Saved");
  });

  it("settles for what was found when a picker has no list yet", async () => {
    store.delete("sunsama-channels");
    const client = await import("./sunsama-client");
    expect(await client.loadChannels(true)).toHaveLength(1);
    expect(store.get("sunsama-channels")).toContain("Work");
  });
});

describe("once another account has signed in", () => {
  /** Ends the first account's sign-in and completes one for the second. */
  async function switchAccount(mcp: typeof import("./mcp"), settings: boolean) {
    if (settings) tokens = undefined;
    else await mcp.signOut();
    authorize.mockResolvedValue({ authorizationCode: "code" });
    await mcp.signIn();
    expect(tokens).toMatchObject({ accessToken: accepted });
  }

  describe.each([
    ["Sign Out", false],
    ["a logout in Raycast's settings", true],
  ])("after %s", (_name, settings) => {
    beforeEach(() => {
      tokens = { accessToken: "new", refreshToken: "r1" };
      serve(async () => undefined);
    });

    it("refuses what the first one still had to save", async () => {
      store.set("sunsama-channels", '[{"id":"9","name":"Saved"}]');
      const mcp = await import("./mcp");
      const client = await import("./sunsama-client");
      const session = await mcp.connectedSession();
      const pick = { id: "1", name: "Theirs" };
      await client.setDefaultChannel(pick, session);

      await switchAccount(mcp, settings);
      expect(await client.getDefaultChannel()).toBeNull();
      await client.loadChannels();
      await expect(client.setDefaultChannel(pick, session)).rejects.toThrow(
        "sign-in required",
      );
      await client.rememberLastChannel("Theirs", session);
      await client.rememberChannels([pick], session);
      expect(JSON.stringify([...store])).not.toContain("Theirs");
      expect(JSON.stringify([...store])).not.toContain("Saved");
    });

    it("refuses a channel sweep that was under way", async () => {
      const mcp = await import("./mcp");
      const client = await import("./sunsama-client");
      let calls = 0;
      onTool = async () => {
        if (++calls === 10) await switchAccount(mcp, settings);
      };
      await expect(client.refreshChannels()).rejects.toThrow(
        "sign-in required",
      );
      expect(store.has("sunsama-channels")).toBe(false);
    });
  });

  it("ignores something the first one stored at the last moment", async () => {
    store.set("sunsama-mcp-session", "second");
    store.set(
      "sunsama-default-channel",
      JSON.stringify({ session: "first", value: { id: "1", name: "Theirs" } }),
    );
    const client = await import("./sunsama-client");
    expect(await client.getDefaultChannel()).toBeNull();
  });

  it("connects again after refusing to go on", async () => {
    tokens = { accessToken: "new", refreshToken: "r1" };
    serve(async () => undefined);
    const mcp = await import("./mcp");
    const session = await mcp.connectedSession();
    store.set("sunsama-mcp-session", "second");
    await expect(mcp.requireSession(session)).rejects.toThrow(
      "sign-in required",
    );
    expect(await mcp.connectedSession()).toBe("second");
  });

  it("isn't asked for halfway through an edit", async () => {
    tokens = { accessToken: "new", refreshToken: "r1" };
    serve(async () => undefined);
    authorize.mockResolvedValue({ authorizationCode: "code" });
    const mcp = await import("./mcp");
    const { default: editTask } = await import("../tools/edit-task");
    let calls = 0;
    onTool = async () => {
      if (++calls === 1) await mcp.signOut();
    };
    const edit = { taskId: "1", title: "New", notes: "New", parallel: true };
    const { changed, failed } = await editTask(edit);
    expect(changed).toEqual(["title"]);
    expect(failed.map((f) => f.field)).toEqual(["notes", "parallel"]);
    expect(authorize).not.toHaveBeenCalled();
    expect(calls).toBe(1);
  });

  it("doesn't send the first one's change again for them", async () => {
    tokens = { accessToken: "new", refreshToken: "r1" };
    serve(async () => undefined);
    const mcp = await import("./mcp");
    await mcp.callTool("create_task");
    // Turned away twice, with the other sign-in finishing in between.
    accepted = "newer";
    refusal = () => {
      refusal = undefined;
      accepted = "theirs";
      onRefused = () => {
        store.set("sunsama-mcp-session", "second");
        tokens = { accessToken: "theirs", refreshToken: "r9" };
      };
      return json({
        access_token: "newer",
        token_type: "Bearer",
        refresh_token: "r3",
      });
    };
    const called = vi.fn();
    onTool = async () => called();
    await expect(mcp.callTool("create_task")).rejects.toThrow(
      "sign-in required",
    );
    expect(called).not.toHaveBeenCalled();
  });
});
