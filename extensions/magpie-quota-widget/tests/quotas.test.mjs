import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { load } from "./helpers.mjs";

const now = Date.parse("2026-12-25T12:00:00Z");
const day = 24 * 60 * 60 * 1000;
const member = (user, id = "p") => ({ id, account: { user } });
const record = (used, user, at = now) => ({
  at,
  quota: { user, windows: [{ used }] },
});
const payg = { id: "p", billingKind: "payg" };

function fixture(providers, quotas = {}) {
  const files = {
    "providers-state.json": { providers: { providers } },
    "quotas.json": quotas,
  };
  const reads = [];
  const fs = {
    existsSync: () => true,
    readFileSync(file) {
      const name = path.basename(file);
      reads.push(name);
      const data = files[name];
      if (data instanceof Error) throw data;
      if (data === undefined)
        throw Object.assign(new Error(), { code: "ENOENT" });
      return typeof data === "string" ? data : JSON.stringify(data);
    },
  };
  const read = load("lib/magpie", { "node:fs": fs }).createQuotaReader();
  const refresh = (mode) => read(mode, now);
  return { refresh, files, reads, first: (mode) => refresh(mode).items[0] };
}

test("only the selected, enabled user can supply a quota, including after switching", () => {
  const provider = member("b");
  const logins = [
    { user: "b", active: true, on: false },
    { user: " A ", active: true, on: true },
  ];
  provider.account.logins = logins;
  const quotas = { "p/b": record(89, "B") };
  const { first } = fixture([provider], quotas);
  assert.equal(first().value, "—");
  quotas["p/a"] = record(37);
  assert.equal(first().value, "63%");
  quotas["p/a"] = record(9, "B");
  assert.equal(first().value, "—");
  logins[0].on = true;
  logins[1].active = false;
  delete quotas["p/a"];
  assert.equal(first().value, "11%");
  logins[0].on = false;
  assert.equal(first().value, "—");
});

test("choose the newest matching record by instant, never by entry order or ISO string", () => {
  const quotas = {
    "p/first": record(98, "A", "2026-09-18T15:00:00+08:00"),
    "p/second": record(32, "a", "2026-09-18T08:00:00Z"),
    "p/b": record(99, "b"),
    "p/invalid": record(100, "a", "unknown"),
  };
  const { first } = fixture([member("a")], quotas);
  assert.equal(first().value, "68%");
  quotas["p/first"].quota.readAt = now / 1000;
  assert.equal(first().value, "2%");
  assert.equal(first().isStale, false);
  quotas["p/second"].quota.readAt = now + 500;
  assert.equal(first().value, "68%");
  quotas["p/first"].quota.readAt = String(now + 1000);
  assert.equal(first().value, "2%");
});

test("an inactive or ambiguous account never authorizes a fallback to another user", () => {
  const p = member("a");
  const { first, files } = fixture([p], { "p/a": record(7), "p/b": record(9) });
  p.account.logins = [{ user: "a", active: false }];
  assert.equal(first().value, "—");
  p.account.logins = [
    { user: "a", active: true },
    { user: "b", active: true },
  ];
  assert.equal(first().value, "—");
  p.account = {};
  assert.equal(first().value, "—");
  delete p.account;
  assert.equal(first().value, "—");
  delete files["quotas.json"]["p/b"];
  assert.equal(first().value, "—");
  files["quotas.json"]["p/a"].quota.user = "a";
  assert.equal(first().value, "—");
});

test("losing identity metadata cannot turn a user-scoped reading into a provider-wide quota", () => {
  const provider = member("alice");
  const { files, first } = fixture([provider], { "p/alice": record(85) });
  assert.equal(first().value, "15%");
  delete provider.account;
  assert.equal(first().value, "—");
  files["providers.json"] = { providers: [{ id: "p" }] };
  delete files["providers-state.json"];
  assert.equal(first().value, "—");
  files["quotas.json"] = { alice: { quota: { provider: "p", balance: "$9" } } };
  assert.equal(first().value, "—");
  files["quotas.json"] = { p: { quota: { provider: "p", balance: "$8" } } };
  assert.equal(first().value, "$8");
  files["quotas.json"]["p/"] = record(30);
  assert.equal(first().value, "—");
});

test("a mismatched login cannot override the active manual balance; disabled and inactive keys never win", () => {
  const provider = {
    ...payg,
    ...member("A"),
    keyList: [
      { active: true, on: false, balance: { left: 100 } },
      { active: false, on: true, balance: { left: 42 } },
      { active: true, on: true, balance: { left: 8.5, currency: "CNY" } },
    ],
  };
  const { first } = fixture([provider], {
    "p/B": { quota: { user: "B", balance: "$99" } },
  });
  assert.equal(first().value, "¥8.50");
  delete provider.keyList[2].balance;
  assert.equal(first().value, "—");
  delete provider.account;
  assert.equal(first().value, "—");
});

