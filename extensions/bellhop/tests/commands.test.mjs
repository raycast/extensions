// Test the actual command entry points with isolated stores, Raycast UI doubles,
// and a runner that never calls macOS notification services.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import {
  createFixtureHome,
  createRunner,
  count,
  SQLITE3,
} from "./helpers/fixture.mjs";

const h = (globalThis.commandFixture = {});
const stub = (source) => "data:text/javascript," + encodeURIComponent(source);
const api = stub(`
 const h=globalThis.commandFixture;
 export const closeMainWindow=async()=>{h.closed++};
 export const environment={assetsPath:"/fixture/assets",get supportPath(){return h.fixture.root},isDevelopment:false};
 export const getPreferenceValues=()=>h.prefs, getApplications=async()=>{h.lookups++;return h.apps};
 const template=type=>Object.assign(()=>null,{Item:type});
 export const Widget={EmptyState:"empty",List:template("widget-list-item"),Charts:template("widget-chart"),Stats:template("widget-stat")};
 export const launchCommand=async options=>{h.launches.push(options);},LaunchType={UserInitiated:"userInitiated"};
 export const getFrontmostApplication=async()=>({bundleId:h.front});
 export const open=async url=>h.opened=url, openExtensionPreferences=async()=>{};
 export const showHUD=async title=>h.huds.push(title), showToast=async options=>{
   h.toasts.push(options);return Object.assign(options,{hide:async()=>{}});
 };
 export const confirmAlert=async options=>{h.alert=options;return h.confirm};
 export const Alert={ActionStyle:{}},PopToRootType={},Color={},Icon={},Keyboard={Shortcut:{Common:{}}},Toast={Style:{Success:"ok",Failure:"error",Animated:"animated"}};
 export const Action=Object.assign(()=>null,{Style:{},CopyToClipboard:"copy",Push:"push",SubmitForm:"submit"});
 export const Form=Object.assign(()=>null,{TextField:"field",TagPicker:Object.assign(()=>null,{Item:"tag"}),Dropdown:Object.assign(()=>null,{Item:"dropdown"}),Description:"description"});
 export const useNavigation=()=>({pop:()=>{h.popped++}});
 export const List=Object.assign(()=>null,{Section:"section",Item:"item",EmptyView:"empty",Dropdown:Object.assign(()=>null,{Item:"dropdown-item"})});
 export const ActionPanel=Object.assign(()=>null,{Section:"panel",Submenu:"submenu"});
 export const LocalStorage={
   async getItem(k){if(h.failRead===k)throw new Error("transient");return h.storage.get(k)},
   async setItem(k,v){if(h.failWrite===k)throw new Error("disk full");h.storage.set(k,v)},
   async removeItem(k){h.storage.delete(k)}
 };
 export class Cache{get(k){return h.cache.get(k)} set(k,v){h.cache.set(k,v)} remove(k){h.cache.delete(k)}}
`);
const utils = stub(`
 const h=globalThis.commandFixture;
 export const showFailureToast=async(error,options)=>h.errors.push({error,options});
 export const usePromise=(load,args=[])=>{h.loader=()=>load(...args);return {data:h.data,isLoading:false,revalidate:h.retry,error:h.error}};
`);
const panel = stub(`export const startPanel=(binary,content)=>{
   const h=globalThis.commandFixture;h.progress=content;
   return async final=>{h.progressDone=true;return final?presentPanel(binary,final):false};
 };
 export const presentPanel=async (binary,content)=>{
  const h=globalThis.commandFixture;h.panels.push({binary,...content});return h.available;
}`);
const hooks = stub(`
 const h=globalThis.commandFixture;
 export const useState=initial=>{
  const key=Array.isArray(initial)?"selected":initial;
  const current=h[key]??initial;
  return [current,change=>{h[key]=typeof change==="function"?change(current):change}];
 };
 export const useEffect=fn=>{h.cleanup?.();h.cleanup=fn()};
`);
const home = stub(
  "export const homedir=()=>globalThis.commandFixture.fixture.home",
);
const exec =
  stub(`export const run=(...args)=>globalThis.commandFixture.runner(...args);
 export const describeFailure=()=>"mocked service failure";`);
const lock = stub("export const withNotificationLock=async(dir,work)=>work()");
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/src/")) {
      const url = {
        "@raycast/api": api,
        "swift:../BellhopPanel": stub("export {}"),
        "@raycast/utils": utils,
        "./lib/panel.ts": panel,
        "node:os": home,
        "./exec.ts": exec,
        react: hooks,
        "./lib/lock.ts": process.platform === "darwin" ? undefined : lock,
      }[specifier];
      if (url) return { url, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".tsx")) {
      const { outputText } = ts.transpileModule(
        readFileSync(new URL(url), "utf8"),
        {
          fileName: decodeURIComponent(new URL(url).pathname),
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            inlineSourceMap: true,
            inlineSources: true,
            module: ts.ModuleKind.ESNext,
            jsx: ts.JsxEmit.ReactJSX,
          },
        },
      );
      return { format: "module", source: outputText, shortCircuit: true };
    }
    return next(url, context);
  },
});
const { default: notificationWidget } =
  await import("../src/widgets/notifications.tsx");
const { default: countWidget } =
  await import("../src/widgets/notification-counts.tsx");
const { default: activityWidget } =
  await import("../src/widgets/notification-activity.tsx");
const { widgetSettings, editWidget } = await import("../src/widget-support.ts");
const { default: groups } = await import("../src/notification-groups.tsx");
const { default: favorite } = await import("../src/clear-favorite-group.ts");
const { loadGroups, changeGroups } = await import("../src/groups.ts");
const { default: peek } = await import("../src/peek-notifications.ts");
const { default: replay } = await import("../src/show-last-clear.ts");
const { default: all, runClearNotifications } =
  await import("../src/clear-notifications.ts");
