import assert from "node:assert/strict";
import test from "node:test";
import { httpFetch } from "./http.ts";

test("transport errors never expose a credential through the cached error message", async (t) => {
  const noProxy = process.env.NO_PROXY;
  process.env.NO_PROXY = "example.invalid";
  t.after(() => {
    if (noProxy === undefined) delete process.env.NO_PROXY;
    else process.env.NO_PROXY = noProxy;
  });
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Invalid header value: Bearer private-token");
  });
  const result = await httpFetch({ url: "https://example.invalid/", token: "private-token" });
  assert.equal(result.error?.type, "network_error");
  assert.doesNotMatch(JSON.stringify(result), /private-token/);
});