test("Magpie key balances require an exact key ID or a matching balance record", () => {
  const key = { id: "0123456789", active: true };
  const { first, files } = fixture([{ ...payg, keyList: [key] }], {
    "p/balance 0123456789abcdef": { at: now - 1, quota: { balance: "$2.52" } },
    "p/balance abcdef0123456789": { at: now, quota: { balance: "$98" } },
  });
  assert.equal(first().value, "$2.52");
  key.id = "abcdef0123";
  assert.equal(first().value, "$98");
  key.id = "abc";
  assert.equal(first().value, "—");
  files["quotas.json"]["p/abc"] = { at: now, quota: { balance: "$1" } };
  assert.equal(first().value, "$1");
  key.on = false;
  assert.equal(first().value, "—");
});

test("when login and key coexist, conflicting identifiers are rejected", () => {
  const p = {
    ...payg,
    ...member("alice"),
    keyList: [{ id: "ABCDEF0123", active: true }],
  };
  const item = { at: now, quota: { balance: "$12" } };
  const { first } = fixture([p], { "p/balance abcdef0123456789": item });
  assert.equal(first().value, "$12");
  item.quota.user = "bob";
  assert.equal(first().value, "—");
  item.quota.user = "alice";
  item.quota.keyId = "other";
  assert.equal(first().value, "—");
  item.quota.keyId = "ABCDEF0123";
  assert.equal(first().value, "$12");
  p.keyList[0].on = false;
  assert.equal(first().value, "—");
});

test("one malformed provider leaves the others live and recovers on the next valid read", () => {
  const quotas = { "a/me": record(30), "b/me": record(10) };
  const { refresh } = fixture([member("me", "a"), member("me", "b")], quotas);
  assert.deepEqual(
    refresh().items.map((i) => i.value),
    ["70%", "90%"],
  );
  quotas["a/me"] = record(95);
  quotas["b/me"].quota.windows = {};
  const partial = refresh();
  assert.equal(partial.needsRetry, true);
  assert.equal(partial.error, undefined);
  assert.deepEqual(
    partial.items.map((i) => [i.value, i.isStale]),
    [
      ["5%", false],
      ["90%", true],
    ],
  );
  assert.match(partial.items[1].tooltip, /Last known reading.*Updated/);
  assert.equal(refresh().items[1].isStale, true);
  for (const badWindow of [
    null,
    ["invalid"],
    { used: "0" },
    { used: 4, resetsAt: "invalid" },
    { used: 4, aside: "false" },
    { balance: 12, unit: {} },
  ]) {
    quotas["b/me"].quota.windows = [badWindow];
    const [a, b] = refresh().items;
    assert.deepEqual(
      [a.value, a.isStale, b.value, b.isStale],
      ["5%", false, "90%", true],
    );
  }
  quotas["b/me"] = record(72);
  assert.equal(refresh().items[1].value, "28%");
  assert.equal(refresh().items[1].isStale, false);
});

test("never reuse an unverified reading after key, display mode, or provider state changes", () => {
  const key = { id: "one", active: true };
  const { refresh, first, files } = fixture([{ ...payg, keyList: [key] }], {
    "p/one": { at: now, quota: { balance: "$12" } },
  });
  assert.equal(first().value, "$12");
  files["quotas.json"] = "{";
  assert.equal(first().isStale, true);
  key.id = "two";
  assert.match(refresh().error, /Invalid quotas/);
  files["quotas.json"] = { "p/two": record(25) };
  assert.equal(first().value, "75%");
  files["quotas.json"] = "{";
  assert.deepEqual(refresh("used").items, []);
  files["quotas.json"] = { "p/two": record(30) };
  assert.equal(first("used").value, "30%");
  files["providers-state.json"] = "{}";
  assert.deepEqual(refresh().items, []);
  files["providers-state.json"] = { providers: { providers: [{ id: "p" }] } };
  assert.equal(first().value, "—");
  files["quotas.json"] = { "p/": record(30) };
  assert.equal(first().value, "70%");
  files["quotas.json"] = "{";
  assert.deepEqual(refresh().items, []);
});