const { default: current } = await import("../src/clear-current-app.ts");
const { default: except } = await import("../src/clear-except-current.ts");
const { default: older } = await import("../src/clear-older.ts");
const { default: byApp } =
  await import("../src/clear-notifications-by-app.tsx");
const { default: statistics } =
  await import("../src/notification-statistics.tsx");
const { default: diagnostics } =
  await import("../src/notification-diagnostics.tsx");
const { readKeepList, setKept } = await import("../src/keep-list.ts");
const { loadStatistics } = await import("../src/statistics.ts");
const { toastOptions } = await import("../src/feedback.ts");
const statsKey = "notification-statistics-v1";
function setup(t) {
  const fixture = createFixtureHome({
    apps: { mail: 3, chat: 2, other: 1 },
    archives: { mail: 600 },
  });
  Object.assign(h, {
    fixture,
    ...createRunner(),
    front: "chat",
    apps: [
      { bundleId: "mail", name: "Mail", path: "/Mail" },
      { bundleId: "chat", name: "Chat" },
    ],
    storage: new Map([["clear-disclosure-v1", true]]),
    cache: new Map(),
    prefs: { age: "24", feedback: "detailed", statistics: true },
    huds: [],
    launches: [],
    opened: undefined,
    alert: undefined,
    panels: [],
    available: true,
    progress: undefined,
    progressDone: false,
    closed: 0,
    toasts: [],
    errors: [],
    lookups: 0,
    failRead: undefined,
    failWrite: undefined,
    data: undefined,
    error: undefined,
    confirm: false,
    selected: [],
    "": "",
    popped: 0,
    all: "all",
    waiting: "waiting",
    retry: async () => {},
    cleanup: undefined,
  });
  t.after(() => {
    h.cleanup?.();
    fixture.cleanup();
  });
  return () => count(fixture.dbPath, "record");
}
const check = (name, body, macOnly = false) =>
  test(
    name,
    { skip: !SQLITE3 || (macOnly && process.platform !== "darwin") },
    async (t) => body(setup(t)),
  );
async function view(component) {
  h.data = undefined;
  h.error = undefined;
  component();
  try {
    h.data = await h.loader();
  } catch (error) {
    h.error = error;
  }
  return component();
}
function nodes(element) {
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (!element?.props) return [];
  return [
    element.props,
    ...nodes(element.props.children),
    ...nodes(element.props.actions),
  ];
}
function get(element, title) {
  const item = nodes(element.actions ?? element).find((p) => p.title === title);
  assert.ok(item, `Cannot find ${title}`);
  return item;
}

