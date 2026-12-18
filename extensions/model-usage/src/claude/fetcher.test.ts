import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("resolveClaudeCredentialsPaths prefers CLAUDE_CONFIG_DIR and keeps the default fallback", async () => {
  const { resolveClaudeCredentialsPaths } = await import("./fetcher.ts");

  assert.deepEqual(resolveClaudeCredentialsPaths({ CLAUDE_CONFIG_DIR: "/tmp/custom-claude" }), [
    path.resolve("/tmp/custom-claude", ".credentials.json"),
    path.join(os.homedir(), ".claude", ".credentials.json"),
  ]);
});

test("resolveClaudeCredentialsPaths uses the default Claude config dir when CLAUDE_CONFIG_DIR is blank", async () => {
  const { resolveClaudeCredentialsPaths } = await import("./fetcher.ts");

  assert.deepEqual(resolveClaudeCredentialsPaths({ CLAUDE_CONFIG_DIR: "   " }), [
    path.join(os.homedir(), ".claude", ".credentials.json"),
  ]);
});

test("resolveClaudeCredentialsPaths de-duplicates CLAUDE_CONFIG_DIR when it matches the default dir", async () => {
  const { resolveClaudeCredentialsPaths } = await import("./fetcher.ts");

  assert.deepEqual(resolveClaudeCredentialsPaths({ CLAUDE_CONFIG_DIR: path.join(os.homedir(), ".claude/") }), [
    path.join(os.homedir(), ".claude", ".credentials.json"),
  ]);
});

function writeClaudeConfig(configDir: string, oauthAccount: Record<string, unknown> | null): void {
  fs.writeFileSync(
    path.join(configDir, ".claude.json"),
    JSON.stringify(oauthAccount === null ? { projects: {} } : { projects: {}, oauthAccount }),
    "utf-8",
  );
}

function makeClaudeHome(dirName: string, oauth: Record<string, unknown> | null): { parent: string; configDir: string } {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "claude-home-test-"));
  const configDir = path.join(parent, dirName);
  fs.mkdirSync(configDir, { recursive: true });
  if (oauth !== null) {
    fs.writeFileSync(
      path.join(configDir, ".credentials.json"),
      `${JSON.stringify({ claudeAiOauth: oauth }, null, 2)}\n`,
      "utf-8",
    );
  }
  return { parent, configDir };
}

const VALID_OAUTH = {
  accessToken: "access-token-1",
  refreshToken: "refresh-token-1",
  expiresAt: 4102444800000,
  scopes: ["user:inference", "user:profile"],
  subscriptionType: "max",
  rateLimitTier: "default_claude_max_5x",
};

