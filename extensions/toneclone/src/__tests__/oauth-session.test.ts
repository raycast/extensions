import test from "node:test";
import assert from "node:assert/strict";
import { OAuthSession, type StoredTokens, type TokenResponse, type OAuthStore } from "../oauth-session";

const config = {
  clientId: "public-client",
  authorizeUrl: "https://auth.example/authorize",
  tokenUrl: "https://auth.example/token",
};
function fixture(initial?: StoredTokens) {
  let tokens = initial;
  let authorizeCount = 0;
  let removed = 0;
  const saved: TokenResponse[] = [];
  const calls: URLSearchParams[] = [];
  let response = () =>
    new Response(
      JSON.stringify({
        access_token: "access-new",
        refresh_token: "refresh-new",
        expires_in: 3600,
        token_type: "bearer",
      }),
    );
  let cancelled = false;
  const store: OAuthStore = {
    async getTokens() {
      return tokens;
    },
    async setTokens(value) {
      saved.push(value);
      tokens = { accessToken: value.access_token, refreshToken: value.refresh_token, isExpired: () => false };
    },
    async removeTokens() {
      removed++;
      tokens = undefined;
    },
    async authorizationRequest(options) {
      assert.equal(options.scope, "openid offline_access");
      assert.equal(options.clientId, "public-client");
      return { codeVerifier: "private-verifier", redirectURI: "https://raycast.com/redirect?packageName=toneclone" };
    },
    async authorize() {
      authorizeCount++;
      if (cancelled) throw new Error("Cancelled");
      return { authorizationCode: "one-time-code" };
    },
  };
  const request: typeof fetch = async (url, options) => {
    assert.equal(url, config.tokenUrl);
    assert.equal(options?.method, "POST");
    assert.ok(options?.signal);
    calls.push(new URLSearchParams(String(options?.body)));
    return response();
  };
  return {
    session: new OAuthSession(store, config, request),
    store,
    calls,
    saved,
    setResponse(fn: typeof response) {
      response = fn;
    },
    cancel() {
      cancelled = true;
    },
    get authorized() {
      return authorizeCount;
    },
    get removed() {
      return removed;
    },
  };
}
test("first sign-in exchanges the PKCE code without a client secret", async () => {
  const f = fixture();
  assert.equal(await f.session.authorize(), "access-new");
  assert.equal(f.authorized, 1);
  assert.deepEqual(Object.fromEntries(f.calls[0]), {
    client_id: "public-client",
    grant_type: "authorization_code",
    code: "one-time-code",
    code_verifier: "private-verifier",
    redirect_uri: "https://raycast.com/redirect?packageName=toneclone",
  });
  assert.equal(f.saved.length, 1);
});
test("valid tokens are reused without network or browser", async () => {
  const f = fixture({ accessToken: "existing", isExpired: () => false });
  assert.equal(await f.session.authorize(), "existing");
  assert.equal(f.calls.length, 0);
  assert.equal(f.authorized, 0);
});
test("concurrent callers share one refresh and persist rotation", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "refresh-old", isExpired: () => true });
  assert.deepEqual(await Promise.all([f.session.authorize(), f.session.authorize()]), ["access-new", "access-new"]);
  assert.equal(f.calls.length, 1);
  assert.equal(f.authorized, 0);
  assert.equal(f.calls[0].get("refresh_token"), "refresh-old");
  assert.equal(f.saved[0].refresh_token, "refresh-new");
});
test("refresh retains existing refresh token when provider omits a replacement", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "refresh-old", isExpired: () => true });
  f.setResponse(() => new Response(JSON.stringify({ access_token: "next", expires_in: 600, token_type: "Bearer" })));
  assert.equal(await f.session.authorize(), "next");
  assert.equal(f.saved[0].refresh_token, "refresh-old");
});
test("invalid refresh grant clears stale credentials then asks to sign in again", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "revoked", isExpired: () => true });
  f.setResponse(() =>
    f.calls.length === 1
      ? new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
      : new Response(JSON.stringify({ access_token: "new-login", expires_in: 600, token_type: "bearer" })),
  );
  assert.equal(await f.session.authorize(), "new-login");
  assert.equal(f.removed, 1);
  assert.equal(f.authorized, 1);
});
test("transient refresh failures retain credentials and never open a login loop", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "keep", isExpired: () => true });
  f.setResponse(() => new Response("secret-token-in-error-body", { status: 503 }));
  await assert.rejects(f.session.authorize(), /temporarily unavailable/);
  assert.equal(f.removed, 0);
  assert.equal(f.authorized, 0);
  assert.equal((await f.store.getTokens())?.refreshToken, "keep");
});
test("cancelled sign-in never exchanges or stores a token and can be retried", async () => {
  const f = fixture();
  f.cancel();
  await assert.rejects(f.session.authorize(), /Cancelled/);
  await assert.rejects(f.session.authorize(), /Cancelled/);
  assert.equal(f.authorized, 2);
  assert.equal(f.calls.length, 0);
  assert.equal(f.saved.length, 0);
});
test("expired access without refresh token requires a new authorization", async () => {
  const f = fixture({ accessToken: "expired", isExpired: () => true });
  await f.session.authorize();
  assert.equal(f.removed, 1);
  assert.equal(f.authorized, 1);
});
test("invalid code or verifier is rejected without leaking provider details", async () => {
  const f = fixture();
  f.setResponse(
    () =>
      new Response(JSON.stringify({ error: "invalid_grant", error_description: "private-verifier one-time-code" }), {
        status: 400,
      }),
  );
  await assert.rejects(f.session.authorize(), /Sign-in expired or was rejected/);
  assert.equal(f.saved.length, 0);
});
for (const body of [
  null,
  123,
  { access_token: "secret", expires_in: 0, token_type: "bearer" },
  { access_token: "", expires_in: 3600, token_type: "bearer" },
  { access_token: "secret", expires_in: 3600, token_type: "mac" },
  { access_token: "secret", expires_in: 3600, token_type: "bearer", refresh_token: 123 },
  "secret-not-json",
]) {
  test("malformed token response is not stored: " + JSON.stringify(body).replaceAll("secret", "redacted"), async () => {
    const f = fixture();
    f.setResponse(() => new Response(typeof body === "string" ? body : JSON.stringify(body)));
    await assert.rejects(f.session.authorize(), /invalid sign-in response/);
    assert.equal(f.saved.length, 0);
  });
}
test("logout cancels abandoned browser login without exchanging a late code", async () => {
  const f = fixture();
  const opened = Promise.withResolvers<void>();
  const browser = Promise.withResolvers<{ authorizationCode: string }>();
  f.store.authorize = async () => {
    opened.resolve();
    return browser.promise;
  };
  const login = assert.rejects(f.session.authorize(), /cancelled/);
  await opened.promise;
  await f.session.signOut();
  browser.resolve({ authorizationCode: "late" });
  await login;
  assert.equal(f.calls.length, 0);
  assert.equal(await f.store.getTokens(), undefined);
});
test("logout waits for an in-flight token write before clearing it", async () => {
  const f = fixture();
  const saving = Promise.withResolvers<void>();
  const done = Promise.withResolvers<void>();
  const write = f.store.setTokens;
  f.store.setTokens = async (token) => {
    saving.resolve();
    await done.promise;
    await write(token);
  };
  const login = f.session.authorize();
  await saving.promise;
  const logout = f.session.signOut();
  done.resolve();
  await Promise.all([login, logout]);
  assert.equal(await f.store.getTokens(), undefined);
});
test("network errors do not leak transport exceptions", async () => {
  const f = fixture();
  f.setResponse(() => {
    throw new Error("sensitive authorization code");
  });
  await assert.rejects(f.session.authorize(), /Unable to reach ToneClone sign-in/);
});

