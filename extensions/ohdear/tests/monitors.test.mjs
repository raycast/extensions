import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

// Run the real TypeScript modules with Raycast's native UI and network boundary stubbed.
function loadSource(name, mocks, modules = new Map()) {
  const filename = resolve(root, name);
  if (modules.has(filename)) return modules.get(filename);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  const module = { exports: {} };
  const nativeRequire = createRequire(filename);
  const require = (request) => {
    if (Object.hasOwn(mocks, request)) return mocks[request];
    if (request.startsWith(".")) {
      const target = resolve(dirname(filename), request);
      const source = [target, `${target}.ts`, `${target}.tsx`].find((path) => existsSync(path));
      return loadSource(source, mocks, modules);
    }
    return nativeRequire(request);
  };
  new Function("require", "module", "exports", outputText)(require, module, module.exports);
  modules.set(filename, module.exports);
  return module.exports;
}

const nativeApi = {
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      async getTokens() {
        return { accessToken: "test-token", isExpired: () => false };
      }
      async removeTokens() {}
    },
  },
  Cache: class extends Map {
    constructor() {
      super();
    }
  },
  Color: {},
  Icon: {},
};

const utils = {
  OAuthService: class {
    constructor(options) {
      Object.assign(this, options);
    }
    authorize() {
      throw new Error("Unexpected browser sign-in");
    }
  },
  withAccessToken: () => (command) => command,
};

const jsx = (type, props) => ({ type, props });
const jsxRuntime = { jsx, jsxs: jsx };
function nodes(node) {
  if (!node || typeof node !== "object") return [];
  return [
    node,
    ...Object.values(node.props ?? {})
      .flat(Infinity)
      .flatMap(nodes),
  ];
}

const defaultSettings = { sites: [], tags: [], warnings: true, snoozed: false, checks: [], hours: "1" };
const team = { id: 2, name: "Studio" };
const uptime = { id: 1, type: "uptime", enabled: true, label: "Uptime", latest_run_result: "failed", summary: "Down" };
const site = { id: 5, team_id: 2, type: "http", label: "example.com", checks: [uptime], tags: ["production"] };
const widgetData = loadSource("src/utils/widget-data.ts", { "@raycast/api": nativeApi, "@raycast/utils": utils });
const client = loadSource("src/api.ts", { "@raycast/api": nativeApi, "@raycast/utils": utils });

test("concurrent silent refresh rotates tokens once and saves the result in Raycast", async (t) => {
  let saved;
  const api = {
    ...nativeApi,
    OAuth: {
      ...nativeApi.OAuth,
      PKCEClient: class {
        getTokens() {
          return { accessToken: "expired", refreshToken: "old", isExpired: () => true };
        }
        setTokens(tokens) {
          saved = tokens;
        }
      },
    },
  };
  const oauth = loadSource("src/oauth.ts", { "@raycast/api": api, "@raycast/utils": utils });
  const request = t.mock.method(globalThis, "fetch", async (url, { method, body }) => {
    assert.equal(url, "https://ohdear.app/oauth/token");
    assert.equal(method, "POST");
    assert.deepEqual(Object.fromEntries(body), {
      client_id: "fc8db961-3007-4e91-b40e-a67be9b1ed0f",
      grant_type: "refresh_token",
      refresh_token: "old",
    });
    return Response.json({ access_token: "fresh", refresh_token: "new", expires_in: 300 });
  });
  assert.deepEqual(await Promise.all([oauth.storedToken(), oauth.authorize()]), ["fresh", "fresh"]);
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(saved, { access_token: "fresh", refresh_token: "new", expires_in: 300 });
});

test("a late refresh cannot restore a signed-out team or overwrite a new connection", async (t) => {
  const expired = { accessToken: "expired", refreshToken: "old", isExpired: () => true };
  let tokens = expired;
  let replacement;
  const save = t.mock.fn();
  class PKCEClient {
    getTokens() {
      return tokens;
    }
    setTokens = save;
  }
  const oauth = loadSource("src/oauth.ts", {
    "@raycast/api": { ...nativeApi, OAuth: { ...nativeApi.OAuth, PKCEClient } },
    "@raycast/utils": utils,
  });
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    async json() {
      tokens = replacement;
      return { access_token: "stale" };
    },
  }));

  await assert.rejects(oauth.storedToken(), oauth.AccessError);
  tokens = expired;
  replacement = { accessToken: "other-team", isExpired: () => false };
  assert.equal(await oauth.storedToken(), "other-team");
  assert.equal(save.mock.callCount(), 0);
});