check(
  "frontmost exclusion composes with permanent keep, explicit current overrides keep",
  async (remaining) => {
    await setKept("mail", "always");
    await except();
    assert.equal(remaining(), 5);
    assert.equal(h.panels[0].title, "1 notification cleared");
    assert.equal(h.panels[0].subtitle, "1 app · 5 kept");
    h.front = "mail";
    await current();
    assert.equal(remaining(), 2);
    assert.deepEqual(h.panels[1].rows, [
      { identifier: "mail", name: "Mail", count: 3 },
    ]);
    assert.equal(h.lookups, 1);
    assert.equal((await loadStatistics()).runs, 2);
    assert.deepEqual(
      h.calls.filter((call) => call.file !== SQLITE3).map((c) => c.args.at(-1)),
      [
        "gui/501/com.apple.notificationcenterui.agent",
        "gui/501/com.apple.UserNotificationCenterAgent",
        "gui/501/com.apple.usernoted",
        "gui/501/com.apple.notificationcenterui.agent",
      ].map((s) => s.replace("501", String(process.getuid?.() ?? 501))),
    );
  },
);
check(
  "missing current app never clears everything, even in silent mode",
  async (remaining) => {
    h.front = undefined;
    h.prefs.feedback = "silent";
    await except();
    await current();
    assert.equal(h.errors.length, 2);
    assert.equal(remaining(), 6);
    assert.deepEqual(h.calls, []);
  },
);
check(
  "compact uses one line, silent omits successes, and a repeated empty shortcut skips refresh",
  async (remaining) => {
    h.prefs.feedback = "compact";
    h.prefs.statistics = false;
    await all();
    assert.equal(remaining(), 0);
    assert.deepEqual(h.huds, ["Cleared 6 notifications from 3 apps"]);
    h.prefs.feedback = "silent";
    await all();
    assert.equal(h.huds.length, 1);
    assert.equal(h.panels.length, 0);
    assert.equal(h.toasts.length, 0);
    assert.equal(h.lookups, 0);
    assert.equal(h.calls.filter((call) => call.file !== SQLITE3).length, 3);
    assert.deepEqual([...h.storage.keys()], ["clear-disclosure-v1"]);
  },
);
check(
  "older command validates the preference and preserves archived and kept apps",
  async (remaining) => {
    await setKept("other", "hour");
    h.prefs.age = "0";
    await older();
    assert.equal(remaining(), 6);
    assert.equal(h.errors.length, 1);
    h.prefs.age = "1";
    await older();
    assert.equal(remaining(), 4);
    assert.deepEqual(h.panels[0].rows, [
      { identifier: "chat", name: "Chat", count: 2 },
    ]);
  },
);
check(
  "a transient storage failure cannot overwrite protected apps or clear notifications",
  async (remaining) => {
    await setKept("mail", "always");
    h.failRead = "kept-apps";
    await assert.rejects(setKept("chat", "hour"), /transient/);
    await all();
    assert.equal(remaining(), 6);
    assert.equal(h.errors.length, 1);
    h.failRead = undefined;
    assert.deepEqual(await readKeepList(), [{ identifier: "mail" }]);
  },
);
check(
  "two concurrent invocations produce only one refresh",
  async (remaining) => {
    const settled = await Promise.allSettled([
      runClearNotifications(),
      runClearNotifications(),
    ]);
    assert.equal(settled.filter((r) => r.status === "rejected").length, 1);
    assert.equal(h.calls.filter((call) => call.file !== SQLITE3).length, 3);
    assert.equal(remaining(), 0);
  },
  true,
);
check(
  "warnings are visible in silent mode even when stats fail",
  async (remaining) => {
    h.prefs.feedback = "silent";
    h.failWrite = statsKey;
    Object.assign(
      h,
      createRunner(() => ({ code: 1 })),
    );
    await all();
    assert.equal(remaining(), 0);
    assert.equal(h.toasts[0].style, "error");
    assert.match(h.toasts[0].message, /Statistics could not/);
    assert.match(h.toasts[0].title, /could not be refreshed/);
    await toastOptions({
      outcome: "permission",
      title: "Access",
    }).primaryAction.onAction();
    assert.match(h.opened, /Privacy_AllFiles/);
  },
);
check(
  "multi-select reviews protected apps and honors cancellation, then clears only the selection",
  async (remaining) => {
    await setKept("mail", "always");
    const list = await view(byApp);
    get(get(list, "Mail"), "Select App").onAction();
    get(get(byApp(), "Chat"), "Select App").onAction();
    const review = get(byApp(), "Clear Selected Apps (2)");
    await review.onAction();
    assert.equal(remaining(), 6);
    assert.match(h.alert.message, /Mail \(kept\)/);
    h.confirm = true;
    await review.onAction();
    assert.equal(remaining(), 1);
    assert.deepEqual(h.selected, []);
    assert.equal(h.toasts.at(-1).style, "ok");
    const after = await view(byApp);
    assert.ok(get(after, "Mail"));
    assert.ok(get(after, "Protected Apps Without Notifications"));
  },
);
check(
  "row actions support temporary protection, pinning, removal and clearing one app",
  async (remaining) => {
    const row = async () => get(await view(byApp), "Chat");
    await get(await row(), "Keep Until Tomorrow").onAction();
    assert.ok((await readKeepList())[0].until > Date.now());
    await get(await row(), "Keep for One Hour").onAction();
    assert.ok((await readKeepList())[0].until <= Date.now() + 3600000);
    await get(await row(), "Always Keep This App").onAction();
    assert.equal((await readKeepList())[0].until, undefined);
    await get(await row(), "Stop Keeping This App").onAction();
    assert.deepEqual(await readKeepList(), []);
    await get(await row(), "Clear Notifications").onAction();
    assert.equal(remaining(), 4);
  },
);
check(
  "damaged protection hides destructive actions and reset requires confirmation",
  async (remaining) => {
    h.storage.set("kept-apps", "{");
    const list = await view(byApp);
    assert.ok(!nodes(list).some((p) => p.title === "Clear All Notifications"));
    const reset = get(list, "Reset App Protection");
    await reset.onAction();
    assert.equal(h.storage.get("kept-apps"), "{");
    h.confirm = true;
    await reset.onAction();
    assert.deepEqual(await readKeepList(), []);
    assert.equal(remaining(), 6);
  },
);
check(
  "diagnostics and statistics report counts and timings without additional clears",
  async (remaining) => {
    const d = await view(diagnostics);
    assert.ok(get(d, "Store compatibility"));
    assert.equal(remaining(), 6);
    await current();
    const after = await view(diagnostics);
    assert.ok(get(after, "Last recorded engine time"));
    const stats = await view(statistics);
    assert.equal(get(stats, "Chat").accessories[0].text, "2");
    const reset = get(stats, "Reset Statistics");
    await reset.onAction();
    assert.equal((await loadStatistics()).runs, 1);
    h.confirm = true;
    await reset.onAction();
    assert.equal((await loadStatistics()).runs, 0);
    assert.equal(remaining(), 4);
  },
);
check(
  "damaged local statistics can be reset without clearing notifications",
  async (remaining) => {
    h.storage.set(statsKey, "invalid");
    assert.ok(get(await view(diagnostics), "Statistics"));
    const list = await view(statistics);
    assert.ok(get(list, "Cannot read statistics"));
    h.confirm = true;
    await get(list, "Reset Statistics").onAction();
    assert.equal(remaining(), 6);
  },
);

check(
  "deselecting an app or the whole selection does not issue a clear",
  async (remaining) => {
    const list = await view(byApp);
    get(get(list, "Mail"), "Select App").onAction();
    get(get(byApp(), "Mail"), "Deselect App").onAction();
    assert.deepEqual(h.selected, []);
    get(get(byApp(), "Mail"), "Select App").onAction();
    get(byApp(), "Deselect All").onAction();
    assert.deepEqual(h.selected, []);
    assert.equal(remaining(), 6);
  },
);
check(
  "interactive commands surface protection and clear failures",
  async (remaining) => {
    const list = await view(byApp);
    h.failWrite = "kept-apps";
    await get(get(list, "Mail"), "Always Keep This App").onAction();
    assert.equal(h.errors.length, 1);
    h.failRead = "kept-apps";
    await get(list, "Clear All Notifications").onAction();
    assert.equal(h.errors.length, 2);
    assert.equal(remaining(), 6);
  },
);

check(
  "the no-view clear sends app rows to the native panel, including the empty state",
  async (remaining) => {
    await all();
    assert.equal(remaining(), 0);
    assert.deepEqual(h.panels[0], {
      binary: "/fixture/assets/compiled_raycast_swift/BellhopPanel",
      placement: undefined,
      appearance: undefined,
      duration: undefined,
      title: "6 notifications cleared",
      subtitle: "3 apps",
      warning: undefined,
      rows: [
        { identifier: "mail", name: "Mail", count: 3 },
        { identifier: "chat", name: "Chat", count: 2 },
        { identifier: "other", name: "Other", count: 1 },
      ],
    });
    await all();
    assert.equal(h.panels[1].title, "Nothing to clear");
    assert.equal(h.closed, 2);
    assert.deepEqual(h.huds, []);
  },
);

check(
  "a missing native panel falls back to one HUD without repeating the clear",
  async (remaining) => {
    h.available = false;
    await all();
    assert.equal(remaining(), 0);
    assert.deepEqual(h.huds, ["6 notifications cleared · Mail × 3"]);
    assert.equal(h.panels.length, 1);
    assert.equal(h.calls.filter((c) => c.file === SQLITE3).length, 2);
  },
);

