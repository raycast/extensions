const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHarness } = require("./helpers.cjs");

// Copied from `pmset -g assertions` on macOS 27, where each assertion line ends in two spaces.
const HEADER = `2026-12-11 22:07:36 +0200 
Assertion status system-wide:
   BackgroundTask                 0
   PreventDiskIdle                1
   UserIsActive                   1
   PreventUserIdleDisplaySleep    1
   PreventUserIdleSystemSleep     1
`;
const KERNEL = `Kernel Assertions: 0x104=USB,MAGICWAKE
   id=582  level=255 0x100=MAGICWAKE creat=14.11.2026, 23:35  mod=11.12.2026, 21:44 description=en0 owner=en0
`;
const pmset = (...entries) => `${HEADER}Listed by owning process:\n${entries.join("\n")}\n${KERNEL}`;

const entry = (pid, name, type, reason, { held = "00:02:15", timeout, createdFor } = {}) =>
  [
    `   pid ${pid}(${name}): [0x0007f43a00019d91] ${held} ${type} named: "${reason}"  `,
    ...(createdFor ? [`\tCreated for PID: ${createdFor}. `] : []),
    ...(timeout === undefined ? [] : [`\tTimeout will fire in ${timeout} secs Action=TimeoutActionRelease`]),
  ].join("\n");

const caffeinateEntry = (pid, type = "PreventUserIdleSystemSleep", options = {}) =>
  entry(pid, "caffeinate", type, "caffeinate command-line tool", options);

// The module runs in its own context, so its objects have another realm's prototype.
const plain = (value) => JSON.parse(JSON.stringify(value));

const parse = (output) => plain(createHarness().load("sleepBlockers.ts").parseAssertions(output));

async function scan(output, processes = [], h = createHarness()) {
  h.power.assertions = output;
  for (const [pid, ppid, executable, args] of processes) h.addProcess(pid, { ppid, executable, args });
  return plain(await h.load("sleepBlockers.ts").getSleepBlockers());
}

const names = (processes) => processes.map(({ name }) => name);

test("an assertion is read with its reason, age and timeout", () => {
  const output = pmset(
    `   pid 77682(caffeinate): [0x0007f43a00019d91] 00:02:15 PreventUserIdleSystemSleep named: "caffeinate command-line tool"  
	Details: caffeinate asserting for 300 secs
	Localized=THE CAFFEINATE TOOL IS PREVENTING SLEEP.
	Timeout will fire in 164 secs Action=TimeoutActionRelease`,
    entry(794, "sharingd", "PreventUserIdleSystemSleep", "Handoff", { held: "123:05:54" }),
  );
  assert.deepEqual(parse(output), [
    {
      pid: 77682,
      processName: "caffeinate",
      blocks: "system",
      reason: "caffeinate command-line tool",
      heldSeconds: 135,
      timeoutSeconds: 164,
    },
    {
      pid: 794,
      processName: "sharingd",
      blocks: "system",
      reason: "Handoff",
      heldSeconds: 123 * 3600 + 5 * 60 + 54,
      timeoutSeconds: null,
    },
  ]);
});

test("parentheses in names and quotes in reasons are kept", () => {
  const [assertion] = parse(
    pmset(entry(5, "Helper (Renderer)", "NoDisplaySleepAssertion", 'Playing "Song (Live)": part 1')),
  );
  assert.equal(assertion.processName, "Helper (Renderer)");
  assert.equal(assertion.reason, 'Playing "Song (Live)": part 1');
  assert.equal(assertion.blocks, "display");
});

test("types that don't stop sleep are left out, and their details don't leak into the previous assertion", () => {
  const assertions = parse(
    pmset(
      entry(794, "sharingd", "PreventUserIdleSystemSleep", "Handoff"),
      entry(900, "backupd", "PreventDiskIdle", "Backup", { timeout: 30, createdFor: 901 }),
      entry(902, "apsd", "ApplePushServiceTask", "push"),
    ),
  );
  assert.equal(assertions.length, 1);
  assert.equal(assertions[0].timeoutSeconds, null);
  assert.equal(assertions[0].createdForPid, undefined);
});

test("nothing after the kernel or inactive assertions is read", () => {
  const stale = entry(5, "old", "PreventUserIdleSystemSleep", "stale");
  assert.deepEqual(parse(`${pmset()}${stale}\n`), []);
  assert.deepEqual(parse(`${HEADER}No assertions.\nInactive assertions:\n${stale}\n`), []);
});

