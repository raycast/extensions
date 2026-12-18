import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

test("getCursorNotConfiguredMessage distinguishes non-JWT tokens from missing tokens", async () => {
  const { getCursorNotConfiguredMessage } = await import("./fetcher.ts");

  // No token at all — standard "not configured" message
  assert.equal(
    getCursorNotConfiguredMessage(null),
    "Cursor is not configured. Sign in to Cursor, or paste a cursor.com Cookie header in extension settings.",
  );

  // JWT token that failed for another reason (e.g. expired) — standard message
  const jwt = `header.${Buffer.from(JSON.stringify({ sub: "auth0|user", exp: 123 })).toString("base64url")}.sig`;
  assert.equal(
    getCursorNotConfiguredMessage(jwt),
    "Cursor is not configured. Sign in to Cursor, or paste a cursor.com Cookie header in extension settings.",
  );

  // Non-JWT token (Cursor 3.27+ format) — helpful message pointing to Cookie header fallback
  const nonJwt = "YWJjOjEyMzp4eXo6dG9rZW4=";
  const message = getCursorNotConfiguredMessage(nonJwt);
  assert.ok(message.includes("not supported"), `expected "not supported" in: ${message}`);
  assert.ok(message.includes("Cookie header"), `expected "Cookie header" in: ${message}`);
});