test("listClaudeOAuthAccounts reads an explicit config dir and labels it from the directory name", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-personal", VALID_OAUTH);

  try {
    const accounts = await listClaudeOAuthAccounts({ configDir });

    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].label, "personal");
    assert.equal(accounts[0].token, "access-token-1");
    assert.equal(accounts[0].scopeError, null);
    assert.equal(accounts[0].credentials.subscriptionType, "max");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("listClaudeOAuthAccounts labels the stock .claude directory as Default", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude", VALID_OAUTH);

  try {
    assert.equal((await listClaudeOAuthAccounts({ configDir }))[0].label, "Default");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("listClaudeOAuthAccounts returns no accounts when the credentials file is missing", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-empty", null);

  try {
    assert.deepEqual(await listClaudeOAuthAccounts({ configDir }), []);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("listClaudeOAuthAccounts skips a credentials file that is not parseable", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-broken", null);
  fs.writeFileSync(path.join(configDir, ".credentials.json"), "{ not json", "utf-8");

  try {
    assert.deepEqual(await listClaudeOAuthAccounts({ configDir }), []);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("listClaudeOAuthAccounts keeps an account missing the user:profile scope and reports the error", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-work", {
    ...VALID_OAUTH,
    scopes: ["user:inference"],
  });

  try {
    const accounts = await listClaudeOAuthAccounts({ configDir });

    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].label, "work");
    assert.equal(accounts[0].scopeError?.type, "missing_scope");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("dedupeClaudeAccounts drops later accounts that repeat an access token", async () => {
  const { dedupeClaudeAccounts } = await import("./fetcher.ts");

  const accounts = [
    { id: "a", label: "personal", token: "shared", credentials: {}, scopeError: null },
    { id: "b", label: "mirror", token: "shared", credentials: {}, scopeError: null },
    { id: "c", label: "work", token: "other", credentials: {}, scopeError: null },
  ] as unknown as Parameters<typeof dedupeClaudeAccounts>[0];

  assert.deepEqual(
    dedupeClaudeAccounts(accounts).map((account) => account.label),
    ["personal", "work"],
  );
});

test("claudeKeychainService uses the bare service name for the default Claude home", async () => {
  const { claudeKeychainService } = await import("./fetcher.ts");

  assert.equal(claudeKeychainService("/Users/someone/.claude", "/Users/someone"), "Claude Code-credentials");
  assert.equal(claudeKeychainService("~/.claude", "/Users/someone"), "Claude Code-credentials");
});

test("claudeKeychainService derives the per-profile suffix from the config dir path", async () => {
  const { claudeKeychainService } = await import("./fetcher.ts");

  // Fixed SHA-256 fixtures for native absolute paths, including the observed macOS suffixes
  const home = process.platform === "win32" ? "C:\\Users\\someone" : "/Users/someone";
  assert.equal(
    claudeKeychainService(path.join(home, ".claude-work"), home),
    process.platform === "win32" ? "Claude Code-credentials-9b594df7" : "Claude Code-credentials-18cc900a",
  );
  assert.equal(
    claudeKeychainService(path.join(home, ".claude-personal"), home),
    process.platform === "win32" ? "Claude Code-credentials-6eb81ddd" : "Claude Code-credentials-c160e579",
  );
});

test("listClaudeOAuthAccounts prefers the Keychain credential over a stale credentials file", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-work", { ...VALID_OAUTH, accessToken: "stale-file-token" });

  try {
    const accounts = await listClaudeOAuthAccounts({
      configDir,
      readKeychain: () => JSON.stringify({ claudeAiOauth: { ...VALID_OAUTH, accessToken: "fresh-keychain-token" } }),
    });

    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].token, "fresh-keychain-token");
    assert.equal(accounts[0].credentials.source, "keychain");
    assert.equal(accounts[0].label, "work");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("listClaudeOAuthAccounts falls back to the credentials file when the Keychain has nothing", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-work", { ...VALID_OAUTH, accessToken: "file-token" });

  try {
    const accounts = await listClaudeOAuthAccounts({
      configDir,
      readKeychain: () => null,
    });

    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].token, "file-token");
    assert.equal(accounts[0].credentials.source, "file");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("Claude reads the correct Keychain item and drops renewal credentials", async () => {
  const { listClaudeOAuthAccounts, claudeKeychainService } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-work", null);
  try {
    const [account] = await listClaudeOAuthAccounts({
      configDir,
      readKeychain: (service) => {
        assert.equal(service, claudeKeychainService(configDir));
        return JSON.stringify({ claudeAiOauth: VALID_OAUTH });
      },
    });
    assert.equal(account.token, VALID_OAUTH.accessToken);
    assert.doesNotMatch(JSON.stringify(account), /refresh-token-1|refreshToken|"raw"/);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("expired file credentials prompt for Claude Code without any requests or writes", async (t) => {
  const { listClaudeOAuthAccounts, fetchClaudeUsage } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-work", { ...VALID_OAUTH, expiresAt: Date.now() - 1000 });
  const file = path.join(configDir, ".credentials.json");
  const original = fs.readFileSync(file, "utf8");
  const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  try {
    const [account] = await listClaudeOAuthAccounts({ configDir, readKeychain: () => null });
    assert.doesNotMatch(JSON.stringify(account), /refresh-token-1|refreshToken|"raw"/);
    const result = await fetchClaudeUsage(account.credentials, null, { readLimitResets: true });
    assert.equal(result.error?.type, "unauthorized");
    assert.match(result.error!.message, /Open Claude Code/);
    assert.equal(request.mock.callCount(), 0);
    assert.equal(fs.readFileSync(file, "utf8"), original);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("a rejected Claude sign-in triggers no token exchange, retry or reset lookup", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  const result = await fetchClaudeUsage({ ...VALID_OAUTH, source: "keychain" }, null, { readLimitResets: true });
  assert.equal(result.error?.type, "unauthorized");
  assert.match(result.error!.message, /Open Claude Code/);
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, "https://api.anthropic.com/api/oauth/usage");
  assert.equal(options.method, "GET");
  assert.doesNotMatch(JSON.stringify(options), /refresh-token-1/);
});

test("dedupeClaudeAccounts collapses config dirs that resolve to the same directory", async () => {
  const { dedupeClaudeAccounts } = await import("./fetcher.ts");

  // `~/.claude` symlinked to `~/.claude-profile` is one account reached two
  // ways. Each path has its own Keychain item, so the tokens differ and token
  // de-duplication alone cannot catch it.
  const accounts = [
    { id: "a", label: "Default", token: "token-from-bare-service", configDir: "/home/u/.claude-profile" },
    { id: "b", label: "profile", token: "token-from-suffixed-service", configDir: "/home/u/.claude-profile" },
    { id: "c", label: "work", token: "work-token", configDir: "/home/u/.claude-work" },
  ] as unknown as Parameters<typeof dedupeClaudeAccounts>[0];

  assert.deepEqual(
    dedupeClaudeAccounts(accounts).map((account) => account.label),
    ["Default", "work"],
  );
});

test("readClaudeAccountIdentity pulls the signed-in account out of .claude.json", async () => {
  const { readClaudeAccountIdentity } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude", VALID_OAUTH);
  writeClaudeConfig(configDir, {
    accountUuid: "account-1",
    organizationUuid: "org-1",
    emailAddress: "someone@example.com",
    displayName: "someone",
    organizationName: "Example Org",
  });

  try {
    assert.deepEqual(readClaudeAccountIdentity(configDir), {
      accountUuid: "account-1",
      organizationUuid: "org-1",
      email: "someone@example.com",
      displayName: "someone",
      organizationName: "Example Org",
    });
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("readClaudeAccountIdentity returns null when the config has no signed-in account", async () => {
  const { readClaudeAccountIdentity } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude", VALID_OAUTH);
  writeClaudeConfig(configDir, null);

  try {
    assert.equal(readClaudeAccountIdentity(configDir), null);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("the stock .claude home is labelled by its account instead of the generic Default", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude", VALID_OAUTH);
  writeClaudeConfig(configDir, { emailAddress: "someone@example.com", displayName: "someone" });

  try {
    const [account] = await listClaudeOAuthAccounts({ configDir, readKeychain: () => null });

    assert.equal(account.label, "someone");
    assert.equal(account.identity?.email, "someone@example.com");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("the stock home falls back to the email local part when the account has no display name", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude", VALID_OAUTH);
  writeClaudeConfig(configDir, { emailAddress: "no.display.name@example.com" });

  try {
    const [account] = await listClaudeOAuthAccounts({ configDir, readKeychain: () => null });

    assert.equal(account.label, "no.display.name");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("a named config dir keeps its directory label even when an account identity is available", async () => {
  const { listClaudeOAuthAccounts } = await import("./fetcher.ts");
  const { parent, configDir } = makeClaudeHome(".claude-work", VALID_OAUTH);
  writeClaudeConfig(configDir, { emailAddress: "work@example.com", displayName: "Someone Else" });

  try {
    const [account] = await listClaudeOAuthAccounts({ configDir, readKeychain: () => null });

    assert.equal(account.label, "work");
    assert.equal(account.identity?.email, "work@example.com");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("fetchClaudeUsage accepts missing or null five-hour windows and preserves weekly data", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  for (const five_hour of [undefined, null]) {
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({
        five_hour,
        seven_day: { utilization: 21 },
        seven_day_sonnet: { utilization: 30 },
        extra_usage: { is_enabled: true, monthly_limit: 1000, used_credits: 200 },
      }),
    );
    const { usage, error } = await fetchClaudeUsage({ accessToken: "test-token" });
    assert.equal(error, null);
    assert.ok(usage);
    assert.equal(usage.fiveHour, null);
    assert.equal(usage.sevenDay?.percentageRemaining, 79);
    assert.equal(usage.modelWindows.sonnet.percentageRemaining, 70);
    assert.equal(usage.extraUsage?.used, 2);
  }
});

test("fetchClaudeUsage tolerates both windows absent without implying unlimited usage", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  t.mock.method(globalThis, "fetch", async () => Response.json({ five_hour: null, seven_day: null }));
  const { usage, error } = await fetchClaudeUsage({ accessToken: "test-token" });
  assert.equal(error, null);
  assert.ok(usage);
  assert.equal(usage.fiveHour, null);
  assert.equal(usage.sevenDay, null);
});

test("fetchClaudeUsage preserves valid five-hour windows including exhausted quota", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  for (const utilization of [0, 100]) {
    t.mock.method(globalThis, "fetch", async () => Response.json({ five_hour: { utilization } }));
    const { usage, error } = await fetchClaudeUsage({ accessToken: "test-token" });
    assert.equal(error, null);
    assert.equal(usage?.fiveHour?.percentageRemaining, 100 - utilization);
    assert.equal(usage?.sevenDay, null);
  }
});

test("fetchClaudeUsage rejects malformed response bodies and present invalid windows", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  for (const body of [null, [], "invalid", { five_hour: {} }, { seven_day: { utilization: "bad" } }]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(body));
    const { usage, error } = await fetchClaudeUsage({ accessToken: "test-token" });
    assert.equal(usage, null);
    assert.equal(error?.type, "parse_error");
  }
});

test("parseClaudeResetGrants repeats each live grant's expiry once per reset left", async () => {
  const { parseClaudeResetGrants } = await import("./fetcher.ts");
  const now = Date.parse("2026-12-14T12:00:00Z");
  const data = {
    cedar_ember: {
      eligible: true,
      grants: [
        { id: "a", resets_left: 3, ends_at: "2026-12-15T12:00:00Z" },
        { id: "b", resets_left: 1, ends_at: "2026-12-20T00:00:00Z" },
        { id: "c", resets_left: 0, ends_at: "2026-12-20T00:00:00Z" },
        { id: "d", resets_left: 2, ends_at: "2026-12-01T00:00:00Z" },
      ],
    },
  };
  assert.deepEqual(parseClaudeResetGrants(data, now), [
    "2026-12-15T12:00:00.000Z",
    "2026-12-15T12:00:00.000Z",
    "2026-12-15T12:00:00.000Z",
    "2026-12-20T00:00:00.000Z",
  ]);
  assert.deepEqual(parseClaudeResetGrants({ cedar_ember: { eligible: false } }, now), []);
  assert.equal(parseClaudeResetGrants({ cedar_ember: null }, now), null);
  assert.equal(parseClaudeResetGrants({ cedar_ember: { eligible: true, grants: [{ resets_left: 1 }] } }, now), null);
});

test("parseClaudeExtraUsage scales by decimal_places and keeps spend without a monthly cap", async () => {
  const { parseClaudeExtraUsage } = await import("./fetcher.ts");
  assert.deepEqual(parseClaudeExtraUsage({ is_enabled: true, monthly_limit: 5000, used_credits: 1234 }), {
    used: 12.34,
    limit: 50,
    currency: "USD",
  });
  assert.deepEqual(
    parseClaudeExtraUsage({
      is_enabled: true,
      monthly_limit: 50000,
      used_credits: 1234,
      decimal_places: 3,
      currency: "eur",
    }),
    { used: 1.234, limit: 50, currency: "EUR" },
  );
  for (const monthly_limit of [undefined, null, 0]) {
    assert.deepEqual(parseClaudeExtraUsage({ is_enabled: true, monthly_limit, used_credits: 250 }), {
      used: 2.5,
      limit: null,
      currency: "USD",
    });
  }
  assert.equal(parseClaudeExtraUsage({ is_enabled: false, monthly_limit: 5000, used_credits: 1 }), null);
  assert.equal(parseClaudeExtraUsage(null), null);
});

test("parseClaudeResetsAt reads ISO strings and epoch seconds or milliseconds", async () => {
  const { parseClaudeResetsAt } = await import("./fetcher.ts");
  const iso = "2026-12-18T05:00:00.000Z";
  const seconds = Date.parse(iso) / 1000;
  assert.equal(parseClaudeResetsAt("2026-12-18T05:00:00Z"), iso);
  assert.equal(parseClaudeResetsAt(seconds), iso);
  assert.equal(parseClaudeResetsAt(seconds * 1000), iso);
  assert.equal(parseClaudeResetsAt(String(seconds)), iso);
  for (const bad of [undefined, null, "", "soon", Number.NaN, {}]) assert.equal(parseClaudeResetsAt(bad), null);
});

test("fetchClaudeUsage reads numeric resets_at on windows and scoped limits", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  const resetsAt = Math.floor(Date.now() / 1000) + 2 * 60 * 60;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      five_hour: { utilization: 10, resets_at: resetsAt },
      seven_day: { utilization: 20, resets_at: resetsAt * 1000 },
      limits: [{ kind: "weekly_scoped", percent: 5, resets_at: resetsAt, scope: { model: { display_name: "Fable" } } }],
    }),
  );
  const { usage } = await fetchClaudeUsage({ accessToken: "test-token" });
  const expected = new Date(resetsAt * 1000).toISOString();
  assert.equal(usage?.fiveHour?.resetsAt, expected);
  assert.equal(usage?.sevenDay?.resetsAt, expected);
  assert.equal(usage?.modelWindows.fable.resetsAt, expected);
  assert.match(usage?.fiveHour?.resetsIn ?? "", /^1h 59m|^2h$/);
});

test("fetchClaudeUsage passes on Retry-After for rate limits and maps 5xx to server errors", async (t) => {
  const { fetchClaudeUsage } = await import("./fetcher.ts");
  const before = Date.now();
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("{}", { status: 429, headers: { "retry-after": "120" } }),
  );
  const limited = await fetchClaudeUsage({ accessToken: "test-token" });
  assert.equal(limited.error?.type, "rate_limited");
  assert.ok(limited.error?.retryAt && limited.error.retryAt >= before + 120_000);

  for (const status of [500, 502, 503, 504]) {
    t.mock.method(globalThis, "fetch", async () => new Response("oops", { status }));
    const { usage, error } = await fetchClaudeUsage({ accessToken: "test-token" });
    assert.equal(usage, null);
    assert.equal(error?.type, "server_error");
    assert.equal(error?.message, `Claude had a problem (HTTP ${status}). Try again later.`);
    assert.equal(error?.retryAt, undefined);
  }
});