test("a concurrent process's rotated credentials survive invalid_grant", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "old-refresh", isExpired: () => true });
  f.setResponse(() => {
    void f.store.setTokens({ access_token: "winner", refresh_token: "rotated", expires_in: 600, token_type: "bearer" });
    return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
  });
  assert.equal(await f.session.authorize(), "winner");
  assert.equal(f.authorized, 0);
  assert.equal(f.removed, 0);
});

test("null provider error bodies produce a safe retry message", async () => {
  const f = fixture();
  f.setResponse(() => new Response("null", { status: 503 }));
  await assert.rejects(f.session.authorize(), /temporarily unavailable/);
});

for (const error_code of [
  "refresh_token_not_found",
  "session_not_found",
  "session_expired",
  "refresh_token_already_used",
]) {
  test(`Supabase ${error_code} starts a new sign-in`, async () => {
    const f = fixture({ accessToken: "old", refreshToken: "revoked", isExpired: () => true });
    f.setResponse(() =>
      f.calls.length === 1
        ? new Response(JSON.stringify({ code: 400, error_code, msg: "private provider details" }), { status: 400 })
        : new Response(JSON.stringify({ access_token: "new-login", expires_in: 600, token_type: "bearer" })),
    );
    assert.equal(await f.session.authorize(), "new-login");
    assert.equal(f.authorized, 1);
    assert.equal(f.removed, error_code === "refresh_token_already_used" ? 0 : 1);
  });
}
test("Supabase refresh_token_already_used picks up concurrently rotated credentials", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "keep", isExpired: () => true });
  f.setResponse(() => {
    setTimeout(
      () =>
        void f.store.setTokens({
          access_token: "winner",
          refresh_token: "rotated",
          expires_in: 600,
          token_type: "bearer",
        }),
      450,
    );
    return new Response(JSON.stringify({ error_code: "refresh_token_already_used" }), { status: 400 });
  });
  assert.equal(await f.session.authorize(), "winner");
  assert.equal(f.removed, 0);
  assert.equal(f.authorized, 0);
});

test("late rotation during browser recovery cannot be overwritten by the stale command", async () => {
  const f = fixture({ accessToken: "old", refreshToken: "spent", isExpired: () => true });
  f.setResponse(() =>
    f.calls.length === 1
      ? new Response(JSON.stringify({ error_code: "refresh_token_already_used" }), { status: 400 })
      : Response.json({ access_token: "loser", expires_in: 600, token_type: "bearer" }),
  );
  f.store.authorize = async () => {
    await f.store.setTokens({
      access_token: "winner",
      refresh_token: "rotated",
      expires_in: 600,
      token_type: "bearer",
    });
    return { authorizationCode: "one-time-code" };
  };
  await assert.rejects(f.session.authorize(), /Session changed/);
  assert.equal((await f.store.getTokens())?.accessToken, "winner");
  assert.equal(f.removed, 0);
});