check("detailed mode keeps refresh warnings visible", async () => {
  Object.assign(
    h,
    createRunner(() => ({ code: 1 })),
  );
  await all();
  assert.match(h.panels[0].warning, /visible/);
  assert.equal(h.panels[0].rows[0].name, "Mail");
});

check(
  "diagnostics can preview detailed feedback without running a clear",
  async (remaining) => {
    const d = await view(diagnostics);
    const calls = h.calls.length;
    await get(d, "Preview Detailed Feedback").onAction();
    assert.equal(h.panels[0].title, "24 notifications cleared");
    assert.equal(h.panels[0].rows.length, 4);
    assert.equal(h.calls.length, calls);
    assert.equal(remaining(), 6);
  },
);

check(
  "fallback covers empty clears and warnings without fabricating counts",
  async (remaining) => {
    h.available = false;
    await all();
    await all();
    assert.equal(remaining(), 0);
    assert.equal(h.huds[1], "Nothing to clear");
    h.cache.clear();
    Object.assign(
      h,
      createRunner(() => ({ code: 1 })),
    );
    await all();
    assert.match(h.huds[2], /may remain visible/);
  },
);

check(
  "a warm change cannot extend the previous full refresh, and a failure forces a full retry",
  async (remaining) => {
    const completed = String(Date.now() - 3500);
    h.cache.set("completed-refresh", completed);
    await runClearNotifications({ only: ["chat"] });
    assert.equal(h.cache.get("completed-refresh"), completed);
    assert.equal(h.calls.filter((c) => c.file !== SQLITE3).length, 1);
    Object.assign(
      h,
      createRunner(() => ({ code: 1 })),
    );
    const report = await runClearNotifications({ only: ["mail"] });
    assert.ok(report.message);
    assert.equal(h.cache.has("completed-refresh"), false);
    Object.assign(h, createRunner());
    await runClearNotifications();
    assert.equal(h.calls.filter((c) => c.file !== SQLITE3).length, 3);
    assert.equal(remaining(), 0);
  },
);

check(
  "always refresh opts out of reusing recently restarted agents",
  async () => {
    h.prefs.alwaysRefresh = true;
    await all();
    await all();
    assert.equal(h.calls.filter((c) => c.file !== SQLITE3).length, 6);
  },
);

check(
  "private feedback keeps app identifiers out of the native payload and HUD fallback",
  async () => {
    h.prefs = {
      ...h.prefs,
      feedback: "private",
      placement: "topRight",
      appearance: "light",
      duration: "extended",
    };
    h.available = false;
    await all();
    assert.deepEqual(h.panels[0].rows, []);
    assert.equal(h.panels[0].placement, "topRight");
    assert.equal(h.panels[0].appearance, "light");
    assert.equal(h.panels[0].duration, "extended");
    assert.equal(h.lookups, 0);
    assert.doesNotMatch(JSON.stringify([h.panels, h.huds]), /mail|chat|other/i);
  },
);

check(
  "slow refresh shows confirmed counts first and finishes in the same panel",
  async (remaining) => {
    const run = h.runner;
    let release;
    const block = new Promise((resolve) => {
      release = resolve;
    });
    h.runner = async (file, args, options) => {
      if (file === "/bin/launchctl") await block;
      return run(file, args, options);
    };
    const completion = all();
    try {
      for (let i = 0; i < 100 && !h.progress; i++)
        await new Promise((resolve) => setTimeout(resolve, 15));
      assert.equal(remaining(), 0);
      assert.equal(h.progress.kind, "pending");
      assert.equal(h.progress.title, "6 notifications cleared");
      assert.match(h.progress.subtitle, /Refreshing/);
      assert.equal(h.panels.length, 0);
    } finally {
      release();
      await completion;
    }
    assert.equal(h.progressDone, true);
    assert.equal(h.panels.length, 1);
    assert.equal(h.panels[0].subtitle, "3 apps");
  },
);

check(
  "Peek reads counts only and displays the actual active protection rules",
  async (remaining) => {
    await setKept("mail", "always");
    await peek();
    assert.equal(h.panels[0].title, "6 notifications waiting");
    assert.equal(h.panels[0].subtitle, "3 apps · 3 protected");
    assert.equal(h.panels[0].rows[0].kept, true);
    assert.equal(remaining(), 6);
    assert.ok(
      h.calls.every((c) => c.file === SQLITE3 && c.args.includes("-readonly")),
    );
    assert.equal((await loadStatistics()).runs, 0);
    h.failRead = "kept-apps";
    await peek();
    assert.equal(h.errors.length, 1);
    assert.equal(h.panels.length, 1);
    assert.equal(remaining(), 6);
  },
);
check(
  "last nonempty clear can be replayed without another write and reset removes it",
  async (remaining) => {
    h.prefs.statistics = false;
    await replay();
    assert.equal(h.panels[0].subtitle, "Tracking is paused");
    h.prefs.statistics = true;
    await replay();
    assert.match(h.panels.at(-1).subtitle, /next nonempty/);
    await all();
    await all();
    const calls = h.calls.length;
    await replay();
    assert.equal(h.panels.at(-1).kind, "replay");
    assert.equal(h.panels.at(-1).title, "6 notifications cleared");
    assert.equal(h.calls.length, calls);
    assert.equal((await loadStatistics()).runs, 2);
    const ui = await view(statistics);
    await get(ui, "Show Last Clear").onAction();
    assert.equal(h.panels.at(-1).kind, "replay");
    h.confirm = true;
    await get(ui, "Reset Statistics").onAction();
    await replay();
    assert.equal(h.panels.at(-1).title, "No recorded clear yet");
    assert.equal(remaining(), 0);
  },
);