test("unreadable output is an error, never an empty list", () => {
  assert.throws(() => parse(""), /Cannot read macOS power assertions/);
  assert.throws(() => parse("pmset: unknown option"), /Cannot read macOS power assertions/);
  assert.throws(() => parse(pmset("   pid 5(app): a new format")), /Cannot read macOS power assertions/);
});

test("a failed pmset rejects the scan", async () => {
  const h = createHarness();
  h.power.error = new Error("pmset timed out");
  await assert.rejects(scan("", [], h), /pmset timed out/);
});

test("caffeinate is named for what started it, past the shells in between", async () => {
  const [blocker] = await scan(pmset(caffeinateEntry(77682, undefined, { timeout: 164 })), [
    [77682, 77405, "caffeinate", "caffeinate -i -t 300"],
    [77405, 67821, "claude"],
    [67821, 67820, "-zsh"],
    [67820, 79649, "login"],
    [79649, 1, "/Users/me/Library/Application Support/rex/Rex Server.app/Contents/MacOS/rex"],
  ]);
  assert.equal(blocker.owner.name, "claude");
  assert.equal(blocker.owner.pid, 77405);
  assert.equal(blocker.holder.name, "caffeinate");
  assert.equal(blocker.holder.pid, 77682);
  assert.equal(blocker.category, "blocker");
  assert.equal(blocker.isCoffee, false);
  assert.equal(blocker.caffeinate.command, "caffeinate -i -t 300");
  assert.deepEqual(names(blocker.caffeinate.launchedBy), ["claude", "zsh", "login", "Rex Server"]);
});

test("caffeinate typed in a terminal is named for the terminal app", async () => {
  const [blocker] = await scan(pmset(caffeinateEntry(50)), [
    [50, 40, "caffeinate", "caffeinate"],
    [40, 30, "-zsh"],
    [30, 20, "login"],
    [20, 1, "/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal"],
  ]);
  assert.equal(blocker.owner.name, "Terminal");
  assert.equal(blocker.owner.appPath, "/System/Applications/Utilities/Terminal.app");
});

test("when its launcher has exited, caffeinate stands for itself", async () => {
  const [blocker] = await scan(pmset(caffeinateEntry(50)), [[50, 1, "caffeinate", "caffeinate -di"]]);
  assert.equal(blocker.owner.name, "caffeinate");
  assert.equal(blocker.owner.pid, 50);
  assert.deepEqual(blocker.caffeinate.launchedBy, []);
  assert.equal(blocker.caffeinate.command, "caffeinate -di");
});

test("a parent loop in the process table ends the chain", async () => {
  const [blocker] = await scan(pmset(caffeinateEntry(50)), [
    [50, 40, "caffeinate"],
    [40, 30, "zsh"],
    [30, 40, "bash"],
  ]);
  assert.deepEqual(names(blocker.caffeinate.launchedBy), ["zsh", "bash"]);
  assert.equal(blocker.owner.name, "zsh");
});

test("the process caffeinate waits for comes only from its own options", async () => {
  for (const [args, expected] of [
    ["/usr/bin/caffeinate -u -dims -w 60", "Xcode"],
    ["caffeinate -diw60", "Xcode"],
    ["caffeinate -t 5 -w 60", "Xcode"],
    ["caffeinate -w 61", "PID 61"],
    ["caffeinate -i tool -w 60", undefined],
    ["caffeinate -i", undefined],
  ]) {
    const [blocker] = await scan(pmset(caffeinateEntry(50)), [
      [50, 1, "caffeinate", args],
      [60, 1, "/Applications/Xcode.app/Contents/MacOS/Xcode"],
    ]);
    assert.equal(blocker.caffeinate.waitsFor?.name, expected, args);
  }
});

