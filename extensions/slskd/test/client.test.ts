import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface FakeRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
  redirect?: RequestInit["redirect"];
}

type Handler = (request: FakeRequest) => Response | Promise<Response>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

/** Replaces global fetch; returns the list of requests it received. */
function stubFetch(handler: Handler): FakeRequest[] {
  const calls: FakeRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      const request: FakeRequest = {
        method: init.method ?? "GET",
        path: url.pathname + url.search,
        headers: (init.headers ?? {}) as Record<string, string>,
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
        redirect: init.redirect,
      };
      calls.push(request);
      return handler(request);
    }),
  );
  return calls;
}

const APPLICATION = { server: { isConnected: true, isLoggedIn: true } };

/**
 * A small stand-in for slskd: accepts the API key or a valid session token, and logs in with the password.
 * `routes` are keyed by "METHOD /api/v0/path" (without the query string).
 */
function fakeSlskd(options: { apiKey?: string; password?: string; routes?: Record<string, Handler> } = {}) {
  const tokens = new Set<string>();
  let issued = 0;
  let expiresIn = 3600;
  const calls = stubFetch((request) => {
    if (request.method === "POST" && request.path === "/api/v0/session") {
      const body = request.body as { username: string; password: string };
      if (options.password === undefined || body.password !== options.password) return json("Unauthorized", 401);
      const token = `token-${++issued}`;
      tokens.add(token);
      return json({ token, expires: Math.floor(Date.now() / 1000) + expiresIn, tokenType: "Bearer" });
    }
    const apiKey = request.headers["X-API-Key"];
    const bearer = request.headers.Authorization?.replace(/^Bearer /, "");
    const authorized = (options.apiKey !== undefined && apiKey === options.apiKey) || (bearer && tokens.has(bearer));
    if (!authorized) return new Response(null, { status: 401 });

    const key = `${request.method} ${request.path.split("?")[0]}`;
    const route = options.routes?.[key] ?? (key === "GET /api/v0/application" ? () => json(APPLICATION) : undefined);
    return route ? route(request) : new Response(null, { status: 404 });
  });
  return {
    calls,
    revokeTokens: () => tokens.clear(),
    setExpiresIn: (seconds: number) => (expiresIn = seconds),
    logins: () => calls.filter((c) => c.path === "/api/v0/session").length,
  };
}

/** Loads a fresh copy of the client, since it keeps detection state at module level. */
async function load(preferences: { baseUrl?: string; username?: string; secret?: string } = {}) {
  vi.resetModules();
  const raycast = await import("./mocks/raycast-api");
  const utils = await import("./mocks/raycast-utils");
  raycast.setPreferences({ baseUrl: "http://slskd.test", username: "user", secret: "secret", ...preferences });
  const client = await import("../src/api/client");
  return { raycast, utils, client };
}