check(
  "statistics shows per-app and total charts with a 30-day filter",
  async () => {
    await all();
    const ui = await view(statistics);
    await get(ui, "View 7-Day Activity").onAction();
    assert.equal(h.panels.at(-1).series.points.length, 7);
    assert.equal(h.panels.at(-1).series.points.at(-1), 6);
    await get(get(ui, "Mail"), "Show App Activity").onAction();
    assert.equal(h.panels.at(-1).series.points.at(-1), 3);
    assert.equal(h.panels.at(-1).rows[0].name, "Mail");
    ui.props.searchBarAccessory.props.onChange("month");
    await get(statistics(), "View 30-Day Activity").onAction();
    assert.equal(h.panels.at(-1).series.points.length, 30);
    const d = await view(diagnostics);
    assert.equal(
      get(d, "Refresh strategy").accessories[0].text,
      "All services",
    );
    assert.match(get(d, "Notification Center UI").accessories[0].text, /ms/);
    assert.ok(get(d, "Delivery service"));
  },
);

async function push(item) {
  const { type, props } = item.target;
  return view(() => type(props));
}

check(
  "new group form, editing and favorite respect protection in both stores",
  async (remaining) => {
    const list = await view(groups);
    const form = await push(get(list, "New Group"));
    const submit = get(form, "Save Group").onSubmit;
    assert.equal(await submit({ name: "Work", apps: [] }), false);
    assert.equal(await submit({ name: "Work", apps: ["not-here"] }), false);
    assert.equal(await submit({ name: "  ", apps: ["mail"] }), false);
    assert.equal(h.popped, 0);
    assert.equal(await submit({ name: "Work", apps: ["mail", "chat"] }), true);
    assert.equal(h.popped, 1);
    const work = get(await view(groups), "Work");
    await get(work, "Make Favorite").onAction();
    const edit = await push(get(work, "Edit Group"));
    assert.equal(
      await get(edit, "Save Group").onSubmit({
        name: "Updates",
        apps: ["mail", "chat"],
      }),
      true,
    );
    await setKept("mail", "always");
    const updated = get(await view(groups), "Updates");
    assert.equal(updated.accessories[0].tag.value, "Favorite");
    const review = await push(get(updated, "Review Group"));
    assert.equal(get(review, "Mail").accessories.at(-1).tag.value, "Protected");
    assert.equal(get(review, "Chat").accessories.at(-1).tag.value, "Ready");
    await favorite();
    assert.equal(remaining(), 4);
    assert.equal(h.panels.at(-1).rows[0].name, "Chat");
    assert.equal(h.panels.at(-1).rows.length, 1);
    await peek();
    assert.equal(h.panels.at(-1).rows[0].kept, true);
    await get(updated, "Remove Favorite").onAction();
    assert.equal((await loadGroups()).favoriteId, undefined);
  },
);

check(
  "explicit confirmation applies only selected unprotected group members, including after a rule change",
  async (remaining) => {
    await changeGroups({ kind: "save", name: "Work", apps: ["mail", "chat"] });
    const entry = get(await view(groups), "Work");
    const clear = get(entry, "Review and Clear Group");
    await clear.onAction();
    assert.equal(remaining(), 6);
    await setKept("chat", "always");
    h.confirm = true;
    await clear.onAction();
    assert.equal(remaining(), 3);
    assert.equal(h.toasts.at(-1).style, "ok");
    const before = await loadGroups();
    await changeGroups({
      kind: "save",
      group: before.groups[0],
      name: "Work",
      apps: ["other"],
    });
    await clear.onAction();
    assert.equal(remaining(), 3);
    assert.match(h.errors.at(-1).error.message, /changed/);
  },
);

check(
  "the picker creates, protects and removes a group without touching notifications",
  async (remaining) => {
    const list = await view(byApp);
    get(get(list, "Mail"), "Select App").onAction();
    get(get(byApp(), "Chat"), "Select App").onAction();
    const form = await push(get(byApp(), "Save Selection as Group"));
    assert.deepEqual(get(form, "Apps").defaultValue, ["mail", "chat"]);
    await get(form, "Save Group").onSubmit({
      name: "Later",
      apps: ["mail", "chat"],
    });
    const later = get(await view(groups), "Later");
    await get(later, "Make Favorite").onAction();
    await get(later, "Protect Group for One Hour").onAction();
    assert.equal((await readKeepList()).length, 2);
    await get(later, "Protect Group Until Tomorrow").onAction();
    const before = h.calls.length;
    await favorite();
    assert.equal(h.calls.length, before);
    assert.match(h.panels.at(-1).subtitle, /protected/);
    const remove = get(later, "Delete Group");
    await remove.onAction();
    assert.equal((await loadGroups()).groups.length, 1);
    h.confirm = true;
    await remove.onAction();
    assert.equal((await loadGroups()).groups.length, 0);
    assert.equal((await loadGroups()).favoriteId, undefined);
    assert.equal((await readKeepList()).length, 2);
    assert.equal(remaining(), 6);
  },
);

check(
  "a missing, invalid or unreadable group cannot turn into a global clear",
  async (remaining) => {
    await favorite();
    assert.match(h.errors[0].error.message, /favorite/);
    h.storage.set("notification-groups-v1", "{");
    await favorite();
    assert.equal(h.errors.length, 2);
    assert.ok(get(await view(groups), "Could not read saved groups"));
    assert.equal(remaining(), 6);
    assert.equal(h.storage.get("notification-groups-v1"), "{");
    assert.ok(
      h.calls.every((c) => c.file === SQLITE3 && c.args.includes("-readonly")),
    );
  },
);

