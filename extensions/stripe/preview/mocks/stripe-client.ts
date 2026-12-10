/**
 * Offline stand-in for `@src/lib/stripe-client` and for `fetch("https://api.stripe.com/v1/...")`.
 *
 * Both read the same fixture store (`preview/fixtures/data.ts`), one per environment, chosen from the API key the
 * extension passes in (`*_test_*` keys get the Test store, anything else Live). Nothing here touches the network.
 *
 * Every call is appended to `stripeCallLog` so a preview can show which requests (and idempotency keys) a flow made.
 */
import type Stripe from "stripe";
import { buildStore, NOW, type FixtureStore } from "../fixtures/data";

export type StripeCall = { resource: string; method: string; args: unknown[]; via: "sdk" | "fetch" };
export const stripeCallLog: StripeCall[] = [];

const stores = new Map<string, FixtureStore>();
const envForKey = (apiKey: string) => (/_test_/.test(apiKey) ? "test" : "live");
export const getStore = (apiKey: string): FixtureStore => {
  const env = envForKey(apiKey);
  let store = stores.get(env);
  if (!store) {
    store = buildStore(env);
    stores.set(env, store);
  }
  return store;
};

/** SDK resource name (camelCase) → store collection. */
const RESOURCES: Record<string, keyof FixtureStore> = {
  charges: "charges",
  paymentIntents: "payment_intents",
  customers: "customers",
  subscriptions: "subscriptions",
  invoices: "invoices",
  products: "products",
  prices: "prices",
  balanceTransactions: "balance_transactions",
  payouts: "payouts",
  disputes: "disputes",
  refunds: "refunds",
  coupons: "coupons",
  paymentLinks: "payment_links",
  accounts: "accounts",
  events: "events",
};
/** REST path segment → store collection. */
const PATHS: Record<string, keyof FixtureStore> = Object.fromEntries(
  Object.values(RESOURCES).map((k) => [k, k]),
) as Record<string, keyof FixtureStore>;

/** Fields Stripe only returns when expanded. */
const INCLUDABLE: Partial<Record<keyof FixtureStore, string[]>> = {
  customers: ["subscriptions"],
  charges: ["refunds"],
  invoices: ["payments"],
};

type Obj = Record<string, unknown> & { id?: string; created?: number };
type Params = Record<string, unknown>;

const idOf = (v: unknown) => (v && typeof v === "object" && "id" in v ? (v as { id: string }).id : v);

const findById = (store: FixtureStore, id: string): Obj | undefined => {
  for (const value of Object.values(store)) {
    if (Array.isArray(value)) {
      const hit = (value as unknown as Obj[]).find((o) => o.id === id);
      if (hit) return hit;
    }
  }
  return undefined;
};

const clone = <T>(v: T): T => structuredClone(v);

const expandPath = (store: FixtureStore, obj: Obj, segments: string[]) => {
  if (!obj || typeof obj !== "object" || segments.length === 0) return;
  const [head, ...rest] = segments;
  let value = obj[head];
  if (typeof value === "string") {
    const found = findById(store, value);
    if (found) {
      value = clone(found);
      obj[head] = value;
    }
  }
  if (Array.isArray(value)) value.forEach((v) => v && typeof v === "object" && expandPath(store, v as Obj, rest));
  else if (value && typeof value === "object") {
    const maybeList = value as { object?: string; data?: Obj[] };
    if (maybeList.object === "list" && rest[0] === "data")
      maybeList.data?.forEach((v) => expandPath(store, v, rest.slice(1)));
    else expandPath(store, value as Obj, rest);
  }
};

const present = (store: FixtureStore, collection: keyof FixtureStore, source: Obj, expand: string[]): Obj => {
  const obj = clone(source);
  for (const field of INCLUDABLE[collection] ?? []) {
    if (!expand.some((e) => e === field || e.startsWith(`${field}.`))) delete obj[field];
  }
  for (const path of expand) expandPath(store, obj, path.split("."));
  return obj;
};