test("a daemon's assertions belong to the apps they were created for, one row each", async () => {
  const chrome = "/Applications/Google Chrome.app";
  const blockers = await scan(
    pmset(
      entry(300, "coreaudiod", "PreventUserIdleSystemSleep", "audio-playing", { createdFor: 410 }),
      entry(300, "coreaudiod", "PreventUserIdleSystemSleep", "audio-playing", { createdFor: 420 }),
      entry(300, "coreaudiod", "PreventUserIdleSystemSleep", "audio-playing", { createdFor: 999 }),
    ),
    [
      [300, 1, "/usr/sbin/coreaudiod"],
      [410, 400, `${chrome}/Contents/Frameworks/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper`],
      [420, 1, "/Applications/Music.app/Contents/MacOS/Music"],
    ],
  );
  assert.deepEqual(names(blockers.map(({ owner }) => owner)), ["Google Chrome", "Music", "PID 999"]);
  assert.equal(blockers[0].owner.appPath, chrome);
  assert.ok(blockers.every(({ holder }) => holder.name === "coreaudiod"));
  assert.equal(new Set(blockers.map(({ id }) => id)).size, 3);
});

test("several assertions of one process share a row", async () => {
  const blockers = await scan(
    pmset(
      caffeinateEntry(50, "PreventUserIdleSystemSleep"),
      caffeinateEntry(50, "PreventUserIdleDisplaySleep"),
      caffeinateEntry(50, "PreventDiskIdle"),
    ),
    [[50, 1, "caffeinate"]],
  );
  assert.equal(blockers.length, 1);
  assert.deepEqual(
    blockers[0].assertions.map(({ blocks }) => blocks),
    ["system", "display"],
  );
});

test("Coffee's own session is recognized by PID, comes first and isn't mistaken for another caffeinate", async () => {
  const h = createHarness();
  await h.load("utils.ts").startCaffeinate({ menubar: false, status: false });
  const blockers = await scan(
    pmset(caffeinateEntry(50), caffeinateEntry(200)),
    [
      [50, 40, "caffeinate"],
      [40, 1, "agent"],
    ],
    h,
  );
  assert.deepEqual(
    blockers.map(({ owner, isCoffee, holder }) => [owner.name, isCoffee, holder.pid]),
    [
      ["Coffee", true, 200],
      ["agent", false, 50],
    ],
  );
});

test("macOS's own activity and Raycast's open window are set apart from blockers", async () => {
  const raycast = "/Applications/Raycast.app/Contents/MacOS/Raycast";
  const categories = async (...entries) =>
    (
      await scan(pmset(...entries), [
        [424, 1, "/System/Library/CoreServices/powerd.bundle/powerd"],
        [481, 1, "/System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer"],
        [600, 1, raycast],
        [794, 1, "/usr/libexec/sharingd"],
      ])
    ).map(({ owner, category }) => [owner.name, category]);
  assert.deepEqual(
    await categories(
      entry(794, "sharingd", "PreventUserIdleSystemSleep", "Handoff"),
      entry(481, "WindowServer", "UserIsActive", "com.apple.iohideventsystem.queue.tickle", { timeout: 596 }),
      entry(424, "powerd", "PreventUserIdleSystemSleep", "Powerd - Prevent sleep while display is on"),
      entry(600, "Raycast", "PreventUserIdleDisplaySleep", "Raycast"),
    ),
    [
      ["powerd", "system"],
      ["Raycast", "system"],
      ["sharingd", "blocker"],
      ["WindowServer", "system"],
    ],
  );
  assert.deepEqual(await categories(entry(600, "Raycast", "PreventUserIdleSystemSleep", "Dictation")), [
    ["Raycast", "blocker"],
  ]);
});

test("a process that exits during the scan keeps the name pmset gave it", async () => {
  const [blocker] = await scan(pmset(entry(70, "ffmpeg", "PreventUserIdleSystemSleep", "encode")));
  assert.equal(blocker.owner.name, "ffmpeg");
  assert.equal(blocker.owner.path, undefined);
});

const UNSAVED = "/Applications/Editor.app";

async function stoppable(output, processes, h) {
  const blockers = await scan(output, processes, h);
  return blockers.map(({ owner, stop }) => [owner.name, stop?.kind]);
}