check(
  "multi-selection filters preserve hidden choices and protect multiple apps without a clear",
  async (remaining) => {
    await setKept("mail", "always");
    const list = await view(byApp);
    const filter = list.props.searchBarAccessory.props.onChange;
    filter("ready");
    assert.ok(!nodes(byApp()).some((p) => p.title === "Mail"));
    get(get(byApp(), "Chat"), "Select App").onAction();
    filter("protected");
    assert.ok(get(byApp(), "Mail"));
    get(get(byApp(), "Mail"), "Select App").onAction();
    filter("selected");
    const picked = byApp();
    assert.ok(get(picked, "Clear Selected Apps (2)"));
    const action = get(picked, "Protect Selected Apps");
    const form = await push(action);
    const save = get(form, "Protect Apps").onSubmit;
    assert.equal(
      await save({ apps: ["chat", "mail"], duration: "invalid" }),
      false,
    );
    assert.equal(
      await save({ apps: ["chat", "mail"], duration: "hour" }),
      true,
    );
    const rules = await readKeepList();
    assert.equal(rules.find((r) => r.identifier === "mail").until, undefined);
    assert.ok(rules.find((r) => r.identifier === "chat").until > Date.now());
    assert.equal(remaining(), 6);
  },
);

check(
  "pre-upgrade totals can be viewed immediately without fabricated activity dates",
  async (remaining) => {
    h.storage.set(
      statsKey,
      JSON.stringify({
        runs: 3,
        lastEngineMs: 17,
        lastCommandMs: 28,
        counts: [
          { identifier: "mail", notifications: 5 },
          { identifier: "chat", notifications: 2 },
        ],
      }),
    );
    const ui = await view(statistics);
    await get(ui, "View Breakdown").onAction();
    assert.equal(h.panels[0].title, "7 notifications cleared");
    assert.equal(h.panels[0].subtitle, "Since reset · 3 runs");
    assert.equal(h.panels[0].series, undefined);
    assert.equal(h.panels[0].rows[0].name, "Mail");
    await get(get(ui, "Chat"), "Show App Breakdown").onAction();
    assert.equal(h.panels.at(-1).subtitle, "Since reset · 29% of total");
    assert.ok(!nodes(ui).some((row) => row.title === "Show App Activity"));
    assert.equal(remaining(), 6);
  },
);

check(
  "narrowed views require a separate confirmation before clearing hidden apps",
  async (remaining) => {
    const list = await view(byApp);
    list.props.onSearchTextChange("mail");
    const filtered = byApp();
    await get(filtered, "Clear All Notifications").onAction();
    assert.match(h.alert.message, /hidden/);
    assert.equal(remaining(), 6);
    h.confirm = true;
    await get(filtered, "Clear All Notifications").onAction();
    assert.equal(remaining(), 0);
  },
);

check(
  "all three diagnostics examples use sample data and honor private feedback",
  async (remaining) => {
    const ui = await view(diagnostics);
    const calls = h.calls.length;
    for (const title of [
      "Preview Detailed Feedback",
      "Preview Peek",
      "Preview Activity Chart",
    ]) {
      await get(ui, title).onAction();
      assert.match(h.panels.at(-1).subtitle, /Sample/);
    }
    assert.equal(h.panels.at(-1).series.points.length, 7);
    h.prefs.feedback = "private";
    await get(ui, "Preview Peek").onAction();
    assert.deepEqual(h.panels.at(-1).rows, []);
    assert.equal(h.calls.length, calls);
    assert.equal(remaining(), 6);
  },
);

check(
  "notification tools expose the group, statistics and diagnostics commands from the app picker",
  async () => {
    const ui = await view(byApp);
    for (const title of [
      "Notification Groups",
      "Notification Statistics",
      "Notification Diagnostics",
    ]) {
      assert.ok(get(ui, title).target);
    }
    await get(ui, "Peek at Notifications").onAction();
    assert.equal(h.panels[0].kind, "peek");
  },
);

check(
  "unreadable group recovery rechecks storage and never overwrites a good list",
  async (remaining) => {
    const key = "notification-groups-v1";
    h.failRead = key;
    assert.ok(
      !nodes(await view(groups)).some(
        (p) => p.title === "Reset Unreadable Groups",
      ),
    );
    h.failRead = undefined;
    h.storage.set(key, "{");
    const reset = get(await view(groups), "Reset Unreadable Groups");
    await reset.onAction();
    assert.equal(h.storage.get(key), "{");
    h.confirm = true;
    const restored = JSON.stringify({ version: 1, groups: [] });
    h.storage.set(key, restored);
    await reset.onAction();
    assert.equal(h.storage.get(key), restored);
    h.storage.set(key, "{");
    h.failRead = key;
    await reset.onAction();
    assert.equal(h.storage.get(key), "{");
    h.failRead = undefined;
    await setKept("mail", "always");
    await reset.onAction();
    assert.equal(h.storage.has(key), false);
    assert.equal((await readKeepList())[0].identifier, "mail");
    assert.equal(remaining(), 6);
  },
);

check(
  "first-use cancellation or a failed consent write leaves the stores and services alone",
  async (remaining) => {
    h.storage.delete("clear-disclosure-v1");
    await all();
    assert.equal(h.alert.title, "Allow Bellhop to clear notifications?");
    assert.deepEqual(h.calls, []);
    assert.equal(h.panels.length, 0);
    assert.equal(remaining(), 6);
    h.confirm = true;
    h.failWrite = "clear-disclosure-v1";
    await all();
    assert.equal(remaining(), 6);
    assert.equal(h.errors.length, 1);
    h.failWrite = undefined;
    await all();
    assert.equal(remaining(), 0);
    assert.equal(h.storage.get("clear-disclosure-v1"), true);
    h.alert = undefined;
    await all();
    assert.equal(h.alert, undefined);
  },
);

check(
  "an unavailable first-clear acknowledgement never starts a clear or prompts for new consent",
  async (remaining) => {
    h.failRead = "clear-disclosure-v1";
    h.confirm = true;
    await all();
    assert.equal(h.errors.length, 1);
    assert.equal(h.alert, undefined);
    assert.deepEqual(h.calls, []);
    assert.deepEqual(h.panels, []);
    assert.equal(remaining(), 6);
  },
);

