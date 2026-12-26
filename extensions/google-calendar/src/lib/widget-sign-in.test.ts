import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { discardStoredTokensForSignIn } from "./widget-sign-in";

describe("discardStoredTokensForSignIn", () => {
  function store(tokens?: { accessToken?: string }) {
    const calls: string[] = [];
    return {
      calls,
      getTokens: async () => {
        calls.push("get");
        return tokens;
      },
      removeTokens: async () => {
        calls.push("remove");
      },
    };
  }

  it("removes a stored token that Google revoked before its stored expiry", async () => {
    const tokens = store({ accessToken: "revoked-but-unexpired" });
    await discardStoredTokensForSignIn(tokens);
    assert.deepEqual(tokens.calls, ["get", "remove"]);
  });

  it("does nothing when no tokens are stored", async () => {
    const empty = store(undefined);
    await discardStoredTokensForSignIn(empty);
    assert.deepEqual(empty.calls, ["get"]);

    const blank = store({});
    await discardStoredTokensForSignIn(blank);
    assert.deepEqual(blank.calls, ["get"]);
  });
});