function slskdError(status: number, message: RegExp) {
  return expect.objectContaining({ name: "SlskdError", status, message: expect.stringMatching(message) });
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authentication", () => {
  it("uses the secret as an API key when slskd accepts it", async () => {
    const server = fakeSlskd({ apiKey: "secret" });
    const { client, raycast } = await load();

    await expect(client.getApplication()).resolves.toEqual(APPLICATION);

    expect(server.logins()).toBe(0);
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1].headers).toMatchObject({ "X-API-Key": "secret", Accept: "application/json" });
    expect(server.calls.every((c) => c.redirect === "manual")).toBe(true);
    const stored = JSON.parse((await raycast.LocalStorage.getItem<string>("slskd-auth"))!);
    expect(stored.auth).toEqual({ mode: "apiKey" });
  });

  it("logs in with the password when the API key is refused", async () => {
    const server = fakeSlskd({ password: "secret" });
    const { client, raycast } = await load();

    await expect(client.getApplication()).resolves.toEqual(APPLICATION);

    expect(server.logins()).toBe(1);
    expect(server.calls.find((c) => c.path === "/api/v0/session")?.body).toEqual({
      username: "user",
      password: "secret",
    });
    expect(server.calls.at(-1)?.headers.Authorization).toBe("Bearer token-1");
    const stored = JSON.parse((await raycast.LocalStorage.getItem<string>("slskd-auth"))!);
    expect(stored.auth).toMatchObject({ mode: "token", token: "token-1" });
  });

  it("trims the preferences and a trailing slash from the URL", async () => {
    const server = fakeSlskd({ password: "secret" });
    const { client } = await load({ baseUrl: " http://slskd.test/ ", username: " user ", secret: " secret " });

    await client.getApplication();

    expect(server.calls[0].path).toBe("/api/v0/application");
    expect(server.calls.find((c) => c.path === "/api/v0/session")?.body).toEqual({
      username: "user",
      password: "secret",
    });
    expect(client.webUiUrl("/downloads")).toBe("http://slskd.test/downloads");
  });

  it("reuses the stored token instead of logging in again", async () => {
    const server = fakeSlskd({ password: "secret" });
    const { client } = await load();

    await client.getApplication();
    await client.getApplication();

    expect(server.logins()).toBe(1);
  });

  it("shares one detection between concurrent requests", async () => {
    const server = fakeSlskd({ password: "secret", routes: { "GET /api/v0/searches": () => json([]) } });
    const { client } = await load();

    await Promise.all([client.getApplication(), client.listSearches(), client.getApplication()]);

    expect(server.logins()).toBe(1);
  });

  it("logs in again when the stored token is about to expire", async () => {
    const server = fakeSlskd({ password: "secret" });
    server.setExpiresIn(30);
    const { client } = await load();

    await client.getApplication();
    await client.getApplication();

    expect(server.logins()).toBe(2);
  });

  it("logs in again once when slskd stops accepting the token", async () => {
    const server = fakeSlskd({ password: "secret" });
    const { client } = await load();

    await client.getApplication();
    server.revokeTokens();
    await expect(client.getApplication()).resolves.toEqual(APPLICATION);

    expect(server.logins()).toBe(2);
    expect(server.calls.at(-1)?.headers.Authorization).toBe("Bearer token-2");
  });

  it("detects again when the preferences change", async () => {
    const server = fakeSlskd({ apiKey: "secret", password: "new-password" });
    const first = await load();
    await first.client.getApplication();
    expect(server.logins()).toBe(0);

    first.raycast.setPreferences({ secret: "new-password" });
    await first.client.getApplication();
    expect(server.logins()).toBe(1);
  });

  it("ignores a corrupt stored entry", async () => {
    fakeSlskd({ apiKey: "secret" });
    const { client, raycast } = await load();
    await raycast.LocalStorage.setItem("slskd-auth", "{not json");

    await expect(client.getApplication()).resolves.toEqual(APPLICATION);
  });

  it("rejects wrong credentials", async () => {
    fakeSlskd({ password: "something else" });
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(slskdError(401, /rejected the credentials/));
  });

  it("reports other sign-in failures with slskd's message", async () => {
    stubFetch((request) =>
      request.path === "/api/v0/session"
        ? json({ title: "Server Error", detail: "Database is locked" }, 500)
        : new Response(null, { status: 401 }),
    );
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(
      slskdError(500, /Sign-in failed \(500\): Database is locked/),
    );
  });
});