test("only what the user can safely stop gets a stop target", async () => {
  const h = createHarness();
  h.addProcess(99, { ppid: 1, executable: "/Applications/Raycast.app/Contents/MacOS/Raycast" });
  h.addProcess(100, { ppid: 99, executable: "Raycast Backend" });
  h.addProcess(70, { uid: 0, executable: "/opt/vendor/agent" });
  h.addProcess(71, { uid: 0, executable: "caffeinate" });
  await h.load("utils.ts").startCaffeinate({ menubar: false, status: false });
  const hold = (pid, name, options) => entry(pid, name, "PreventUserIdleSystemSleep", "busy", options);
  const kinds = await stoppable(
    pmset(
      caffeinateEntry(200),
      caffeinateEntry(50),
      caffeinateEntry(71),
      hold(70, "agent"),
      hold(80, "ffmpeg"),
      hold(81, "sharingd"),
      hold(82, "Music"),
      hold(83, "Safari"),
      hold(300, "coreaudiod", { createdFor: 84 }),
      hold(300, "coreaudiod", { createdFor: 99 }),
      hold(424, "powerd"),
      hold(999, "gone"),
    ),
    [
      [50, 1, "caffeinate"],
      [80, 1, "/opt/homebrew/bin/ffmpeg"],
      [81, 1, "/usr/libexec/sharingd"],
      [82, 1, "/System/Applications/Music.app/Contents/MacOS/Music"],
      [83, 1, "/System/Cryptexes/App/System/Applications/Safari.app/Contents/MacOS/Safari"],
      [84, 1, `${UNSAVED}/Contents/MacOS/Editor`],
      [424, 1, "/System/Library/CoreServices/powerd.bundle/powerd"],
    ],
    h,
  );
  assert.deepEqual(Object.fromEntries(kinds.filter(([name]) => name !== "caffeinate")), {
    Coffee: undefined,
    agent: undefined,
    Editor: "app",
    ffmpeg: "process",
    gone: undefined,
    Music: "app",
    powerd: undefined,
    Raycast: undefined,
    Safari: "app",
    sharingd: undefined,
  });
  assert.deepEqual(
    kinds.filter(([name]) => name === "caffeinate").map(([, kind]) => kind),
    ["caffeinate", undefined],
  );
});

test("stopping caffeinate ends only caffeinate, not what started it", async () => {
  const h = createHarness();
  const [{ stop }] = await scan(
    pmset(caffeinateEntry(50)),
    [
      [50, 40, "caffeinate"],
      [40, 1, "claude"],
    ],
    h,
  );
  assert.equal(await h.load("sleepBlockers.ts").stopSleepBlocker(stop), "stopped");
  assert.deepEqual(plain(h.fakeProcess.kill.mock.calls.map(({ arguments: args }) => args)), [[50, "SIGTERM"]]);
  assert.ok(h.table.has(40));
});

test("a PID that another process has reused since the scan is never signalled", async () => {
  const h = createHarness();
  const [{ stop }] = await scan(pmset(caffeinateEntry(50)), [[50, 1, "caffeinate"]], h);
  h.addProcess(50, { executable: "caffeinate", createdAt: "Wed Oct 21 11:00:00 2026" });
  await h.load("sleepBlockers.ts").stopSleepBlocker(stop);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
});

test("a process that ignores the request to exit is reported, not killed", async () => {
  const h = createHarness();
  const [{ stop }] = await scan(
    pmset(entry(80, "ffmpeg", "PreventUserIdleSystemSleep", "encode")),
    [[80, 1, "/opt/homebrew/bin/ffmpeg"]],
    h,
  );
  h.fakeProcess.kill.mock.mockImplementation(() => {});
  await assert.rejects(h.load("sleepBlockers.ts").stopSleepBlocker(stop), /still running/);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 1);
});

