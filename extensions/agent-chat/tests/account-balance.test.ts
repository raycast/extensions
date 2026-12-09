import assert from "node:assert/strict";
import { test } from "node:test";
import {
  balanceCapability,
  getAccountBalance,
} from "../src/lib/account-balance.ts";

const account = {
  endpoint: "https://api.deepseek.com/v1",
  apiKey: "fixture-key",
};
const fixture = {
  is_available: true,
  balance_infos: [
    {
      currency: "CNY",
      total_balance: "110.00",
      granted_balance: "10.00",
      topped_up_balance: "100.00",
    },
    { currency: "USD", total_balance: "0.00001234" },
  ],
};

test("official balance uses a dedicated GET, exact account key, no redirects, and preserves currency precision", async () => {
  const controller = new AbortController();
  let requests = 0;
  const result = await getAccountBalance(
    account,
    controller.signal,
    async (url, init) => {
      requests++;
      assert.equal(url, "https://api.deepseek.com/user/balance");
      assert.equal(init?.method, "GET");
      assert.equal(init.redirect, "error");
      assert.equal(init.body, undefined);
      assert.equal(
        new Headers(init.headers).get("Authorization"),
        "Bearer fixture-key",
      );
      assert.ok(init.signal instanceof AbortSignal);
      return Response.json(fixture);
    },
  );
  assert.equal(requests, 1);
  assert.deepEqual(result, {
    available: true,
    balances: [
      { currency: "CNY", amount: "110.00" },
      { currency: "USD", amount: "0.00001234" },
    ],
  });
});

test("proxy, custom paths, insecure endpoints and blank keys never trigger the balance API", async () => {
  for (const endpoint of [
    "https://proxy.example/v1",
    "https://api.deepseek.com.proxy.example/v1",
    "https://api.deepseek.com/custom/v1",
    "http://api.deepseek.com/v1",
    "https://api.deepseek.com@proxy.example/v1",
  ]) {
    const config = { ...account, endpoint };
    assert.equal(balanceCapability(config), "unsupported");
    await assert.rejects(
      getAccountBalance(config, new AbortController().signal, async () => {
        assert.fail("Must not send a request");
      }),
      /not supported/,
    );
  }
  for (const apiKey of [undefined, "   "]) {
    const config = { ...account, apiKey };
    assert.equal(balanceCapability(config), "missing-key");
    await assert.rejects(
      getAccountBalance(config, new AbortController().signal, async () => {
        assert.fail("Must not send a request");
      }),
      /not supported/,
    );
  }
});

test("unavailable and negative balances still reflect the provider's actual account state", async () => {
  const result = await getAccountBalance(
    account,
    new AbortController().signal,
    async () =>
      Response.json({
        is_available: false,
        balance_infos: [{ currency: "CNY", total_balance: "-0.01" }],
      }),
  );
  assert.deepEqual(result, {
    available: false,
    balances: [{ currency: "CNY", amount: "-0.01" }],
  });
});

test("malformed and refused balance responses do not expose provider bodies or key", async () => {
  for (const body of [
    null,
    {},
    { ...fixture, is_available: "true" },
    { ...fixture, balance_infos: [{ currency: "CNY", total_balance: "NaN" }] },
    { ...fixture, balance_infos: [{ currency: "USD", total_balance: 1 }] },
    {
      ...fixture,
      balance_infos: [
        { currency: "USD", total_balance: "1" },
        { currency: "USD", total_balance: "2" },
      ],
    },
  ]) {
    await assert.rejects(
      getAccountBalance(account, new AbortController().signal, async () =>
        Response.json(body),
      ),
      { message: "Could not retrieve account balance." },
    );
  }
  await assert.rejects(
    getAccountBalance(
      account,
      new AbortController().signal,
      async () => new Response("fixture-key", { status: 401 }),
    ),
    { message: "Could not retrieve account balance." },
  );
  await assert.rejects(
    getAccountBalance(account, new AbortController().signal, async () => {
      throw new Error("fixture-key");
    }),
    { message: "Could not retrieve account balance." },
  );
});

test("balance request cancellation reaches the transport and invalidates late results", async () => {
  const controller = new AbortController();
  let requests = 0;
  let forwardedSignal: AbortSignal | null | undefined;
  const request: typeof fetch = async (_url, init) => {
    requests++;
    forwardedSignal = init?.signal;
    controller.abort();
    return Response.json(fixture);
  };
  await assert.rejects(
    getAccountBalance(account, controller.signal, request),
    /Could not retrieve/,
  );
  assert.equal(forwardedSignal?.aborted, true);
  await assert.rejects(
    getAccountBalance(account, controller.signal, request),
    /Could not retrieve/,
  );
  assert.equal(requests, 1);
});