test("widgets never start sign-in on missing or rejected refresh tokens and offer a command instead", async (t) => {
  let tokens = { accessToken: "expired", refreshToken: "old", isExpired: () => true };
  t.mock.method(nativeApi.OAuth.PKCEClient.prototype, "getTokens", async () => tokens);
  t.mock.method(nativeApi.OAuth.PKCEClient.prototype, "removeTokens", async () => {
    tokens = undefined;
  });
  const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 400 }));
  const launchCommand = t.mock.fn();
  const launchType = "user";
  let pending, error;
  const { useWidget } = loadSource("src/components/widget.tsx", {
    "@raycast/api": { ...nativeApi, launchCommand, LaunchType: { UserInitiated: launchType }, Action: "Action" },
    "@raycast/utils": {
      ...utils,
      usePromise(fn) {
        if (!error) pending = fn();
        return { error, data: { result: "previous connection" } };
      },
    },
    react: { useEffect() {} },
    "react/jsx-runtime": jsxRuntime,
  });
  for (const name of ["open-issues", "response-times"]) {
    error = undefined;
    useWidget(name);
    error = await pending.catch((e) => e);
    assert.match(error.message, /Connect to Oh Dear/);
    const { result, actions } = useWidget(name);
    assert.equal(result, undefined);
    assert.equal(launchCommand.mock.callCount(), 0);
    const connect = nodes(actions).find((node) => node.props?.title === "Connect to Oh Dear");
    await connect.props.onAction();
    assert.deepEqual(launchCommand.mock.calls[0].arguments, [{ name: "index", type: launchType }]);
    launchCommand.mock.resetCalls();
  }
  assert.equal(request.mock.callCount(), 1);
});

test("rejected access prompts reconnection instead of showing an empty monitor list", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  const removed = t.mock.method(nativeApi.OAuth.PKCEClient.prototype, "removeTokens");
  await assert.rejects(client.directory(), /Connect to Oh Dear/);
  assert.equal(removed.mock.callCount(), 1);
});

test("search ranks outages first, includes tag keywords and opens the failing report", () => {
  const data = {
    team,
    sites: [
      { ...site, id: 6, label: "a.example", checks: [{ ...uptime, latest_run_result: "succeeded" }] },
      { ...site, id: 7, label: "b.example", checks: [{ ...uptime, type: "cron", label: "Scheduled tasks" }] },
      site,
    ],
  };
  let filter = "all";
  const command = loadSource("src/index.tsx", {
    "@raycast/api": {
      ...nativeApi,
      Keyboard: { Shortcut: { Common: {} } },
      Action: { OpenInBrowser: "Open" },
      ActionPanel: {},
      List: { Item: "Monitor", Dropdown: {} },
    },
    "react/jsx-runtime": jsxRuntime,
    react: {
      useState: () => [
        filter,
        (value) => {
          filter = value;
        },
      ],
    },
    "@raycast/utils": { ...utils, usePromise: () => ({ data }) },
  }).default;
  const search = () => {
    const view = command({});
    return view.type(view.props);
  };
  const rows = () => nodes(search()).filter((node) => node.type === "Monitor");
  assert.deepEqual(
    rows().map((node) => node.props.id),
    ["5", "7", "6"],
  );
  assert.ok(rows()[0].props.keywords.includes("production"));
  assert.match(nodes(rows()[1]).find((node) => node.type === "Open").props.url, /scheduled-tasks\/list$/);
  search().props.searchBarAccessory.props.onChange("issues");
  assert.deepEqual(
    rows().map((node) => node.props.id),
    ["5", "7"],
  );
});

test("site pins keep their order and tags include new sites once", () => {
  const settings = { ...defaultSettings, sites: ["8", "5"], tags: ["production"] };
  const all = [site, { ...site, id: 6 }, { ...site, id: 8, tags: [] }];
  assert.deepEqual(
    widgetData.selectSites(all, settings).map((s) => s.id),
    [8, 5, 6],
  );
  assert.deepEqual(widgetData.selectSites(all, { ...defaultSettings, sites: ["42"] }), []);
});

test("open issues prioritizes outages, links to check reports and respects exclusions", () => {
  const checks = [
    { ...uptime, id: 2, type: "dns", latest_run_result: "warning" },
    { ...uptime, id: 3, type: "cron" },
    { ...uptime, id: 4, enabled: false },
    { ...uptime, id: 5, active_snooze: true },
    uptime,
  ];
  const { issues } = widgetData.issueList([{ ...site, checks }], defaultSettings);
  assert.deepEqual(
    issues.map((i) => i.id),
    ["1", "3", "2"],
  );
  assert.match(issues[1].url, /\/monitors\/5\/check\/scheduled-tasks\/list$/);
  const filtered = widgetData.issueList([{ ...site, checks }], {
    ...defaultSettings,
    checks: ["uptime"],
    snoozed: true,
  });
  assert.deepEqual(
    filtered.issues.map((i) => i.id),
    ["5", "1"],
  );
});