test("an app is asked to quit, and signalled only when macOS doesn't list it as an app", async () => {
  for (const [answer, signals] of [
    ["requested", 0],
    ["refused", 0],
    ["missing", 1],
  ]) {
    const h = createHarness();
    h.power.quit.mock.mockImplementation(() => answer);
    const [{ stop }] = await scan(
      pmset(entry(84, "Editor", "PreventUserIdleSystemSleep", "busy")),
      [[84, 1, `${UNSAVED}/Contents/MacOS/Editor`]],
      h,
    );
    const stopping = h.load("sleepBlockers.ts").stopSleepBlocker(stop);
    if (answer === "refused") await assert.rejects(stopping, /can't quit/);
    else assert.equal(await stopping, answer === "missing" ? "stopped" : "requested");
    assert.deepEqual([...h.power.quit.mock.calls[0].arguments], ["84"]);
    assert.equal(h.fakeProcess.kill.mock.callCount(), signals);
  }
});

const CHROME = "/Applications/Google Chrome.app/Contents";
const CHROME_HELPER = `${CHROME}/Frameworks/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper`;

test("a blocker inside an app quits the app's main process, in the copy it belongs to", async () => {
  const h = createHarness();
  const blockers = await scan(
    pmset(
      entry(410, "Google Chrome Helper", "NoDisplaySleepAssertion", "video"),
      entry(510, "Google Chrome Helper", "NoDisplaySleepAssertion", "video"),
    ),
    [
      // The first copy was started from a terminal, which isn't part of the app.
      [30, 1, "/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal"],
      [400, 30, `${CHROME}/MacOS/Google Chrome`],
      [405, 400, CHROME_HELPER],
      [410, 405, CHROME_HELPER],
      [500, 1, `${CHROME}/MacOS/Google Chrome`],
      [510, 500, CHROME_HELPER],
    ],
    h,
  );
  assert.deepEqual(
    blockers.map(({ holder, stop }) => [holder.pid, stop.kind, stop.process.pid]),
    [
      [410, "app", 400],
      [510, "app", 500],
    ],
  );
  assert.equal(await h.load("sleepBlockers.ts").stopSleepBlocker(blockers[1].stop), "requested");
  assert.deepEqual(plain(h.power.quit.mock.calls.map(({ arguments: args }) => args)), [["500"]]);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
});

test("an app's XPC service, which launchd starts, is offered as a process rather than as the app", async () => {
  const [{ stop }] = await scan(pmset(entry(90, "Render", "PreventUserIdleSystemSleep", "render")), [
    [84, 1, `${UNSAVED}/Contents/MacOS/Editor`],
    [90, 1, `${UNSAVED}/Contents/XPCServices/Render.xpc/Contents/MacOS/Render`],
  ]);
  assert.deepEqual([stop.kind, stop.process.pid], ["process", 90]);
});

test("an app that exits or restarts before the user confirms is neither asked to quit nor signalled", async () => {
  for (const replacement of [undefined, { createdAt: "Wed Oct 21 11:00:00 2026" }]) {
    const h = createHarness();
    const executable = `${UNSAVED}/Contents/MacOS/Editor`;
    const [{ stop }] = await scan(
      pmset(entry(84, "Editor", "PreventUserIdleSystemSleep", "busy")),
      [[84, 1, executable]],
      h,
    );
    h.table.delete(84);
    if (replacement) h.addProcess(84, { executable, ...replacement });
    assert.equal(await h.load("sleepBlockers.ts").stopSleepBlocker(stop), "stopped");
    assert.equal(h.power.quit.mock.callCount(), 0);
    assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  }
});

function command({ platform, h = createHarness({ platform }), ...result } = {}) {
  const element = (type, props, ...children) => ({ type, props: props || {}, children });
  const named = (name, parts) => Object.assign(() => {}, { displayName: name }, parts);
  const TagList = named("TagList", { Item: "Tag" });
  const Metadata = named("Metadata", { Label: "Label", TagList, Separator: "Separator" });
  const List = named("List", {
    EmptyView: "EmptyView",
    Section: "Section",
    Item: named("Item", { Detail: named("Detail", { Metadata }) }),
  });
  const Action = named("Action", { Style: {}, CopyToClipboard: "Copy", ShowInFinder: "Finder", Open: "Open" });
  const useCachedPromise = (_, __, options) => ({ isLoading: false, revalidate: () => {}, options, ...result });
  const tree = h
    .load("showSleepBlockers.tsx", {
      react: { createElement: element, Fragment: "Fragment", useEffect: () => {} },
      "@raycast/api": {
        ...h.api,
        Toast: { Style: { Success: "success", Failure: "failure" } },
        List,
        Action,
        ActionPanel: "ActionPanel",
        Color: {},
        Icon: {},
      },
      "@raycast/utils": { ...h.raycastUtils, useCachedPromise },
    })
    .default();
  const find = (node, type) => {
    if (Array.isArray(node)) return node.flatMap((child) => find(child, type));
    if (!node || typeof node !== "object") return [];
    return [...(node.type === type ? [node.props] : []), ...find(node.children, type)];
  };
  // A row's details and actions are props, and the details are a component of their own.
  const labels = ({ detail }) =>
    Object.fromEntries(find(detail.type(detail.props).props.metadata, "Label").map(({ title, text }) => [title, text]));
  return { tree, find, labels, List, Action };
}

test("the command lists blockers with who started them and how long they last", async () => {
  const data = await scan(pmset(caffeinateEntry(50, undefined, { timeout: 164 }), caffeinateEntry(60)), [
    [50, 40, "caffeinate", "caffeinate -i -t 300"],
    [40, 30, "claude"],
    [30, 1, "zsh"],
    [60, 1, "caffeinate", "caffeinate -i"],
  ]);
  const { tree, find, labels, List } = command({ data });
  assert.equal(tree.props.isShowingDetail, true);
  const [orphan, claude] = find(tree, List.Item);
  assert.equal(claude.title, "claude");
  assert.equal(claude.subtitle, "via caffeinate");
  assert.deepEqual(labels(claude), {
    Reason: "caffeinate command-line tool",
    "Held For": "2m 15s",
    Expires: "In 2m 44s",
    "Started By": "claude ← zsh",
    Command: "caffeinate -i -t 300",
    "Held Through": "caffeinate",
    PID: "50",
  });
  assert.deepEqual(
    find(claude.actions, "Copy").map(({ content }) => content),
    ["50", "caffeinate -i -t 300"],
  );
  assert.equal(orphan.subtitle, undefined);
  assert.equal(labels(orphan)["Started By"], "Unknown: launchd, or a process that has exited");
  assert.equal(labels(orphan).Expires, "No time limit");
});

test("the command tells an empty list, a failed scan and Windows apart", () => {
  const title = (options) => {
    const { tree, find } = command(options);
    return find(tree, "EmptyView").map((view) => view.title);
  };
  assert.deepEqual(title({ data: [] }), ["Nothing keeps your Mac awake"]);
  assert.deepEqual(title({ data: undefined, isLoading: true }), []);
  assert.deepEqual(title({ data: [], error: new Error("denied") }), ["Couldn't check what keeps your Mac awake"]);
  assert.deepEqual(title({ platform: "win32" }), ["Not available on Windows"]);
});

async function row(output, processes, h) {
  const data = await scan(output, processes, h);
  const { tree, find, List, Action } = command({ data, h });
  const [primary] = find(find(tree, List.Item)[0].actions, Action);
  return primary;
}

test("stopping a blocker asks first, names the launcher that stays and refreshes the menu bar", async () => {
  const h = createHarness();
  const processes = [
    [50, 40, "caffeinate"],
    [40, 1, "claude"],
  ];
  const action = await row(pmset(caffeinateEntry(50)), processes, h);
  assert.equal(action.title, "Stop Caffeinate Process");

  h.api.confirmAlert.mock.mockImplementation(async () => false);
  await action.onAction();
  assert.ok(h.table.has(50));

  h.api.confirmAlert.mock.mockImplementation(async () => true);
  await action.onAction();
  assert.match(h.api.confirmAlert.mock.calls[0].arguments[0].message, /claude keeps running and may start it again/);
  assert.equal(h.table.has(50), false);
  assert.ok(h.table.has(40));
  assert.equal(h.api.showToast.mock.calls[0].arguments[0].title, "Stopped caffeinate");
  assert.equal(h.api.launchCommand.mock.calls.at(-1).arguments[0].name, "index");
});

test("a failed stop is reported", async () => {
  const h = createHarness();
  const action = await row(pmset(caffeinateEntry(50)), [[50, 1, "caffeinate"]], h);
  h.fakeProcess.kill.mock.mockImplementation(() => {
    throw new Error("Not permitted");
  });
  await action.onAction();
  const [toast] = h.api.showToast.mock.calls[0].arguments;
  assert.equal(toast.style, "failure");
  assert.equal(toast.title, "Failed to stop caffeinate");
});

test("Coffee's own row decaffeinates under the same schedule rules as elsewhere", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.startCaffeinate({ menubar: false, status: false });
  const action = await row(pmset(caffeinateEntry(200)), [], h);
  assert.equal(action.title, "Decaffeinate");

  const day = utils.numberToDayString(new Date().getDay()).toLowerCase();
  h.storage.set(day, JSON.stringify({ day, from: "00:00", to: "23:59", IsManuallyDecafed: false, IsRunning: true }));
  await action.onAction();
  assert.ok(h.table.has(200));
  assert.equal(h.api.showToast.mock.calls[0].arguments[0].title, "Caffeination schedule running");

  h.storage.delete(day);
  await action.onAction();
  assert.equal(h.table.has(200), false);
  assert.equal(h.storage.has("caffeinationSession"), false);
});
