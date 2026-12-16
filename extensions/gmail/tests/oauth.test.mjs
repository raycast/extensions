import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function loadOAuthModule({ clientid, authorizationRequestImpl, getTokensImpl } = {}) {
  const oauthPath = path.resolve(import.meta.dirname, "../src/lib/oauth.ts");
  const source = fs.readFileSync(oauthPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
  });

  let authorizationRequestCalls = 0;
  const mockApi = {
    getPreferenceValues: () => ({ clientid }),
    OAuth: {
      RedirectMethod: { AppURI: "app-uri", ClientIdMetadataDocument: "cid" },
      PKCEClient: class {
        async getTokens() {
          return getTokensImpl ? getTokensImpl() : undefined;
        }
        async setTokens() {}
        async removeTokens() {}
        async authorizationRequest(opts) {
          authorizationRequestCalls++;
          if (authorizationRequestImpl) {
            return authorizationRequestImpl(opts);
          }
          return { codeVerifier: "verifier", redirectURI: "raycast://oauth", state: "state" };
        }
        async authorize() {
          return { authorizationCode: "code" };
        }
      },
    },
  };

  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "@raycast/api") return mockApi;
    if (request === "cross-fetch") return { __esModule: true, default: async () => ({ ok: true, json: async () => ({ access_token: "tok" }) }) };
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const mod = { exports: {} };
    const fn = new Function("exports", "require", "module", outputText);
    fn(mod.exports, Module.createRequire(oauthPath), mod);
    return { ...mod.exports, getAuthorizationRequestCalls: () => authorizationRequestCalls };
  } finally {
    Module._load = originalLoad;
  }
}

test("OAuthClientId trims whitespace and handles undefined", () => {
  assert.equal(loadOAuthModule({ clientid: undefined }).OAuthClientId(), "");
  assert.equal(loadOAuthModule({ clientid: "" }).OAuthClientId(), "");
  assert.equal(loadOAuthModule({ clientid: "   " }).OAuthClientId(), "");
  assert.equal(loadOAuthModule({ clientid: "  abc.apps.googleusercontent.com  " }).OAuthClientId(), "abc.apps.googleusercontent.com");
});

test("authorize throws MissingOAuthClientIdError before calling authorizationRequest when clientid is missing or blank", async () => {
  for (const clientid of [undefined, "", "   "]) {
    const mod = loadOAuthModule({ clientid });
    await assert.rejects(() => mod.authorize(), (err) => err instanceof mod.MissingOAuthClientIdError);
    assert.equal(mod.getAuthorizationRequestCalls(), 0);
  }
});

test("authorize calls authorizationRequest with trimmed clientid when configured", async () => {
  let receivedClientId;
  const mod = loadOAuthModule({
    clientid: "  123.apps.googleusercontent.com  ",
    authorizationRequestImpl: (opts) => {
      receivedClientId = opts.clientId;
      return { codeVerifier: "v", redirectURI: "raycast://oauth" };
    },
  });
  await mod.authorize();
  assert.equal(mod.getAuthorizationRequestCalls(), 1);
  assert.equal(receivedClientId, "123.apps.googleusercontent.com");
});

test("authorize does not discard tokens if refresh is needed while clientid is missing", async () => {
  const mod = loadOAuthModule({
    clientid: "",
    getTokensImpl: () => ({ accessToken: "old", refreshToken: "ref", isExpired: () => true }),
  });
  await assert.rejects(() => mod.authorize(), (err) => err instanceof mod.MissingOAuthClientIdError);
  assert.equal(mod.getAuthorizationRequestCalls(), 0);
});
