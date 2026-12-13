const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { after, beforeEach, test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const assert = require("node:assert/strict");
const Module = require("node:module");
const ts = require("typescript");
const dataDirectory = mkdtempSync(join(tmpdir(), "mxr-copy-code-tests-"));
writeFileSync(join(dataDirectory, "bridge-port"), "42772");
const originalFetch = global.fetch;
const copies = [];
const hud = [];
after(() => {
  global.fetch = originalFetch;
  rmSync(dataDirectory, { recursive: true, force: true });
});
beforeEach(() => {
  copies.length = 0;
  hud.length = 0;
});
require.extensions[".ts"] = (loaded, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  loaded._compile(outputText, filename);
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@raycast/api")
    return {
      getPreferenceValues: () => ({ dataDirectory }),
      Clipboard: { copy: async (...args) => copies.push(args) },
      showHUD: async (text) => hud.push(text),
    };
  return originalLoad.call(this, request, parent, isMain);
};
const copyLatestCode = require("../src/copy-code.ts").default;
const account = { account_id: "work", account_name: "Work", result: "started" };
function bridge(handler) {
  global.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === "/api/v1/auth/local-token") return Response.json({ token: "test-token" });
    return handler(url, init);
  };
}
function code(code, age = 0, accountId = "work") {
  return {
    current: true,
    code,
    message_id: code,
    account_id: accountId,
    received_at: new Date(Date.now() - age).toISOString(),
    sender_name: "Example",
    sender_host: "example.test",
  };
}

test("a recent code copies once its own account finishes refreshing", async () => {
  const polled = new Set();
  let refreshStarted = false;
  bridge((url, init) => {
    if (url.pathname === "/api/v1/mail/sync/all") {
      assert.equal(init.method, "POST");
      refreshStarted = true;
      return Response.json({
        results: [
          account,
          { ...account, account_id: "personal", result: "joined" },
          { ...account, account_id: "other", result: "failed", error: "Sign in again" },
        ],
      });
    }
    if (url.pathname === "/api/v1/mail/sync/status") {
      assert.equal(refreshStarted, true);
      const accountId = url.searchParams.get("account_id");
      polled.add(accountId);
      return Response.json({
        sync: { sync_in_progress: accountId === "personal" },
      });
    }
    assert.equal(url.pathname, "/api/v1/mail/codes");
    assert.deepEqual([...polled].sort(), ["personal", "work"]);
    return Response.json({ codes: [code("v7R-pQ8")] });
  });
  await copyLatestCode();
  assert.deepEqual(copies, [["v7R-pQ8", { concealed: true }]]);
  assert.equal(hud.at(-1), "Copied code from Example (example.test)");
});

test("a replacement code wins over a current code from an unfinished sync", async () => {
  const polls = { work: 0, personal: 0 };
  let lookups = 0;
  let refreshStarted = false;
  bridge((url) => {
    if (url.pathname === "/api/v1/mail/sync/all") {
      refreshStarted = true;
      return Response.json({
        results: [account, { ...account, account_id: "personal", result: "joined" }],
      });
    }
    if (url.pathname === "/api/v1/mail/sync/status") {
      assert.equal(refreshStarted, true);
      const accountId = url.searchParams.get("account_id");
      assert.ok(Object.hasOwn(polls, accountId));
      polls[accountId]++;
      const running = accountId === "work" && polls.work === 1;
      return Response.json({ sync: { sync_in_progress: running } });
    }
    assert.equal(url.pathname, "/api/v1/mail/codes");
    assert.equal(url.searchParams.has("account"), false);
    assert.deepEqual(polls, { work: ++lookups, personal: 1 });
    const pending = code("482913", 5_000);
    const refreshed = code("aB39kd", 15_000, "personal");
    return Response.json({
      codes: (lookups === 1 ? [pending, refreshed] : [code("v7R-pQ8"), refreshed]).slice(
        0,
        Number(url.searchParams.get("limit")),
      ),
    });
  });
  await copyLatestCode();
  assert.equal(lookups, 2);
  assert.deepEqual(copies, [["v7R-pQ8", { concealed: true }]]);
});

test("an older current code is copied after a successful refresh", async () => {
  bridge((url) => {
    if (url.pathname === "/api/v1/mail/sync/all") return Response.json({ results: [account] });
    if (url.pathname === "/api/v1/mail/sync/status") {
      return Response.json({ sync: { sync_in_progress: false } });
    }
    assert.equal(url.pathname, "/api/v1/mail/codes");
    return Response.json({ codes: [code("482913", 60_000)] });
  });
  await copyLatestCode();
  assert.deepEqual(copies, [["482913", { concealed: true }]]);
});

test("a failed refresh leaves an older current code off the clipboard", async () => {
  bridge((url) => {
    if (url.pathname === "/api/v1/mail/sync/all") {
      return Response.json({ results: [{ ...account, result: "failed", error: "Sign in again" }] });
    }
    assert.equal(url.pathname, "/api/v1/mail/codes");
    return Response.json({ codes: [code("482913", 60_000)] });
  });
  await copyLatestCode();
  assert.deepEqual(copies, []);
  assert.match(hud.at(-1), /Could not refresh mail: Work: Sign in again/);
});

test("a failed completed sync does not fall back to an older code", async () => {
  bridge((url) => {
    if (url.pathname === "/api/v1/mail/sync/all") return Response.json({ results: [account] });
    if (url.pathname === "/api/v1/mail/sync/status") {
      return Response.json({ sync: { sync_in_progress: false, last_error: "Connection failed" } });
    }
    assert.equal(url.pathname, "/api/v1/mail/codes");
    return Response.json({ codes: [code("482913", 60_000)] });
  });
  await copyLatestCode();
  assert.deepEqual(copies, []);
  assert.match(hud.at(-1), /Connection failed/);
});

test("the lookup deadline aborts a stalled bridge request", async (t) => {
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, "timeout", (ms) => timeout(ms === 30_000 ? 50 : ms));
  bridge(async (url, init) => {
    assert.equal(url.pathname, "/api/v1/mail/sync/all");
    await assert.rejects(delay(1_000, undefined, { signal: init.signal }), { name: "AbortError" });
    init.signal.throwIfAborted();
  });
  await copyLatestCode();
  assert.deepEqual(copies, []);
  assert.match(hud.at(-1), /Mail did not finish refreshing in time/);
});