check(
  "explicit archive backup preference creates a private copy of the synthetic delivery only",
  async (remaining) => {
    const archive = path.join(
      h.fixture.remoteRoot,
      "mail",
      "DeliveredNotifications.plist",
    );
    const before = readFileSync(archive);
    h.prefs.archiveBackups = true;
    await all();
    assert.equal(remaining(), 0);
    const backups = path.join(h.fixture.root, "backups");
    const runs = readdirSync(backups);
    assert.equal(runs.length, 1);
    const run = path.join(backups, runs[0]);
    const copies = readdirSync(run);
    assert.equal(copies.length, 1);
    const copy = path.join(run, copies[0]);
    assert.deepEqual(readFileSync(copy), before);
    assert.notDeepEqual(readFileSync(archive), before);
    assert.equal(statSync(run).mode & 0o777, 0o700);
    assert.equal(statSync(copy).mode & 0o777, 0o600);
  },
);

check(
  "archive copies are strictly opt-in, and the UI reports a cancelled first clear quietly",
  async (remaining) => {
    const { existsSync } = await import("node:fs");
    const list = await view(byApp);
    h.storage.delete("clear-disclosure-v1");
    await get(list, "Clear Notifications").onAction();
    assert.equal(remaining(), 6);
    h.confirm = true;
    await all();
    assert.equal(remaining(), 0);
    assert.equal(existsSync(h.fixture.root + "/backups"), false);
  },
);

const widgetKey = "bellhop-widget-v1";
const cardRows = (widget) =>
  nodes(widget.props.children).filter((row) => row.id?.startsWith("source:"));
const menuAction = (widget, menu, action) =>
  get(get(widget, menu).children, action).onAction();

check(
  "the widget pins only the chosen sender by default and never changes protection or stores",
  async (remaining) => {
    const first = await view(notificationWidget);
    assert.equal(cardRows(first).length, 0);
    assert.ok(get(first, "6 waiting"));
    assert.equal(h.storage.has(widgetKey), false);
    assert.deepEqual(h.launches, []);
    assert.deepEqual(h.toasts, []);
    await menuAction(first, "Pin and Show Only Pins…", "Mail");
    const second = await view(notificationWidget);
    assert.deepEqual(
      cardRows(second).map((x) => x.title),
      ["Mail"],
    );
    await menuAction(second, "Pin an App…", "Chat");
    let list = await view(notificationWidget);
    await menuAction(list, "Move Pin to Top…", "Chat");
    list = await view(notificationWidget);
    assert.deepEqual(
      cardRows(list).map((x) => x.title),
      ["Chat", "Mail"],
    );
    await menuAction(list, "Unpin an App…", "Mail");
    await menuAction(await view(notificationWidget), "Unpin an App…", "Chat");
    const last = await view(notificationWidget);
    assert.ok(get(last, "No pinned apps"));
    assert.deepEqual(cardRows(last), []);
    assert.deepEqual(await readKeepList(), []);
    assert.equal(remaining(), 6);
    assert.ok(
      h.calls.every((c) => c.file === SQLITE3 && c.args.includes("-readonly")),
    );
  },
);

check(
  "widget menus select a group, filter, sort, hide and restore apps in place",
  async (remaining) => {
    await setKept("chat", "hour");
    await changeGroups({ kind: "save", name: "Work", apps: ["mail", "chat"] });
    const card = await view(notificationWidget);
    await menuAction(card, "Filter by App…", "Work");
    let list = await view(notificationWidget);
    assert.deepEqual(
      cardRows(list).map((r) => r.title),
      ["Mail", "Chat"],
    );
    assert.equal(
      cardRows(list)[1].accessories[0].tooltip,
      "Protected from general clears",
    );
    await menuAction(list, "Sort Apps…", "App Name");
    await menuAction(list, "Display Options…", "Tiles");
    await menuAction(list, "Display Options…", "Hide Delivery Times");
    list = await view(notificationWidget);
    assert.equal(list.props.layout, "tiles");
    assert.equal(cardRows(list)[0].title, "Chat");
    assert.equal(cardRows(list)[0].subtitle, undefined);
    await menuAction(list, "Hide an App…", "Mail");
    assert.deepEqual(
      cardRows(await view(notificationWidget)).map((r) => r.title),
      ["Chat"],
    );
    await menuAction(
      await view(notificationWidget),
      "Restore Hidden App…",
      "Mail",
    );
    await menuAction(
      await view(notificationWidget),
      "Filter by App…",
      "All Apps",
    );
    const allApps = await view(notificationWidget);
    assert.equal(cardRows(allApps).length, 3);
    await get(allApps, "Show Totals Only").onAction();
    assert.equal(cardRows(await view(notificationWidget)).length, 0);
    await get(await view(notificationWidget), "Show App Names").onAction();
    assert.equal(cardRows(await view(notificationWidget)).length, 3);
    assert.equal(remaining(), 6);
  },
);

check(
  "pin picker supports quiet apps, distinct same-name apps and customizable primary actions",
  async (remaining) => {
    h.apps.push(
      { name: "Idle", path: "/Idle", bundleId: "idle" },
      { name: "Idle", path: "/Idle2", bundleId: "idle2" },
    );
    await menuAction(
      await view(notificationWidget),
      "Pin and Show Only Pins…",
      "Idle · idle",
    );
    const card = await view(notificationWidget);
    assert.equal(cardRows(card)[0].accessories.at(-1).text.value, "0");
    await menuAction(card, "Display Options…", "Hide Quiet Pins");
    assert.equal(cardRows(await view(notificationWidget)).length, 0);
    await menuAction(
      await view(notificationWidget),
      "Display Options…",
      "Show Quiet Pins",
    );
    await menuAction(
      await view(notificationWidget),
      "Filter by App…",
      "All Apps",
    );
    h.prefs.itemAction = "pin";
    const app = cardRows(await view(notificationWidget))[0];
    assert.equal(
      nodes(app.actions).find((a) => a.onAction).title,
      "Pin This App",
    );
    await get(app, "Pin This App").onAction();
    assert.deepEqual((await widgetSettings()).pins, ["idle", "mail"]);
    h.prefs.itemAction = "open";
    const installed = cardRows(await view(notificationWidget))[0];
    await get(installed, "Open App").onAction();
    assert.equal(h.opened, "/Mail");
    await get(installed, "Review App Notifications").onAction();
    assert.equal(h.launches[0].context.focusIdentifier, "mail");
    assert.equal(h.launches[0].name, "clear-notifications-by-app");
    await get(installed, "Hide from Widget").onAction();
    assert.deepEqual((await widgetSettings()).hidden, ["mail"]);
    assert.equal(remaining(), 6);
  },
);

