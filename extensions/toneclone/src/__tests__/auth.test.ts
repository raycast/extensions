import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks, createRequire } from "node:module";
const fixture = new URL("./fixtures/raycast.cjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api") return { url: fixture, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const load = createRequire(import.meta.url);
const { state } = load("./fixtures/raycast.cjs");
const { authorize, signOut, rejectCredential } = load("../auth.ts");
const jwt = (sub: string) => "header." + Buffer.from(JSON.stringify({ sub })).toString("base64url") + ".signature";
beforeEach((t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  state.preferences = { apiKey: "", apiUrl: "https://api.toneclone.ai" };
  state.storage.clear();
  state.tokens = undefined;
  state.oauthRequests = 0;
  state.removedTokens = 0;
});
test("explicit API key takes precedence and never invokes browser OAuth", async () => {
  state.preferences.apiKey = " tc_fallback_secret ";
  assert.equal(await authorize(), "tc_fallback_secret");
  assert.equal(state.oauthRequests, 0);
  assert.equal(
    JSON.stringify([...state.storage]),
    JSON.stringify([...state.storage]).replace("tc_fallback_secret", "REDACTED"),
  );
});
test("browser credentials cannot be sent to a custom API origin", async () => {
  state.preferences.apiUrl = "https://example.com";
  state.tokens = { accessToken: jwt("account-a"), isExpired: () => false };
  await assert.rejects(authorize(), /custom API URL/);
  state.preferences.apiKey = "tc_custom";
  assert.equal(await authorize(), "tc_custom");
});
test("account changes clear remembered personas; same-account token renewal preserves them", async () => {
  state.tokens = { accessToken: jwt("account-a"), isExpired: () => false };
  await authorize();
  state.storage.set("toneclone-preferences", "saved-a");
  await authorize();
  assert.equal(state.storage.get("toneclone-preferences"), "saved-a");
  state.tokens = { accessToken: jwt("account-b"), isExpired: () => false };
  await authorize();
  assert.equal(state.storage.get("toneclone-preferences"), undefined);
});
test("rejected OAuth credentials are cleared for explicit reauthentication", async () => {
  state.tokens = { accessToken: jwt("account-a"), isExpired: () => false };
  await authorize();
  await rejectCredential(state.tokens.accessToken);
  assert.equal(state.tokens, undefined);
  assert.equal(state.storage.size, 0);
  assert.equal(state.oauthRequests, 0);
});
test("API-key rejection does not alter an existing OAuth session", async () => {
  state.preferences.apiKey = "tc_fallback";
  state.tokens = { accessToken: "existing", isExpired: () => false };
  await rejectCredential(state.tokens.accessToken);
  assert.equal(state.tokens.accessToken, "existing");
  assert.equal(state.removedTokens, 0);
});
test("logout clears OAuth and legacy credentials and explains manual key removal", async () => {
  state.preferences.apiKey = "tc_fallback";
  state.tokens = { accessToken: "existing", isExpired: () => false };
  state.storage.set("toneclone-api-key", "legacy-secret");
  await assert.rejects(signOut(), /remove it in ToneClone extension preferences/);
  assert.equal(state.tokens, undefined);
  assert.equal(state.storage.size, 0);
});

test("new OAuth accounts bootstrap before identity is cached; a failed bootstrap can retry", async (t) => {
  state.tokens = { accessToken: jwt("new-account"), isExpired: () => false };
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(String(url));
    return new Response("{}", { status: calls.length === 1 ? 503 : 200 });
  });
  await assert.rejects(authorize(), /account setup/);
  assert.equal(state.storage.size, 0);
  await authorize();
  assert.deepEqual(calls, ["https://api.toneclone.ai/user", "https://api.toneclone.ai/user"]);
});

test("bootstrap 401 removes only the rejected credential and Retry reopens OAuth", async (t) => {
  state.tokens = { accessToken: jwt("new"), isExpired: () => false };
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 401 }));
  await assert.rejects(authorize(), /rejected/);
  assert.equal(state.removedTokens, 1);
  assert.equal(state.storage.size, 0);
  await assert.rejects(authorize(), /authenticate/);
  assert.equal(state.oauthRequests, 1);
});

test("late bootstrap rejection preserves a rotated session", async (t) => {
  state.tokens = { accessToken: jwt("old"), isExpired: () => false };
  t.mock.method(globalThis, "fetch", async () => {
    state.tokens = { accessToken: jwt("new"), isExpired: () => false };
    return new Response("{}", { status: 401 });
  });
  await assert.rejects(authorize(), /rejected/);
  assert.equal(state.removedTokens, 0);
  assert.equal(state.tokens.accessToken, jwt("new"));
});

test("disabled history ignores previous choices and does not write new ones", async () => {
  const prefs = load("../preferences.ts");
  await prefs.saveDomainPersona("generate-browser", "https://example.org/private", "old");
  await prefs.savePersonaKnowledgeCards("a", ["one"]);
  await prefs.saveAppPersona("generate", "TextEdit", "old");
  await prefs.saveLastPersona("generate", "old");
  const before = state.storage.get("toneclone-preferences");
  assert.ok(before);
  state.preferences.rememberSelections = false;
  await prefs.saveDomainPersona("generate-browser", "https://example.org", "new");
  await prefs.saveAppPersona("generate", "TextEdit", "new");
  await prefs.saveLastPersona("generate", "new");
  await prefs.savePersonaKnowledgeCards("a", ["two"]);
  assert.equal(state.storage.get("toneclone-preferences"), before);
  assert.equal(await prefs.getDomainPersona("generate-browser", "https://example.org"), undefined);
  assert.equal(await prefs.getAppPersona("generate", "TextEdit"), undefined);
  assert.equal(await prefs.getLastPersona("generate"), undefined);
  assert.deepEqual(await prefs.getPersonaKnowledgeCards("a", ["one", "two"]), ["one", "two"]);
});

test("late API and upload rejections do not evict newer browser credentials", async (t) => {
  const { api } = load("../api.ts");
  const old = jwt("old"),
    fresh = jwt("fresh");
  t.mock.method(globalThis, "fetch", async (url) => {
    if (new URL(url).pathname === "/user") return Response.json({});
    state.tokens = { accessToken: fresh, isExpired: () => false };
    return new Response("{}", { status: 401 });
  });
  for (const call of [() => api.getPersonas(), () => api.uploadFile(new File(["test"], "sample.txt"))]) {
    state.tokens = { accessToken: old, isExpired: () => false };
    await assert.rejects(call(), /authentication expired/);
    assert.equal(state.tokens.accessToken, fresh);
    assert.equal(state.removedTokens, 0);
  }
});

test("disabling history clears prior choices on next connection", async () => {
  state.preferences.apiKey = "tc_fixture";
  await authorize();
  state.storage.set("toneclone-preferences", "old");
  state.preferences.rememberSelections = false;
  await authorize();
  assert.equal(state.storage.get("toneclone-preferences"), undefined);
});