test("Cursor reports unsupported Windows database tokens when auth.json is absent without accepting them", async () => {
  const { readCursorAppAccessToken, resolveCursorAppAuthSession } = await import("./auth.ts");
  const { getCursorNotConfiguredMessage } = await import("./fetcher.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-unsupported-db-"));
  const dbPath = path.join(dir, "state.vscdb");
  const authFilePath = path.join(dir, "auth.json");
  const token = "YWJjOjEyMzp4eXo6dG9rZW4=";
  const database = new DatabaseSync(dbPath);
  database.exec("CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT)");
  database.prepare("INSERT INTO ItemTable VALUES (?, ?)").run("cursorAuth/accessToken", token);
  database.close();
  try {
    assert.equal(resolveCursorAppAuthSession({ dbPath, authFilePath, platform: "win32" }), null);
    const appToken = readCursorAppAccessToken(dbPath, authFilePath, "win32");
    assert.equal(appToken, token);
    assert.match(getCursorNotConfiguredMessage(appToken), /not supported/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test(
  "fetchCursorUsage reads unsupported macOS credentials only once and sends no requests",
  { skip: process.platform === "win32" },
  async (t) => {
    const { fetchCursorUsage } = await import("./fetcher.ts");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-single-read-"));
    const dbPath = path.join(dir, "state.vscdb");
    const previousDbPath = process.env.TEST_CURSOR_STATE_DB_PATH;
    fs.writeFileSync(dbPath, "database fixture");
    const readDatabase = t.mock.method(childProcess, "execFileSync", () => "YWJjOjEyMzp4eXo6dG9rZW4=\n");
    const fetch = t.mock.method(globalThis, "fetch", () => {
      throw new Error("Unsupported tokens must not be sent to Cursor");
    });
    syncBuiltinESMExports();
    try {
      process.env.TEST_CURSOR_STATE_DB_PATH = dbPath;
      const { usage, error } = await fetchCursorUsage();
      assert.equal(usage, null);
      assert.equal(error?.type, "not_configured");
      assert.match(error?.message ?? "", /not supported/);
      assert.equal(readDatabase.mock.callCount(), 1);
      assert.equal(fetch.mock.callCount(), 0);
    } finally {
      if (previousDbPath === undefined) delete process.env.TEST_CURSOR_STATE_DB_PATH;
      else process.env.TEST_CURSOR_STATE_DB_PATH = previousDbPath;
      t.mock.restoreAll();
      syncBuiltinESMExports();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

function makeJwt(payload: Record<string, unknown>): string {
  return `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
}

/** Serves Cursor's endpoints from `routes` (by path) and records the paths asked for. */
function mockCursorFetch(
  t: { mock: { method: typeof test.mock.method } },
  routes: Record<string, { status?: number; body: unknown }>,
): string[] {
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL) => {
    const { pathname } = new URL(String(input));
    paths.push(pathname);
    const route = routes[pathname] ?? { status: 404, body: {} };
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  });
  return paths;
}

async function withoutProxy(run: () => Promise<void>): Promise<void> {
  const previous = process.env.NO_PROXY;
  process.env.NO_PROXY = "*";
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.NO_PROXY;
    else process.env.NO_PROXY = previous;
  }
}

test(
  "fetchCursorUsage reports an expired Cursor sign-in without sending it",
  { skip: process.platform === "win32" },
  async (t) => {
    const { fetchCursorUsage } = await import("./fetcher.ts");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-expired-"));
    const dbPath = path.join(dir, "state.vscdb");
    const previousDbPath = process.env.TEST_CURSOR_STATE_DB_PATH;
    fs.writeFileSync(dbPath, "database fixture");
    const token = makeJwt({ sub: "auth0|user_123", exp: Math.floor(Date.now() / 1000) - 10 });
    t.mock.method(childProcess, "execFileSync", () => `${token}\n`);
    const fetch = t.mock.method(globalThis, "fetch", () => {
      throw new Error("Expired tokens must not be sent to Cursor");
    });
    syncBuiltinESMExports();
    try {
      process.env.TEST_CURSOR_STATE_DB_PATH = dbPath;
      const { usage, error } = await fetchCursorUsage();
      assert.equal(usage, null);
      assert.deepEqual(error, {
        type: "unauthorized",
        message: "Cursor sign-in expired. Open Cursor to renew it.",
        hint: "After signing in, press ⌘R to check again.",
      });
      assert.equal(fetch.mock.callCount(), 0);
    } finally {
      if (previousDbPath === undefined) delete process.env.TEST_CURSOR_STATE_DB_PATH;
      else process.env.TEST_CURSOR_STATE_DB_PATH = previousDbPath;
      t.mock.restoreAll();
      syncBuiltinESMExports();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("fetchCursorUsage reads a 403 as a rejected sign-in with the sign-in hint", async (t) => {
  const { fetchCursorUsage } = await import("./fetcher.ts");
  mockCursorFetch(t, { "/api/usage-summary": { status: 403, body: { error: "forbidden" } } });
  await withoutProxy(async () => {
    const { usage, error } = await fetchCursorUsage("WorkosCursorSessionToken=opaque", { readIdentity: false });
    assert.equal(usage, null);
    assert.equal(error?.type, "unauthorized");
    assert.match(error?.message ?? "", /rejected the sign-in/);
    assert.equal(error?.hint, "After signing in, press ⌘R to check again.");
  });
});

test("fetchCursorUsage reads request counts only when the summary has no meter", async (t) => {
  const { fetchCursorUsage } = await import("./fetcher.ts");
  const cookie = `WorkosCursorSessionToken=user_123%3A%3A${makeJwt({ sub: "auth0|user_123", exp: 1 })}`;
  const requests = { "gpt-4": { numRequests: 50, maxRequestUsage: 500 } };

  await withoutProxy(async () => {
    const withMeter = mockCursorFetch(t, {
      "/api/usage-summary": { body: { individualUsage: { plan: { totalPercentUsed: 30 } } } },
      "/api/usage": { body: requests },
    });
    const metered = await fetchCursorUsage(cookie, { readIdentity: false, identity: { email: "a@example.com" } });
    assert.equal(metered.usage?.total.usedPercent, 30);
    assert.equal(metered.usage?.accountEmail, "a@example.com");
    assert.deepEqual(withMeter, ["/api/usage-summary"]);
    t.mock.restoreAll();

    const withoutMeter = mockCursorFetch(t, {
      "/api/usage-summary": { body: { membershipType: "enterprise" } },
      "/api/auth/me": { body: { email: "b@example.com", name: "B", sub: "user_123" } },
      "/api/usage": { body: requests },
    });
    const legacy = await fetchCursorUsage(cookie);
    assert.equal(legacy.usage?.total.usedPercent, 10);
    assert.equal(legacy.usage?.accountEmail, "b@example.com");
    assert.deepEqual(withoutMeter.sort(), ["/api/auth/me", "/api/usage", "/api/usage-summary"]);
    t.mock.restoreAll();

    mockCursorFetch(t, { "/api/usage-summary": { body: {} } });
    const empty = await fetchCursorUsage("opaque=cookie", { readIdentity: false });
    assert.equal(empty.usage, null);
    assert.equal(empty.error?.type, "parse_error");
  });
});

test("cursorAuthKey stays the same when Cursor renews its token", async () => {
  const { cursorAuthKey, resolveCursorCredential } = await import("./fetcher.ts");
  const now = Math.floor(Date.now() / 1000);
  const first = makeJwt({ sub: "auth0|user_123", exp: now + 3600, iat: 1 });
  const renewed = makeJwt({ sub: "auth0|user_123", exp: now + 7200, iat: 2 });

  const key = cursorAuthKey(resolveCursorCredential(undefined, first));
  assert.equal(key, cursorAuthKey(resolveCursorCredential(undefined, renewed)));
  assert.ok(!key.includes(first));
  assert.equal(key, cursorAuthKey(resolveCursorCredential(`WorkosCursorSessionToken=user_123%3A%3A${renewed}`)));
  assert.equal(cursorAuthKey(resolveCursorCredential("opaque=cookie")), "opaque=cookie");
  assert.equal(cursorAuthKey(null), "");
});

test("opaque cookies reuse the saved subject and propagate a legacy meter rate limit", async (t) => {
  const { fetchCursorUsage } = await import("./fetcher.ts");
  await withoutProxy(async () => {
    const paths = mockCursorFetch(t, { "/api/usage-summary": { body: {} }, "/api/usage": { status: 429, body: {} } });
    const result = await fetchCursorUsage("opaque=cookie", { readIdentity: false, identity: { sub: "user" } });
    assert.equal(result.error?.type, "rate_limited");
    assert.deepEqual(paths, ["/api/usage-summary", "/api/usage"]);
  });
});