const matchesRange = (value: number | undefined, range: unknown) => {
  if (typeof range === "number") return value === range;
  if (!range || typeof range !== "object" || value === undefined) return true;
  const r = range as { gt?: number; gte?: number; lt?: number; lte?: number };
  return (
    (r.gt === undefined || value > Number(r.gt)) &&
    (r.gte === undefined || value >= Number(r.gte)) &&
    (r.lt === undefined || value < Number(r.lt)) &&
    (r.lte === undefined || value <= Number(r.lte))
  );
};

const CONTROL_PARAMS = new Set(["limit", "starting_after", "ending_before", "expand", "page", "query"]);

const filterList = (collection: keyof FixtureStore, items: Obj[], params: Params): Obj[] =>
  items.filter((item) => {
    if (collection === "subscriptions" && params.status === undefined && item.status === "canceled") return false;
    for (const [key, expected] of Object.entries(params)) {
      if (CONTROL_PARAMS.has(key) || expected === undefined) continue;
      if (key === "created" || key === "arrival_date") {
        if (!matchesRange(item[key] as number, expected)) return false;
        continue;
      }
      if (key === "status" && expected === "all") continue;
      if (collection === "events" && (key === "type" || key === "types")) {
        const patterns = ([] as unknown[]).concat(expected).map(String);
        if (!patterns.some((p) => (p.endsWith(".*") ? String(item.type).startsWith(p.slice(0, -1)) : item.type === p)))
          return false;
        continue;
      }
      if (collection === "invoices" && key === "subscription") {
        const parent = item.parent as { subscription_details?: { subscription?: string } } | null;
        if (parent?.subscription_details?.subscription !== expected) return false;
        continue;
      }
      if (!(key in item)) continue; // unknown filters are ignored, as the fixtures cannot model every one
      const actual = idOf(item[key]);
      if (typeof expected === "boolean" || typeof expected === "string" || typeof expected === "number") {
        if (String(actual) !== String(expected)) return false;
      }
    }
    return true;
  });

const paginate = (items: Obj[], params: Params) => {
  const limit = Math.min(Number(params.limit ?? 10) || 10, 100);
  let start = 0;
  if (typeof params.starting_after === "string") {
    const i = items.findIndex((o) => o.id === params.starting_after);
    start = i >= 0 ? i + 1 : items.length;
  }
  if (typeof params.page === "string" && /^\d+$/.test(params.page)) start = (Number(params.page) - 1) * limit;
  const data = items.slice(start, start + limit);
  return {
    data,
    has_more: start + limit < items.length,
    nextPage: start + limit < items.length ? String(Math.floor(start / limit) + 2) : null,
  };
};

