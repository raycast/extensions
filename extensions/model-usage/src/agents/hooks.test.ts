import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import { hashAuthKey, hashAccountAuthKeys } from "./usage-cache.ts";
import type { CachedUsagePayload } from "./usage-cache.ts";
import type { OpenRouterError, OpenRouterUsage } from "../openrouter/types.ts";

type Payload = CachedUsagePayload<OpenRouterUsage, OpenRouterError>;

const state = {
  cache: new Map<string, string>(),
  commandName: "model-usage",
  launchType: "userInitiated",
  data: undefined as CachedUsagePayload<unknown, unknown> | undefined,
  run: undefined as (() => Promise<CachedUsagePayload<unknown, unknown>>) | undefined,
};

Object.assign(globalThis, { usageHookTestState: state });

const mocks: Record<string, string> = {
  "@raycast/api": `
    const state = globalThis.usageHookTestState;
    export class Cache {
      get(key) { return state.cache.get(key); }
      set(key, value) { state.cache.set(key, value); }
      remove(key) { return state.cache.delete(key); }
    }
    export const environment = {
      get commandName() { return state.commandName; },
      get launchType() { return state.launchType; },
    };
    export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };
    export const getPreferenceValues = () => ({ backgroundRefreshInterval: "1" });
  `,
  "@raycast/utils": `
    const state = globalThis.usageHookTestState;
    export function usePromise(fn) {
      state.run = fn;
      return { data: state.data, isLoading: !state.data, revalidate: fn };
    }
  `,
  react: `
    export const useCallback = (fn) => fn;
    export const useRef = (value) => ({ current: value });
    export const useState = (initial) => [initial()];
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in mocks) {
      return { url: "data:text/javascript," + encodeURIComponent(mocks[specifier]), shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { createUsageHook, createAccountsHook } = await import("./hooks.ts");

const usage: OpenRouterUsage = { source: "account", totalCredits: 100, totalUsage: 25, remaining: 75 };
const cached: Payload = { usage, error: null, timestamp: 1, authHash: hashAuthKey("test-key") };

test.beforeEach(() => {
  state.cache.clear();
  state.cache.set("openrouter-display", JSON.stringify(cached));
  state.commandName = "model-usage";
  state.launchType = "userInitiated";
  state.data = undefined;
  state.run = undefined;
});

test("OpenRouter displays cached credits while shell auth is pending and skips the credits request", async () => {
  let resolveAuth!: (key: string) => void;
  const auth = new Promise<string>((resolve) => {
    resolveAuth = resolve;
  });
  let requests = 0;
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    resolveAuthKey: () => auth,
    fetcher: async () => {
      requests++;
      return { usage, error: null };
    },
  });

  const view = useUsage();
  assert.deepEqual(view.usage, usage);
  assert.equal(view.isLoading, false);
  assert.equal(view.lastFetchedAt, 1);
  const pending = state.run!();
  assert.equal(requests, 0);
  resolveAuth("test-key");
  assert.deepEqual(await pending, cached);
  assert.equal(requests, 0);
});

test("changed OpenRouter credentials fetch once using the same resolved key", async () => {
  let resolutions = 0;
  const keys: string[] = [];
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    resolveAuthKey: async () => {
      resolutions++;
      return "new-key";
    },
    fetcher: async (key) => {
      keys.push(key);
      return { usage: null, error: { type: "unauthorized", message: "Invalid key" } };
    },
  });

  useUsage();
  state.data = await state.run!();
  assert.equal(useUsage().error?.type, "unauthorized");
  assert.equal(useUsage().usage, null);
  assert.equal(resolutions, 1);
  assert.deepEqual(keys, ["new-key"]);
  assert.equal(JSON.parse(state.cache.get("openrouter-display")!).usage, null);
});

test("manual refresh bypasses cached OpenRouter credits", async () => {
  let requests = 0;
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    resolveAuthKey: async () => "test-key",
    fetcher: async () => {
      requests++;
      return { usage, error: null };
    },
  });

  await useUsage().revalidate();
  assert.equal(requests, 1);
  assert.ok(JSON.parse(state.cache.get("openrouter-display")!).timestamp > cached.timestamp);
});

test("opening the menu bar shows cached usage without fetching", async () => {
  let requests = 0;
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    resolveAuthKey: async () => "test-key",
    fetcher: async () => {
      requests++;
      return { usage, error: null };
    },
  });

  state.commandName = "model-usage-menubar";
  const view = useUsage();
  assert.deepEqual(view.usage, usage);
  assert.equal(view.isLoading, false);
  assert.deepEqual(await state.run!(), cached);
  assert.equal(requests, 0);
});

test("cache misses, disabled caching, and scheduled menu bar refreshes keep their loading state", async () => {
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    resolveAuthKey: async () => "test-key",
    fetcher: async () => ({ usage, error: null }),
  });

  state.commandName = "model-usage-menubar";
  state.launchType = "background";
  assert.equal(useUsage().isLoading, true);
  assert.equal(useUsage().usage, null);
  const refreshed = await state.run!();
  assert.ok(refreshed.timestamp > cached.timestamp);

  state.commandName = "model-usage";
  state.launchType = "userInitiated";
  state.cache.clear();
  assert.equal(useUsage().isLoading, true);
  assert.equal(useUsage(false).usage, null);
});

test("account rows render before discovery and current labels replace the snapshot, without exposing tokens", async () => {
  const account = { id: "work", label: "Renamed", token: "secret" };
  const row = { accountId: "work", label: "Work", usage, error: null, isOpenCodeActive: false };
  state.cache.set(
    "copilot-accounts-display",
    JSON.stringify({
      usage: [row],
      error: null,
      timestamp: 1,
      authHash: hashAccountAuthKeys([account], (entry) => JSON.stringify([entry.id, entry.token])),
    }),
  );
  state.cache.set(
    "copilot-accounts-" + hashAuthKey(account.id) + "-display",
    JSON.stringify({
      usage,
      error: null,
      timestamp: 1,
      authHash: hashAuthKey(JSON.stringify([account.id, account.token])),
    }),
  );
  let finishDiscovery!: (accounts: (typeof account)[]) => void;
  const discovery = new Promise<(typeof account)[]>((resolve) => {
    finishDiscovery = resolve;
  });
  let requests = 0;
  const useAccounts = createAccountsHook({
    agentId: "copilot",
    getAccounts: () => discovery,
    fetcher: async () => {
      requests++;
      return { usage, error: null };
    },
    noAccountsError: { type: "not_configured", message: "No accounts" },
  });

  const initial = useAccounts();
  assert.equal(initial.isLoading, false);
  assert.equal(initial.accounts[0].label, "Work");
  const pending = state.run!();
  finishDiscovery([account]);
  state.data = await pending;
  const resolved = useAccounts();
  assert.equal(resolved.accounts[0].label, "Renamed");
  assert.equal("token" in resolved.accounts[0], false);
  const disabled = useAccounts(false);
  assert.deepEqual(disabled.accounts, []);
  assert.deepEqual(await disabled.revalidate(), {});
  assert.equal(requests, 0);
  assert.doesNotMatch(state.cache.get("copilot-accounts-display")!, /secret|"token"/);
});

test("background discovery caches missing accounts and reopening discovers newly added accounts", async () => {
  let accounts: { id: string; label: string; token: string }[] = [];
  const useAccounts = createAccountsHook({
    agentId: "copilot",
    getAccounts: async () => accounts,
    fetcher: async () => ({ usage, error: null }),
    noAccountsError: { type: "not_configured", message: "No accounts" },
  });
  await useAccounts.refresh();
  assert.equal(useAccounts().accounts[0].error?.type, "not_configured");
  assert.equal(useAccounts().isLoading, false);

  accounts = [{ id: "new", label: "New account", token: "secret" }];
  state.data = await state.run!();
  assert.equal(useAccounts().accounts[0].accountId, "new");
  assert.deepEqual(useAccounts().accounts[0].usage, usage);

  accounts = [];
  state.data = await state.run!();
  assert.equal(useAccounts().accounts[0].accountId, "none");
  state.data = undefined;
  assert.equal(useAccounts().accounts[0].accountId, "none");
});

test("only the failed account is retried during discovery", async () => {
  let requests = 0;
  const useAccounts = createAccountsHook({
    agentId: "copilot",
    getAccounts: async () => [
      { id: "ok", label: "Work", token: "secret-a" },
      { id: "failed", label: "Home", token: "secret-b" },
    ],
    fetcher: async (account) => {
      requests++;
      return account.id === "ok"
        ? { usage, error: null }
        : { usage: null, error: { type: "network_error", message: "Offline" } };
    },
    noAccountsError: { type: "not_configured", message: "No accounts" },
  });
  await useAccounts.refresh();
  assert.equal(useAccounts().accounts.length, 2);
  assert.equal(useAccounts().accounts[1].error?.type, "network_error");
  assert.equal(useAccounts().isLoading, false);
  await state.run!();
  assert.equal(requests, 3);
  assert.ok(useAccounts().accounts[0].usage);
  assert.doesNotMatch(state.cache.get("copilot-accounts-display")!, /secret-a|secret-b|"token"/);
});

test("single-provider unavailable snapshots display immediately but do not skip credential checks", async () => {
  let checks = 0;
  const useUsage = createUsageHook({
    agentId: "missing",
    resolveAuthKey: async () => {
      checks++;
      return "";
    },
    fetcher: async () => ({ usage: null, error: { type: "not_configured", message: "No key" } }),
  });
  await useUsage.refresh();
  assert.equal(useUsage().isLoading, false);
  assert.equal(useUsage().error?.type, "not_configured");
  await state.run!();
  assert.equal(checks, 2);
  assert.equal(JSON.parse(state.cache.get("missing-display")!).usage, null);
});

for (const agentId of ["cursor", "devin", "antigravity"]) {
  test(`${agentId} retains old usage for unchanged credentials and invalidates confirmed logout`, async () => {
    state.cache.set(agentId + "-display", JSON.stringify(cached));
    let loggedIn = true;
    let requests = 0;
    const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
      agentId,
      credentials: {
        check: async () => (loggedIn ? { status: "authenticated", key: "test-key" } : { status: "signed_out" }),
        error: (message) => ({ type: "unknown", message }),
      },
      fetcher: async () => {
        requests++;
        return { usage, error: null };
      },
    });
    useUsage();
    assert.deepEqual(await state.run!(), cached);
    assert.equal(requests, 0);
    loggedIn = false;
    state.data = await state.run!();
    assert.equal(useUsage().usage, null);
    assert.match(useUsage().error!.message, /Signed out/);
    assert.equal(JSON.parse(state.cache.get(agentId + "-display")!).usage, null);
    assert.equal(requests, 0);
  });
}

test("unverified credentials retain old usage without requests; manual refresh still works", async () => {
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    credentials: {
      check: async () => {
        throw new Error("Temporary keychain failure");
      },
      error: (message) => ({ type: "unknown", message }),
    },
    fetcher: async () => ({ usage: { ...usage, remaining: 42 }, error: null }),
  });
  useUsage();
  state.data = await state.run!();
  assert.deepEqual(useUsage().usage, usage);
  assert.equal(useUsage().credentialStatus, "unverified");
  const refreshed = await useUsage.refresh(true);
  assert.equal(refreshed.usage?.remaining, 42);
});

test("changed credentials discard the old success even if the new usage request fails", async () => {
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    credentials: {
      check: async () => ({ status: "authenticated", key: "different-account" }),
      error: (message) => ({ type: "unknown", message }),
    },
    fetcher: async () => ({ usage: null, error: { type: "network_error", message: "Offline" } }),
  });
  useUsage();
  state.data = await state.run!();
  assert.equal(useUsage().usage, null);
});

test("scheduled refresh still refreshes old usage for unchanged credentials", async () => {
  let requests = 0;
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "openrouter",
    credentials: {
      check: async () => ({ status: "authenticated", key: "test-key" }),
      error: (message) => ({ type: "unknown", message }),
    },
    fetcher: async () => {
      requests++;
      return { usage, error: null };
    },
  });
  await useUsage.refresh();
  assert.equal(requests, 1);
});

test("unverified credentials allow cold-cache loading", async () => {
  let requests = 0;
  const useUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
    agentId: "new-provider",
    credentials: {
      check: async () => ({ status: "unverified" }),
      error: (message) => ({ type: "unknown", message }),
    },
    fetcher: async () => {
      requests++;
      return { usage, error: null };
    },
  });
  useUsage();
  await state.run!();
  assert.equal(requests, 1);
});

test("a scheduled check after switching keys cannot reuse the previous account during cooldown", async () => {
  state.cache.set("openrouter-attempt", String(Date.now()));
  state.cache.set("openrouter-display", JSON.stringify(cached));
  const useUsage = createUsageHook({
    agentId: "openrouter",
    resolveAuthKey: async () => "new-key",
    fetcher: async () => ({ usage: null, error: { type: "network_error", message: "Offline" } }),
  });
  const result = await useUsage.refresh();
  assert.equal(result.usage, null);
  assert.equal(result.error?.type, "network_error");
  assert.equal(useUsage().usage, null);
});

test("an offline account in a reused home cannot inherit the previous owner's numbers", async () => {
  let token = "original";
  const useAccounts = createAccountsHook({
    agentId: "codex",
    getAccounts: async () => [{ id: "home", label: "Home", token }],
    fetcher: async () =>
      token === "original"
        ? { usage, error: null }
        : { usage: null, error: { type: "network_error", message: "Offline" } },
    noAccountsError: { type: "not_configured", message: "No accounts" },
  });
  await useAccounts.refresh(true);
  token = "replacement";
  const result = await useAccounts.refresh(true);
  assert.equal(result.usage?.[0].usage, null);
  assert.equal(useAccounts().accounts[0].usage, null);
});

test("reopening after a rate limit keeps the warning until a successful check", async () => {
  let limited = true;
  state.cache.set("openrouter-display", JSON.stringify({ ...cached, timestamp: Date.now() }));
  const useUsage = createUsageHook({
    agentId: "openrouter",
    resolveAuthKey: async () => "test-key",
    fetcher: async () =>
      limited ? { usage: null, error: { type: "rate_limited", message: "Slow down" } } : { usage, error: null },
  });
  await useUsage.refresh(true);
  assert.equal((await useUsage.refresh()).heldBack?.type, "rate_limited");
  useUsage();
  state.data = await state.run!();
  assert.equal(useUsage().heldBack?.type, "rate_limited");
  assert.deepEqual(useUsage().usage, usage);
  limited = false;
  await useUsage.refresh(true);
  state.data = await state.run!();
  assert.equal(useUsage().heldBack, undefined);
});

test("a throttled sibling keeps its own warning and time without rewinding a fresh account", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const accounts = ["work", "home"].map((id) => ({ id, label: id, token: "secret-" + id }));
  const calls: string[] = [];
  const hook = createAccountsHook({
    agentId: "codex",
    getAccounts: async () => accounts,
    fetcher: async ({ id }) => {
      calls.push(id);
      if (id === "home" && Date.now() === 2000)
        return { usage: null, error: { type: "rate_limited", message: "wait", retryAt: 5000 } };
      if (id === "work" && Date.now() === 4000)
        return { usage: null, error: { type: "network_error", message: "offline" } };
      return { usage: { at: Date.now() }, error: null };
    },
    noAccountsError: { type: "not_configured", message: "none" },
  });
  await hook.refresh(true);
  t.mock.timers.tick(1000);
  await hook.refresh(true);
  accounts.reverse();
  t.mock.timers.tick(1000);
  const result = await hook.refresh(true);
  assert.deepEqual(calls, ["work", "home", "work", "home", "work"]);
  assert.deepEqual(
    hook().accounts.map((a) => [a.label, a.usage?.at, a.lastFetchedAt, a.heldBack?.type]),
    [
      ["home", 1000, 1000, "rate_limited"],
      ["work", 3000, 3000, undefined],
    ],
  );
  assert.doesNotMatch(JSON.stringify([result, ...state.cache.values()]), /secret-|"token"/);
  t.mock.timers.tick(1000);
  assert.equal((await hook().revalidate()).heldBack?.since, 1000);
  assert.equal(hook().accounts[1].usage?.at, 3000);
  t.mock.timers.tick(1000);
  await hook.refresh(true);
  assert.ok(hook().accounts.every((row) => row.lastFetchedAt === 5000 && !row.heldBack));
});

test("a switched credential respects Retry-After even after display eviction", async () => {
  let calls = 0;
  const hook = createUsageHook({
    agentId: "openrouter",
    resolveAuthKey: async () => "switched",
    fetcher: async () => {
      calls++;
      return { usage: null, error: { type: "rate_limited", message: "wait", retryAt: Date.now() + 60000 } };
    },
  });
  await hook.refresh(true);
  assert.equal((await hook.refresh(true)).usage, null);
  state.cache.delete("openrouter-display");
  assert.equal((await hook.refresh(true)).error?.type, "rate_limited");
  assert.equal(calls, 1);
});

test("an outage cannot revive an unauthorized sign-in", async () => {
  let type = "unauthorized";
  const hook = createUsageHook({
    agentId: "openrouter",
    resolveAuthKey: async () => "test-key",
    fetcher: async () => ({ usage: null, error: { type, message: "failed" } }),
  });
  await hook.refresh(true);
  type = "network_error";
  assert.equal((await hook.refresh(true)).usage, null);
});

test("manual refresh joins a real fetch but never a cache-only read", async () => {
  let calls = 0;
  const hook = createUsageHook({
    agentId: "openrouter",
    resolveAuthKey: async () => "test-key",
    fetcher: async () => {
      calls++;
      return { usage, error: null };
    },
  });
  await Promise.all([hook.refresh(false, false), hook.refresh(true), hook.refresh(true)]);
  assert.equal(calls, 1);
});

test("thrown errors never leak secrets into a display entry", async () => {
  const hook = createUsageHook({
    agentId: "private",
    fetcher: async () => {
      throw new Error("sensitive fixture");
    },
  });
  await hook.refresh(true);
  assert.doesNotMatch(state.cache.get("private-display")!, /sensitive fixture/);
});

test("a response from a previous sign-in cannot overwrite a newer success", async () => {
  let key = "old";
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const hook = createUsageHook({
    agentId: "late",
    resolveAuthKey: async () => key,
    fetcher: async (user) => {
      if (user === "old") {
        started.resolve();
        await finish.promise;
      }
      return { usage: { user }, error: null };
    },
  });
  const pending = hook.refresh(true);
  await started.promise;
  key = "new";
  await hook.refresh(true);
  finish.resolve();
  await pending;
  assert.equal(hook().usage?.user, "new");
  assert.equal((await hook.refresh(false, false)).usage?.user, "new");
});

test("removing an account clears its reading before the same home is discovered again", async () => {
  let enabled = true;
  let offline = false;
  const hook = createAccountsHook({
    agentId: "claude",
    getAccounts: async () => (enabled ? [{ id: "a", label: "A", token: "fixture" }] : []),
    fetcher: async () =>
      offline ? { usage: null, error: { type: "network_error", message: "offline" } } : { usage, error: null },
    noAccountsError: { type: "not_configured", message: "none" },
  });
  await hook.refresh(true);
  enabled = false;
  await hook.refresh(true);
  enabled = true;
  offline = true;
  const result = await hook.refresh(true);
  assert.equal(result.usage?.[0].usage, null);
  assert.equal(result.usage?.[0].error?.type, "network_error");
});