check(
  "the count widget respects shared filtering and can explicitly count all visible apps",
  async () => {
    await setKept("chat", "hour");
    await editWidget(
      [
        { kind: "pin", id: "chat" },
        { kind: "scope", value: "pinned" },
      ],
      async () => {},
    );
    const widget = await view(countWidget);
    assert.equal(get(widget, "Waiting").value, "2");
    assert.equal(get(widget, "Protected").value, "2");
    assert.equal(get(widget, "Ready").value, "0");
    assert.equal(get(widget, "Protected").fraction, 1);
    await get(widget, "Review Notifications").onAction();
    await get(widget, "Refresh").onAction();
    await get(widget, "View Statistics").onAction();
    h.prefs.countScope = "all";
    const wide = await view(countWidget);
    assert.equal(get(wide, "Waiting").value, "6");
    assert.equal(get(wide, "Apps").value, "3");
    h.prefs.countScope = "pinned";
    assert.equal(get(await view(countWidget), "Waiting").value, "2");
  },
);

check(
  "loss of store access suppresses the previous widget snapshot and links both cards to diagnostics",
  async (remaining) => {
    await menuAction(
      await view(notificationWidget),
      "Pin and Show Only Pins…",
      "Mail",
    );
    assert.equal(cardRows(await view(notificationWidget))[0].title, "Mail");
    const before = h.storage.get(widgetKey);
    const normal = h.runner;
    for (const [stderr, title] of [
      ["authorization denied", "Full Disk Access needed"],
      ["database is locked", "Notifications unavailable"],
    ]) {
      const calls = [];
      h.runner = async (file, args) => {
        calls.push({ file, args });
        return { code: 1, stderr, stdout: "", timedOut: false };
      };
      const list = await view(notificationWidget);
      const counts = await view(countWidget);
      for (const card of [list, counts]) {
        assert.ok(get(card, title));
        assert.equal(card.props.isLoading, false);
        assert.ok(
          !nodes(card).some((p) =>
            ["Mail", "Waiting", "Pin an App…"].includes(p.title),
          ),
        );
      }
      assert.deepEqual(cardRows(list), []);
      assert.ok(
        calls.length >= 2 &&
          calls.every(
            (call) => call.file === SQLITE3 && call.args.includes("-readonly"),
          ),
      );
      assert.equal(h.launches.length, 0);
      await get(list, "Open Notification Diagnostics").onAction();
      await get(counts, "Open Diagnostics").onAction();
      assert.deepEqual(
        h.launches.map((call) => call.name),
        ["notification-diagnostics", "notification-diagnostics"],
      );
      h.launches = [];
    }
    assert.equal(h.alert, undefined);
    assert.equal(h.storage.get(widgetKey), before);
    h.runner = normal;
    assert.deepEqual(
      cardRows(await view(notificationWidget)).map((row) => row.title),
      ["Mail"],
    );
    assert.equal(remaining(), 6);
  },
);

check(
  "resetting a broken filter cannot erase it while local storage is unavailable",
  async (remaining) => {
    h.storage.set(widgetKey, "{");
    const card = await view(notificationWidget);
    h.failRead = widgetKey;
    h.confirm = true;
    await assert.rejects(
      get(card, "Reset Widget Settings").onAction(),
      /transient/,
    );
    assert.equal(h.storage.get(widgetKey), "{");
    assert.deepEqual(cardRows(await view(notificationWidget)), []);
    assert.equal(remaining(), 6);
  },
);

check(
  "widget error and stale group states never display names or prompt in the background",
  async (remaining) => {
    h.storage.set(widgetKey, "{");
    const error = await view(notificationWidget);
    assert.ok(get(error, "Check widget settings"));
    assert.equal(error.props.isLoading, false);
    assert.equal(h.alert, undefined);
    await get(error, "Reset Widget Settings").onAction();
    assert.equal(h.storage.get(widgetKey), "{");
    h.confirm = true;
    await get(error, "Reset Widget Settings").onAction();
    assert.equal(h.storage.has(widgetKey), false);
    await get(error, "Reset Widget Settings").onAction();
    await editWidget([{ kind: "group", id: "missing" }], async () => {});
    const group = await view(notificationWidget);
    assert.ok(get(group, "Group unavailable"));
    assert.deepEqual(cardRows(group), []);
    h.failRead = "kept-apps";
    assert.ok(get(await view(notificationWidget), "Bellhop unavailable"));
    assert.equal(h.toasts.length, 0);
    assert.equal(remaining(), 6);
  },
);

check(
  "activity chart reads recorded days only, supports both metrics, and hides paused statistics",
  async () => {
    assert.ok(get(await view(activityWidget), "No recent clears"));
    await all();
    const n = h.calls.length;
    h.prefs.metric = "both";
    h.prefs.historyDays = "30";
    const chart = await view(activityWidget);
    assert.equal(get(chart, "Cleared · 30d").points.at(-1), 6);
    assert.equal(get(chart, "Runs · 30d").points.length, 30);
    await get(chart, "View Statistics").onAction();
    h.prefs.metric = "runs";
    h.prefs.historyDays = "7";
    assert.ok(get(await view(activityWidget), "Runs · 7d"));
    h.prefs.statistics = false;
    assert.ok(get(await view(activityWidget), "Tracking paused"));
    h.failRead = statsKey;
    assert.ok(get(await view(activityWidget), "Statistics unavailable"));
    assert.equal(h.calls.length, n);
  },
);