/** A tiny subset of Stripe's search query language: `field:"value"`, `field~"substring"`, joined by AND/OR. */
const searchMatches = (item: Obj, query: string) => {
  const clauses = [...query.matchAll(/([a-z_][a-z0-9_.[\]'"]*)\s*(:|~)\s*["']?([^"'\s]+)["']?/gi)];
  if (clauses.length === 0) return true;
  const or = /\bOR\b/.test(query);
  const results = clauses.map(([, field, op, value]) => {
    const path = field.replace(/metadata\[['"]?([^'"\]]+)['"]?\]/, "metadata.$1").split(".");
    let actual: unknown = item;
    for (const p of path) actual = actual && typeof actual === "object" ? (actual as Obj)[p] : undefined;
    const a = String(idOf(actual) ?? "").toLowerCase();
    const v = value.toLowerCase();
    return op === "~" ? a.includes(v) : a === v;
  });
  return or ? results.some(Boolean) : results.every(Boolean);
};

type ListResult = { object: "list"; data: Obj[]; has_more: boolean; url: string };

const asApiListPromise = (result: ListResult, all: () => Obj[]) => {
  const promise = Promise.resolve(result) as Promise<ListResult> & Record<string | symbol, unknown>;
  promise.autoPagingToArray = async ({ limit }: { limit: number }) => all().slice(0, limit);
  promise.autoPagingEach = async (fn: (o: Obj) => unknown) => {
    for (const o of all()) if ((await fn(o)) === false) break;
  };
  promise[Symbol.asyncIterator] = async function* () {
    yield* all();
  };
  return promise;
};

let idCounter = 0;
const newId = (collection: keyof FixtureStore) => {
  const prefix: Partial<Record<keyof FixtureStore, string>> = {
    charges: "ch",
    payment_intents: "pi",
    customers: "cus",
    subscriptions: "sub",
    invoices: "in",
    products: "prod",
    prices: "price",
    refunds: "re",
    coupons: "PREVIEW",
    payment_links: "plink",
  };
  return `${prefix[collection] ?? "obj"}_Preview${String(++idCounter).padStart(4, "0")}`;
};

const notFound = (id: string) =>
  Object.assign(new Error(`No such object: '${id}'`), {
    type: "StripeInvalidRequestError",
    statusCode: 404,
    code: "resource_missing",
  });

const makeResource = (apiKey: string, name: string) => {
  const collection = RESOURCES[name];
  const store = () => getStore(apiKey);
  const items = () => (collection ? (store()[collection] as unknown as Obj[]) : []);
  const log = (method: string, args: unknown[]) => stripeCallLog.push({ resource: name, method, args, via: "sdk" });

  const methods: Record<string, (...args: never[]) => unknown> = {
    list: (params: Params = {}) => {
      log("list", [params]);
      const expand = ((params.expand as string[]) ?? []).map((e) => e.replace(/^data\./, ""));
      const filtered = filterList(collection, items(), params);
      const page = paginate(filtered, params);
      const result: ListResult = {
        object: "list",
        data: page.data.map((o) => present(store(), collection, o, expand)),
        has_more: page.has_more,
        url: `/v1/${collection}`,
      };
      return asApiListPromise(result, () => filtered.map((o) => present(store(), collection, o, expand)));
    },
    search: async (params: Params = {}) => {
      log("search", [params]);
      const expand = ((params.expand as string[]) ?? []).map((e) => e.replace(/^data\./, ""));
      const filtered = items().filter((o) => searchMatches(o, String(params.query ?? "")));
      const page = paginate(filtered, params);
      return {
        object: "search_result",
        data: page.data.map((o) => present(store(), collection, o, expand)),
        has_more: page.has_more,
        next_page: page.nextPage,
        url: `/v1/${collection}/search`,
      };
    },
    /** `GET /v1/account` (the key's own account): used by the profile form's key check. */
    retrieveCurrent: async () => {
      log("retrieveCurrent", []);
      if (name !== "accounts") throw notFound("account");
      return {
        id: "acct_1RkPreviewPlatform",
        object: "account",
        business_profile: { name: "Preview Platform GmbH" },
        settings: {
          dashboard: { display_name: "Preview Platform", timezone: "Europe/Zurich" },
          // Automatic payouts on the 4th of each month: the Balance widget shows this schedule when no payout is created.
          payouts: { schedule: { interval: "monthly", monthly_anchor: 4, delay_days: 7 } },
        },
        // Widgets lead multi-currency totals with it (the fixtures are a Swiss account).
        default_currency: "chf",
      };
    },
    retrieve: async (id: string | Params, params: Params = {}) => {
      log("retrieve", [id, params]);
      if (name === "balance") return clone(store().balance);
      const found = items().find((o) => o.id === id);
      if (!found) throw notFound(String(id));
      return present(store(), collection, found, (params.expand as string[]) ?? []);
    },
    create: async (params: Params = {}, options?: unknown) => {
      log("create", [params, options]);
      const created: Obj = {
        id: newId(collection),
        object: collection?.replace(/s$/, ""),
        created: NOW,
        livemode: !/_test_/.test(apiKey),
        ...params,
      };
      if (collection) items().unshift(created);
      return clone(created);
    },
    update: async (id: string, params: Params = {}, options?: unknown) => {
      log("update", [id, params, options]);
      const found = items().find((o) => o.id === id);
      if (!found) throw notFound(id);
      Object.assign(found, params);
      return clone(found);
    },
    cancel: async (id: string, params: Params = {}, options?: unknown) => {
      log("cancel", [id, params, options]);
      const found = items().find((o) => o.id === id);
      if (!found) throw notFound(id);
      Object.assign(found, { status: "canceled", canceled_at: NOW, ended_at: NOW });
      return clone(found);
    },
    del: async (id: string) => {
      log("del", [id]);
      return { id, object: collection, deleted: true };
    },
  };

  return new Proxy(methods, {
    get(target, method: string) {
      if (method in target) return target[method];
      if (method === "then") return undefined;
      return async (...args: unknown[]) => {
        log(method, args);
        throw new Error(`[preview] stripe.${name}.${method}() is not mocked by the preview harness`);
      };
    },
  });
};

/** Drop-in replacement for `createStripeClient` from `@src/lib/stripe-client`. */
export const createStripeClient = (apiKey: string): Stripe => {
  const cache = new Map<string, unknown>();
  return new Proxy({} as Stripe, {
    get(_target, prop: string) {
      if (prop === "then") return undefined;
      if (!cache.has(prop)) cache.set(prop, makeResource(apiKey, prop));
      return cache.get(prop);
    },
  });
};

// ------------------------------------------------------------------ fetch stub

const parseQuery = (search: URLSearchParams): Params => {
  const params: Params = {};
  for (const [rawKey, value] of search) {
    const m = rawKey.match(/^([^[]+)((?:\[[^\]]*\])*)$/);
    if (!m) continue;
    const [, base, brackets] = m;
    const parts = [...brackets.matchAll(/\[([^\]]*)\]/g)].map((x) => x[1]);
    if (parts.length === 0) params[base] = value;
    else if (parts[0] === "") params[base] = [...((params[base] as unknown[]) ?? []), value];
    else params[base] = { ...((params[base] as Params) ?? {}), [parts[0]]: value };
  }
  return params;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Installs a `fetch` that answers `https://api.stripe.com/v1/*` from the fixtures and refuses every other host. */
export const installFetchStub = () => {
  const stub = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (url.hostname !== "api.stripe.com") {
      throw new TypeError(`[preview] network access to ${url.hostname} is disabled in the preview harness`);
    }
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const key = (headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!key)
      return json(401, { error: { type: "invalid_request_error", message: "You did not provide an API key." } });
    const segments = url.pathname
      .replace(/^\/v1\/?/, "")
      .split("/")
      .filter(Boolean);
    const params = parseQuery(url.searchParams);
    stripeCallLog.push({ resource: segments.join("/"), method: init?.method ?? "GET", args: [params], via: "fetch" });
    const client = createStripeClient(key) as unknown as Record<
      string,
      Record<string, (...a: unknown[]) => Promise<unknown>>
    >;
    try {
      if (segments[0] === "balance" && segments.length === 1) return json(200, clone(getStore(key).balance));
      const collection = PATHS[segments[0]];
      const sdkName = Object.entries(RESOURCES).find(([, v]) => v === collection)?.[0];
      if (!collection || !sdkName)
        return json(404, {
          error: { type: "invalid_request_error", message: `Unrecognized request URL (GET: ${url.pathname}).` },
        });
      if (segments[1] === "search") return json(200, await client[sdkName].search(params));
      if (segments[1]) return json(200, await client[sdkName].retrieve(segments[1], params));
      return json(200, await client[sdkName].list(params));
    } catch (error) {
      const e = error as { statusCode?: number; message: string };
      return json(e.statusCode ?? 500, { error: { type: "invalid_request_error", message: e.message } });
    }
  };
  globalThis.fetch = stub as typeof fetch;
};