test("file errors are sanitized and never replay the previous user's reading", () => {
  const provider = member("test-user");
  const { files, refresh, first } = fixture([provider], {
    "p/test-user": record(61),
  });
  assert.equal(first().value, "39%");
  files["quotas.json"] = '{"private-token":';
  assert.equal(first().value, "39%");
  assert.equal(first().isStale, true);
  assert.match(first().tooltip, /Invalid quotas\.json/);
  assert.doesNotMatch(JSON.stringify(refresh()), /private-token|test-user/);
  provider.account.user = "other";
  assert.deepEqual(refresh().items, []);
  assert.match(refresh().error, /Invalid quotas\.json/);
  files["quotas.json"] = { "p/other": record(20) };
  assert.equal(first().value, "80%");
  files["quotas.json"] = new Error("private path");
  assert.match(first().tooltip, /Cannot read quotas\.json/);
  delete files["quotas.json"];
  assert.match(first().tooltip, /quotas\.json is missing/);
  files["quotas.json"] = {};
  assert.equal(first().value, "—");
});

test("read providers.json only if the state file is missing, never on an error or empty state", () => {
  const { files, reads, refresh } = fixture([{ id: "p" }], {
    "p/x": record(9),
  });
  files["providers.json"] = { providers: [{ id: "legacy" }] };
  assert.equal(refresh().items[0].id, "p");
  assert.deepEqual(reads, ["providers-state.json", "quotas.json"]);
  files["providers-state.json"] = { providers: { providers: [] } };
  assert.equal(refresh().items.length, 0);
  files["providers-state.json"] = {
    providers: { providers: [{ id: "p", ready: false }] },
  };
  assert.equal(refresh().items.length, 0);
  assert.equal(reads.filter((name) => name === "quotas.json").length, 1);
  for (const bad of ["{", null, {}, [], new Error("EACCES")]) {
    files["providers-state.json"] = bad;
    assert.match(refresh().error, /providers-state\.json/);
    assert.equal(refresh().items.length, 0);
  }
  assert.equal(reads.includes("providers.json"), false);
  delete files["providers-state.json"];
  assert.equal(refresh().items[0].id, "legacy");
  assert.equal(reads.includes("providers.json"), true);
});

test("quota and balance readings go stale at 24 hours even without a reset", () => {
  const quotas = { "p/x": record(0, undefined, now - day + 1) };
  const { first } = fixture([{ ...payg, ...member("x") }], quotas);
  assert.equal(first().isStale, false);
  quotas["p/x"].at--;
  assert.equal(first().isStale, true);
  assert.match(first().tooltip, /Stale reading.*Updated/);
  quotas["p/x"].quota.balance = "$2.77";
  assert.equal(first().isStale, true);
  assert.equal(first("used").value, "$2.77");
  delete quotas["p/x"].at;
  assert.equal(first().isStale, true);
  assert.match(first().tooltip, /time unavailable/);
});

test("a wallet uses a live balance window and fades when only reset windows remain", () => {
  const windows = [{ balance: 25, unit: "credits", resetsAt: now }];
  const { first } = fixture([{ ...payg, ...member("x") }], {
    "p/x": { at: now, quota: { windows } },
  });
  const stale = first();
  assert.equal(stale.value, "25 credits");
  assert.equal(stale.isStale, true);
  assert.match(stale.tooltip, /reset/);
  windows.push({ balance: 100, unit: "credits", resetsAt: now + 1000 });
  const live = first();
  assert.equal(live.value, "100 credits");
  assert.equal(live.isStale, false);
});

test("the most used live primary window drives both display modes; a reset marks it stale", () => {
  const windows = [
    { used: 30 },
    { used: 90, resetsAt: new Date(now).toISOString() },
    { used: 99, aside: true },
    { used: 60 },
  ];
  const { first } = fixture([member("A")], {
    "p/a": { at: now, quota: { windows } },
  });
  assert.equal(first().value, "40%");
  assert.equal(first("used").value, "60%");
  assert.equal(first("used").remainingFraction, 0.4);
  assert.equal(first().isStale, false);
  windows.splice(0, 1);
  windows.pop();
  assert.equal(first().value, "10%");
  assert.equal(first().isStale, true);
  assert.match(first().tooltip, /reset/);
});

test("skip disconnected entries, isolate corrupt logins and respect the twelve-item limit", () => {
  const providers = [
    null,
    { id: "off", off: true },
    { id: "waiting", ready: false },
    { id: "bad", account: { logins: {} } },
    ...Array.from({ length: 14 }, (_, i) => ({ id: `p${i}` })),
  ];
  const { items } = fixture(providers, { "p0/": record(0) }).refresh();
  assert.equal(items.length, 12);
  assert.equal(items[0].value, "—");
  assert.equal(items[0].isStale, true);
  assert.equal(items[1].value, "100%");
  assert.equal(items.at(-1).id, "p10");
});
