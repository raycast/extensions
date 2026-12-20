import { once } from "node:events";
import { mkdir, mkdtemp, readdir, rm, stat, utimes } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { environment, confirmAlert, OAuth } from "@raycast/api";
import { client, getTokens } from "../src/composables/WebClient";
import { fetchWithTimeout } from "../src/composables/HttpClient";

jest.mock(
  "@raycast/api",
  () => ({
    getPreferenceValues: () => ({}),
    environment: {},
    Alert: { ActionStyle: { Default: "default" } },
    confirmAlert: jest.fn(),
    OAuth: {
      PKCEClient: jest.fn(() => ({ getTokens: jest.fn(), setTokens: jest.fn() })),
      RedirectMethod: { Web: "web" },
    },
  }),
  { virtual: true },
);
jest.mock("@raycast/utils", () => ({ showFailureToast: jest.fn() }));
jest.mock("../src/composables/HttpClient", () => ({ fetchWithTimeout: jest.fn() }));

beforeEach(async () => {
  jest.clearAllMocks();
  Object.assign(environment, { supportPath: await mkdtemp(join(tmpdir(), "awork-auth-")) });
  let tokens: OAuth.TokenSet = {
    accessToken: "old",
    refreshToken: "refresh",
    updatedAt: new Date(),
    isExpired: () => true,
  };
  jest.mocked(client.getTokens).mockImplementation(async () => tokens);
  jest.mocked(client.setTokens).mockImplementation(async () => {
    tokens = { ...tokens, accessToken: "new", refreshToken: "rotated", isExpired: () => false };
  });
});
afterEach(async () => rm(environment.supportPath, { force: true, recursive: true }));

it("serializes concurrent refreshes from independent widget calls", async () => {
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce(Response.json({ access_token: "new", refresh_token: "rotated" }));
  const results = await Promise.all(Array.from({ length: 3 }, () => getTokens({ allowUserInteraction: false })));
  expect(results.map((t) => t?.accessToken)).toEqual(["new", "new", "new"]);
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  expect(client.setTokens).toHaveBeenCalledTimes(1);
  expect(confirmAlert).not.toHaveBeenCalled();
  expect(await readdir(environment.supportPath)).toEqual([]);
});

it("releases the refresh lock when the token response stalls after the headers", async () => {
  const http = jest.requireActual<typeof import("../src/composables/HttpClient")>("../src/composables/HttpClient");
  const server = createServer((_, response) => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.write('{"access_token":');
  });
  server.setTimeout(2000);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const { port } = server.address() as AddressInfo;
    let receivedHeaders = false;
    jest.mocked(fetchWithTimeout).mockImplementationOnce(async (_, options, timeoutMs) => {
      expect(timeoutMs).toBe(15000);
      const response = await http.fetchWithTimeout(`http://127.0.0.1:${port}/accounts/token`, options, 300);
      receivedHeaders = true;
      return response;
    });

    await expect(getTokens()).rejects.toMatchObject({ name: "TimeoutError" });
    expect(receivedHeaders).toBe(true);
    expect(client.setTokens).not.toHaveBeenCalled();
    expect(confirmAlert).not.toHaveBeenCalled();
    expect(await readdir(environment.supportPath)).toEqual([]);

    jest
      .mocked(fetchWithTimeout)
      .mockResolvedValueOnce(Response.json({ access_token: "new", refresh_token: "rotated" }));
    expect((await getTokens({ allowUserInteraction: false }))?.accessToken).toBe("new");
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

it("releases the lock without prompting on rejected background refreshes", async () => {
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    jest.mocked(fetchWithTimeout).mockResolvedValueOnce(new Response(null, { status: 400 }));
    expect(await getTokens({ allowUserInteraction: false })).toBeUndefined();
    expect(confirmAlert).not.toHaveBeenCalled();
    expect(await readdir(environment.supportPath)).toEqual([]);
  } finally {
    log.mockRestore();
  }
});

it.each([
  ["a server error", () => Promise.resolve(new Response(null, { status: 503 }))],
  ["no connection", () => Promise.reject(new TypeError("fetch failed"))],
])("reports %s during a background refresh instead of treating the user as signed out", async (_, respond) => {
  jest.mocked(fetchWithTimeout).mockImplementationOnce(respond);
  await expect(getTokens({ allowUserInteraction: false })).rejects.toThrow();
  expect(confirmAlert).not.toHaveBeenCalled();
  expect(client.setTokens).not.toHaveBeenCalled();
  expect(await readdir(environment.supportPath)).toEqual([]);
});

it("takes over a lock left behind by a stopped worker well before waiters give up", async () => {
  const lock = join(environment.supportPath, "oauth-refresh.lock");
  await mkdir(lock);
  const abandoned = new Date(Date.now() - 6000);
  await utimes(lock, abandoned, abandoned);
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce(Response.json({ access_token: "new", refresh_token: "rotated" }));
  const started = Date.now();
  expect((await getTokens({ allowUserInteraction: false }))?.accessToken).toBe("new");
  expect(Date.now() - started).toBeLessThan(2000);
  expect(await readdir(environment.supportPath)).toEqual([]);
});

it("keeps a slow refresh lease alive", async () => {
  const lock = join(environment.supportPath, "oauth-refresh.lock");
  let age = 0;
  jest.mocked(fetchWithTimeout).mockImplementationOnce(async () => {
    const stale = new Date(Date.now() - 6000);
    const lease = join(lock, (await readdir(lock))[0]);
    await utimes(lease, stale, stale);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    age = Date.now() - (await stat(lease)).mtimeMs;
    return Response.json({ access_token: "new", refresh_token: "rotated" });
  });
  expect((await getTokens({ allowUserInteraction: false }))?.accessToken).toBe("new");
  expect(age).toBeLessThan(5000);
});

it.each([503, 429])("does not prompt foreground users to sign in on HTTP %i", async (status) => {
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce(new Response(null, { status }));
  await expect(getTokens()).rejects.toThrow(String(status));
  expect(confirmAlert).not.toHaveBeenCalled();
  expect(client.setTokens).not.toHaveBeenCalled();
});

it("still prompts after an explicit token rejection in a foreground command", async () => {
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce(new Response(null, { status: 400 }));
  expect(await getTokens()).toBeUndefined();
  expect(confirmAlert).toHaveBeenCalledTimes(1);
});

it("never touches a replacement lease or saves the displaced worker's token", async () => {
  const lock = join(environment.supportPath, "oauth-refresh.lock");
  jest.mocked(fetchWithTimeout).mockImplementationOnce(async () => {
    await rm(lock, { recursive: true });
    await mkdir(lock);
    return Response.json({ access_token: "new", refresh_token: "rotated" });
  });
  await expect(getTokens()).rejects.toThrow();
  expect(client.setTokens).not.toHaveBeenCalled();
  expect(confirmAlert).not.toHaveBeenCalled();
  expect(await readdir(environment.supportPath)).toEqual(["oauth-refresh.lock"]);
});

it("recovers an abandoned worker's lease", async () => {
  const lease = join(environment.supportPath, "oauth-refresh.lock", "previous");
  await mkdir(lease, { recursive: true });
  const old = new Date(Date.now() - 6000);
  await utimes(lease, old, old);
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce(Response.json({ access_token: "new", refresh_token: "rotated" }));
  expect((await getTokens({ allowUserInteraction: false }))?.accessToken).toBe("new");
  expect(await readdir(environment.supportPath)).toEqual([]);
});