test("only completed, successful checks give an all-clear", () => {
  const title = (check) =>
    widgetData.issueList([{ ...site, checks: [{ ...uptime, ...check }] }], { ...defaultSettings, warnings: false })
      .title;
  assert.equal(title({ latest_run_result: "succeeded" }), "All checks passed");
  for (const check of [
    { enabled: false },
    { latest_run_result: null },
    { latest_run_result: "warning" },
    { active_snooze: true },
  ]) {
    assert.notEqual(title(check), "All checks passed");
  }
});

test("healthy rows only count matching enabled checks and never displace issues", () => {
  const passed = { ...uptime, latest_run_result: "succeeded" };
  const settings = { ...defaultSettings, healthy: true, warnings: false };
  const rows = (checks, options = settings) => widgetData.issueList([{ ...site, checks }], options).healthy;
  assert.deepEqual(rows([passed], defaultSettings), []);
  assert.deepEqual(rows([{ ...passed, enabled: false }]), []);
  for (const check of [
    uptime,
    { ...uptime, active_snooze: true },
    ...[null, "pending", "warning", "errored-or-timed-out"].map((latest_run_result) => ({
      ...uptime,
      latest_run_result,
    })),
  ]) {
    assert.deepEqual(rows([passed, { ...check, type: "dns" }]), []);
  }
  assert.equal(
    rows([passed, { ...uptime, type: "dns" }], { ...settings, checks: ["uptime"] })[0].label,
    "1 check passed",
  );
  const sites = Array.from({ length: 12 }, (_, id) => ({ ...site, id: id + 10, checks: [passed] }));
  const result = widgetData.issueList([...sites, site], settings);
  assert.equal(result.issues[0].label, "Down");
  assert.equal(result.healthy.length, 11);
});

test("monitor loading includes later pages and rejects incomplete results", async (t) => {
  const pages = [];
  let fail = false;
  t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    const params = new URL(url).searchParams;
    assert.equal(new URL(url).pathname, "/private-api/raycast/monitors");
    assert.equal(headers.Authorization, "Bearer test-token");
    assert.deepEqual([...params.keys()], ["page[number]"]);
    const page = Number(params.get("page[number]"));
    pages.push(page);
    if (fail && page === 2) return new Response("Unavailable", { status: 503 });
    return Response.json({
      team,
      connection_id: "first",
      data: [{ ...site, id: page }],
      links: { next: page === 1 ? "next" : null },
    });
  });
  const { sites: monitors, connection } = await client.directory();
  assert.equal(connection, "first");
  assert.deepEqual(
    monitors.map((s) => s.id),
    [1, 2],
  );
  assert.deepEqual(pages, [1, 2]);
  fail = true;
  await assert.rejects(client.directory(), /503/);
});

test("charts use UTC ranges, keep gaps and convert only HTTP seconds to milliseconds", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-12T12:00:00Z"));
  const paths = [];
  t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    assert.equal(headers.Authorization, "Bearer example-token");
    assert.match(url, /\/private-api\/raycast\/monitors\/\d+\/(http|tcp|ping)-uptime-metrics\?/);
    paths.push(url);
    const metric = url.includes("http-uptime")
      ? { total_time_in_seconds: 0.1289 }
      : url.includes("tcp-uptime")
        ? { time_to_connect_in_ms: 32 }
        : { average_time_in_ms: 6 };
    return Response.json({
      data: [
        { date: "2026-12-12 11:58:00", ...metric },
        { date: "2026-12-12 11:57:00", total_time_in_seconds: null },
      ],
    });
  });
  const sites = [
    site,
    { ...site, type: "tcp", id: 6 },
    { ...site, type: "ping", id: 7 },
    { ...site, type: "ai", id: 8 },
  ];
  const { charts } = await widgetData.responseCharts(sites, "6", AbortSignal.timeout(1000), "example-token");
  assert.deepEqual(
    charts.map((c) => c.points.map((p) => p.value)),
    [
      [null, 129],
      [null, 32],
      [null, 6],
    ],
  );
  assert.match(paths[0], /filter\[start\]=20261212060000&filter\[end\]=20261212120000&filter\[group_by\]=minute/);
  await widgetData.responseCharts([site], "24", AbortSignal.timeout(1000), "example-token");
  assert.match(paths.at(-1), /20261211120000.*group_by\]=hour/);
});