describe("connection problems", () => {
  it("reports an unreachable server", async () => {
    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(
      slskdError(0, /Couldn't reach slskd at http:\/\/slskd\.test/),
    );
  });

  it("reports a missing API", async () => {
    stubFetch(() => new Response("Not Found", { status: 404 }));
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(slskdError(404, /No slskd API found/));
  });

  it("does not follow redirects", async () => {
    stubFetch(() => new Response(null, { status: 302, headers: { location: "https://sso.test/login" } }));
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(slskdError(302, /redirected to https:\/\/sso\.test\/login/));
  });

  it("rejects a web page that answers instead of slskd", async () => {
    stubFetch(() => new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } }));
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(
      slskdError(502, /didn't answer like slskd \(HTTP 200, text\/html\)/),
    );
  });

  it("rejects a login response without a token", async () => {
    stubFetch((request) =>
      request.path === "/api/v0/session" ? json({ hello: "world" }) : new Response(null, { status: 401 }),
    );
    const { client } = await load();

    await expect(client.getApplication()).rejects.toEqual(slskdError(502, /didn't answer like slskd/));
  });

  it("rejects a list endpoint that doesn't return a list", async () => {
    fakeSlskd({ apiKey: "secret", routes: { "GET /api/v0/transfers/downloads": () => json({}) } });
    const { client } = await load();

    await expect(client.getTransfers("downloads")).rejects.toEqual(slskdError(502, /Unexpected response/));
  });
});

describe("requests", () => {
  it("sends query parameters", async () => {
    const server = fakeSlskd({
      apiKey: "secret",
      routes: { "GET /api/v0/telemetry/reports/transfers/histogram": () => json({}) },
    });
    const { client } = await load();

    await client.getTransferHistogram(new Date("2026-01-01T00:00:00Z"), new Date("2026-01-02T00:00:00Z"), 24);

    const url = new URL(`http://slskd.test${server.calls.at(-1)!.path}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      start: "2026-01-01T00:00:00.000Z",
      end: "2026-01-02T00:00:00.000Z",
      buckets: "24",
    });
  });

  it("encodes path segments", async () => {
    const server = fakeSlskd({
      apiKey: "secret",
      routes: { "DELETE /api/v0/transfers/downloads/a%20b%2Fc/id%3F": () => new Response(null, { status: 204 }) },
    });
    const { client } = await load();

    await expect(client.cancelTransfer("downloads", "a b/c", "id?", true)).resolves.toEqual({
      status: 204,
      data: undefined,
    });
    expect(server.calls.at(-1)?.path).toBe("/api/v0/transfers/downloads/a%20b%2Fc/id%3F?remove=true");
  });

  it("explains a missing readwrite role", async () => {
    fakeSlskd({ apiKey: "secret", routes: { "PUT /api/v0/server": () => new Response(null, { status: 403 }) } });
    const { client } = await load();

    await expect(client.connectServer()).rejects.toEqual(slskdError(403, /readwrite role/));
  });

  it.each([
    [
      "validation errors",
      json({ title: "Bad Request", errors: { searchText: ["Search text is required."] } }, 400),
      /^Search text is required\.$/,
    ],
    ["a JSON string", json("Search already exists", 409), /^Search already exists$/],
    ["plain text", new Response("boom", { status: 500 }), /^boom$/],
    [
      "an empty body",
      new Response(null, { status: 500, statusText: "Internal Server Error" }),
      /^Internal Server Error$/,
    ],
  ])("uses slskd's error message from %s", async (_, response, message) => {
    fakeSlskd({ apiKey: "secret", routes: { "POST /api/v0/searches": () => response } });
    const { client } = await load();

    await expect(client.startSearch("id", "")).rejects.toEqual(slskdError(response.status, message));
  });
});

describe("enqueueDownloads", () => {
  const files = [
    { filename: "Music\\a.flac", size: 10, extra: "dropped" },
    { filename: "Music\\b.flac", size: 20 },
  ];

  it("queues files and reports failures", async () => {
    const server = fakeSlskd({
      apiKey: "secret",
      routes: {
        "POST /api/v0/transfers/downloads/batches": () =>
          json({ failures: [{ filename: "Music\\b.flac", message: "Already queued" }] }, 201),
      },
    });
    const { client } = await load();

    await expect(client.enqueueDownloads("bob", files, "search-1")).resolves.toEqual({
      queued: 1,
      failures: [{ filename: "Music\\b.flac", message: "Already queued" }],
    });
    expect(server.calls.at(-1)?.body).toEqual({
      username: "bob",
      files: [
        { filename: "Music\\a.flac", size: 10 },
        { filename: "Music\\b.flac", size: 20 },
      ],
      searchId: "search-1",
    });
  });

  it("counts every file as queued when slskd reports no failures", async () => {
    fakeSlskd({ apiKey: "secret", routes: { "POST /api/v0/transfers/downloads/batches": () => json({}, 201) } });
    const { client } = await load();

    await expect(client.enqueueDownloads("bob", files)).resolves.toEqual({ queued: 2, failures: [] });
  });

  it("reports an offline user", async () => {
    fakeSlskd({ apiKey: "secret", routes: { "POST /api/v0/transfers/downloads/batches": () => json("", 404) } });
    const { client } = await load();

    await expect(client.enqueueDownloads("bob", files)).rejects.toEqual(slskdError(404, /^bob is offline$/));
  });

  it("reports a busy server", async () => {
    fakeSlskd({ apiKey: "secret", routes: { "POST /api/v0/transfers/downloads/batches": () => json("", 429) } });
    const { client } = await load();

    await expect(client.enqueueDownloads("bob", files)).rejects.toEqual(slskdError(429, /busy queueing/));
  });
});

describe("showError", () => {
  it("offers the preferences for credential problems", async () => {
    const { client, utils, raycast } = await load();
    const error = new client.SlskdError("nope", 401);

    await client.showError(error, "Couldn't Load");

    expect(utils.showFailureToast).toHaveBeenCalledWith(error, {
      title: "Couldn't Load",
      primaryAction: { title: "Open Extension Preferences", onAction: raycast.openExtensionPreferences },
    });
  });

  it("shows other errors without an action", async () => {
    const { client, utils } = await load();
    const error = new client.SlskdError("down", 0);

    await client.showError(error);

    expect(utils.showFailureToast).toHaveBeenCalledWith(error, {
      title: "Something went wrong",
      primaryAction: undefined,
    });
  });
});