test("response charts show current uptime even when historical readings suggest otherwise", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-12T12:00:00Z"));
  const readings = [
    { date: "2026-12-12 11:57:00", total_time_in_seconds: 0.09 },
    { date: "2026-12-12 11:58:00", total_time_in_seconds: 0.125 },
    { date: "2026-12-12 11:59:00", total_time_in_seconds: 0 },
    { date: "2026-12-12 12:00:00", total_time_in_seconds: 0 },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: readings }));
  const sites = ["succeeded", "warning", "failed", "pending", "errored-or-timed-out", null].map((result, id) => ({
    ...site,
    id,
    checks: [
      { type: "performance", enabled: true },
      { ...uptime, latest_run_result: result },
    ],
    performance_check_settings: { threshold_in_ms: id === 0 ? 125 : 124 },
  }));
  const result = await widgetData.responseCharts(sites, "1", AbortSignal.timeout(1000), "test-token");
  let compact = false;
  const component = loadSource("src/widgets/response-times.tsx", {
    "@raycast/utils": { useCachedState: () => [compact] },
    "../components/widget": { useWidget: () => ({ result }) },
    "../utils/widget-data": widgetData,
    "react/jsx-runtime": jsxRuntime,
    "@raycast/api": {
      Action: { OpenInBrowser: "Open" },
      Widget: { Charts: { Item: "Chart" }, List: { Layout: { Rows: "rows" }, Item: "Row" } },
      Icon: { CircleFilled: "dot" },
      Color: { Green: "green", Orange: "orange", Red: "red", SecondaryText: "grey" },
    },
  }).default;
  const charts = nodes(component()).filter((node) => node.type === "Chart");
  assert.deepEqual(
    charts.map(({ props }) => [props.accessories[0].icon.tintColor, props.accessories.at(-1).text.value]),
    [
      ["green", "125 ms"],
      ["orange", "125 ms"],
      ["red", "Down"],
      ["grey", "Pending"],
      ["grey", "Unknown"],
      ["grey", "Unknown"],
    ],
  );
  assert.deepEqual(
    charts[2].props.points.map((point) => point.value),
    [90, 125, null, null],
  );
  compact = true;
  const list = component();
  assert.equal(list.props.layout, "rows");
  const rows = nodes(list).filter((node) => node.type === "Row");
  assert.deepEqual(
    rows.map(({ props }) => [
      props.id,
      props.icon.tintColor,
      props.accessories[0],
      nodes(props.actions).at(-1).props.url,
    ]),
    charts.map(({ props }) => [props.id, props.color, props.accessories.at(-1), nodes(props.actions).at(-1).props.url]),
  );
  readings.splice(0, 2);
  const empty = await widgetData.responseCharts(sites.slice(0, 1), "1", AbortSignal.timeout(1000), "test-token");
  result.charts = empty.charts;
  assert.equal(nodes(component()).find((node) => node.type === "Row").props.accessories[0].text.value, "Up");
});

test("Search Monitors opens widget settings and saves independent filters that widgets read on launch", async (t) => {
  const storage = new Map();
  const manifest = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const api = {
    ...nativeApi,
    Keyboard: { Shortcut: { Common: {} } },
    List: { Item: "Monitor", Dropdown: {} },
    LaunchType: { UserInitiated: "user" },
    launchCommand({ name, context }) {
      const command = manifest.commands.find((command) => command.name === name);
      assert.ok(command, "Widget actions must launch a registered command");
      return loadSource(`src/${command.name}.tsx`, mocks).default({ launchContext: context });
    },
    LocalStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    Form: { Dropdown: { Item: "Option" }, TagPicker: { Item: "Token" }, Checkbox: "Checkbox" },
    Action: { SubmitForm: "Submit", OpenInBrowser: "Open" },
    Widget: { List: { Layout: { Rows: "rows" }, Item: "Issue" }, Charts: { Item: "Chart" }, EmptyState: "Empty" },
    popToRoot() {},
    showToast() {},
    Toast: { Style: {} },
  };
  let draft, pending, data;
  let refreshing = false;
  let error;
  const cache = new Map();
  const mocks = {
    "@raycast/api": api,
    "react/jsx-runtime": jsxRuntime,
    react: {
      useState: (initial) => [
        draft ?? initial,
        (value) => {
          draft = value;
        },
      ],
      useEffect() {},
    },
    "@raycast/utils": {
      ...utils,
      useCachedState(key, initial) {
        return [cache.get(key) ?? initial, (value) => cache.set(key, value)];
      },
      usePromise(fn, args) {
        if (!data && !error) pending = fn(...args);
        return { data, error, isLoading: refreshing || (!data && !error) };
      },
    },
  };
  const calls = [];
  let connection_id = "first";
  const other = { ...site, id: 9, label: "other.example", tags: [] };
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    if (url.includes("uptime-metrics")) return Response.json({ data: [] });
    return Response.json({
      team,
      connection_id,
      data: [site, other],
      links: { next: null },
    });
  });
  async function edit(widget, update) {
    data = draft = undefined;
    const widgetNodes = await render(widget);
    const picker = await widgetNodes.find((node) => node.props?.title === "Edit Widget Settings").props.onAction();
    data = undefined;
    picker.type(picker.props);
    data = await pending;
    const form = picker.type(picker.props);
    const fields = () => nodes(form.type(form.props));
    const change = (id, value) =>
      fields()
        .find((node) => node.props?.id === id)
        .props.onChange(value);
    update(change, (id) => fields().find((node) => node.props?.id === id)?.props.value);
    await fields()
      .find((node) => node.type === "Submit")
      .props.onSubmit();
  }
  await edit("open-issues", (change, value) => {
    assert.equal(value("display"), undefined);
    change("tags", ["production"]);
  });
  await edit("response-times", (change, value) => {
    assert.equal(value("display"), "charts");
    change("sites", ["9"]);
    change("hours", "24");
  });
  assert.equal(storage.size, 2);
  t.mock.method(nativeApi.OAuth.PKCEClient.prototype, "getTokens", async () => ({
    accessToken: "rotated",
    isExpired: () => false,
  }));
  async function render(name) {
    data = undefined;
    const component = loadSource(`src/widgets/${name}.tsx`, mocks).default;
    assert.equal(component().props.isLoading, true);
    data = await pending;
    return nodes(component());
  }
  const issues = await render("open-issues");
  assert.deepEqual(
    issues.filter((node) => node.type === "Issue").map((node) => node.props.title),
    ["example.com"],
  );
  const charts = await render("response-times");
  assert.deepEqual(
    charts.filter((node) => node.type === "Chart").map((node) => node.props.title),
    ["other.example"],
  );
  assert.match(calls.at(-1), /\/9\/http-uptime-metrics.*group_by\]=hour/);
  await edit("response-times", (change, value) => {
    change("tags", ["production"]);
    change("display", "compact");
    assert.equal(value("hours"), undefined);
  });
  const compact = await render("response-times");
  assert.equal(compact[0].props.layout, "rows");
  assert.deepEqual(
    compact.filter((node) => node.type === "Issue").map((node) => node.props.title),
    ["other.example", "example.com"],
  );
  assert.match(calls.at(-1), /group_by\]=minute/);
  const responseTimes = loadSource("src/widgets/response-times.tsx", mocks).default;
  refreshing = true;
  assert.equal(responseTimes().props.layout, "rows");
  refreshing = false;
  data = undefined;
  error = new Error("Offline");
  const failed = responseTimes();
  assert.equal(failed.props.layout, "rows");
  assert.equal(nodes(failed).find((node) => node.type === "Empty").props.title, "Couldn’t refresh");
  assert.equal(
    nodes(failed).some((node) => node.type === "Issue"),
    false,
  );
  error = undefined;
  await edit("response-times", (change, value) => {
    assert.equal(value("display"), "compact");
    change("display", "charts");
    assert.equal(value("hours"), "24");
    assert.deepEqual(value("sites"), ["9"]);
    assert.deepEqual(value("tags"), ["production"]);
  });
  assert.equal((await render("response-times")).filter((node) => node.type === "Chart").length, 2);
  connection_id = "second";
  assert.equal((await render("response-times")).filter((node) => node.type === "Chart").length, 0);
  assert.equal((await render("open-issues")).filter((node) => node.type === "Issue").length, 2);
  other.checks = ["uptime", "dns"].map((type) => ({ ...uptime, type, latest_run_result: "succeeded" }));
  await edit("open-issues", (change, value) => {
    assert.equal(value("healthy"), false);
    change("healthy", true);
  });
  const rows = (await render("open-issues")).filter((node) => node.type === "Issue");
  assert.deepEqual(
    rows.map((row) => row.props.accessories[0].text.value),
    ["Down", "2 checks passed"],
  );
  assert.match(rows[1].props.actions.props.children.props.url, /\/monitors\/9\/active-checks$/);
});
