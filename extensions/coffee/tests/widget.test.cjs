const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHarness } = require("./helpers.cjs");

// Monday noon, local time, so same-day and next-day ends don't depend on when the tests run.
const NOW = new Date(2026, 9, 19, 12, 0, 0).getTime();
const HOUR = 3600 * 1000;

const time = (ms) => new Date(ms).toLocaleTimeString([], { timeStyle: "short" });
const weekday = (ms) => new Date(ms).toLocaleDateString([], { weekday: "short" });

function describe(overrides, { hasError = false, platform } = {}) {
  const h = createHarness({ platform });
  const state = overrides && {
    sessionId: null,
    isRunning: false,
    isManaged: false,
    externalCount: 0,
    totalSeconds: null,
    startTime: null,
    ...overrides,
  };
  // The module runs in its own context, so its objects have another realm's prototype.
  return { ...h.load("widgetStatus.ts").describeWidgetStatus(state, hasError, NOW) };
}

const managed = (overrides) => ({ isRunning: true, isManaged: true, sessionId: "200:x", ...overrides });

test("no caffeination reads as decaffeinated, named for the platform", () => {
  assert.deepEqual(describe({}), { title: "Decaffeinated", subtitle: "Your Mac can sleep" });
  assert.deepEqual(describe({ externalCount: null }, { platform: "win32" }), {
    title: "Decaffeinated",
    subtitle: "Your PC can sleep",
  });
});

test("a session without a time limit counts up from its start", () => {
  assert.deepEqual(describe(managed({ startTime: NOW - HOUR })), {
    title: "Caffeinated",
    subtitle: "Indefinitely",
    startedAt: NOW - HOUR,
  });
  // Windows reports no external count; a session without a start time has nothing to count from.
  assert.deepEqual(describe(managed({ externalCount: null }), { platform: "win32" }), {
    title: "Caffeinated",
    subtitle: "Indefinitely",
  });
});

test("Caffeinate For names its end time and counts down over its whole length", () => {
  const endsAt = NOW + HOUR;
  const state = managed({
    startTime: NOW - HOUR,
    totalSeconds: 7200,
    reason: { kind: "for", endsAt: new Date(endsAt).toISOString() },
  });
  assert.deepEqual(describe(state), {
    title: "Caffeinated",
    subtitle: `Until ${time(endsAt)}`,
    endsAt,
    duration: 7200 * 1000,
  });
});

test("Caffeinate Until adds the weekday only when it ends on another day", () => {
  const today = NOW + 5 * HOUR;
  const tomorrow = NOW + 20 * HOUR;
  const until = (end) =>
    describe(managed({ startTime: NOW, reason: { kind: "until", until: new Date(end).toISOString() } }));
  assert.deepEqual(until(today), { title: "Caffeinated", subtitle: `Until ${time(today)}`, endsAt: today });
  assert.deepEqual(until(tomorrow), {
    title: "Caffeinated",
    subtitle: `Until ${weekday(tomorrow)} ${time(tomorrow)}`,
    endsAt: tomorrow,
  });
});

test("Caffeinate While names its app and counts up", () => {
  assert.deepEqual(describe(managed({ startTime: NOW - HOUR, reason: { kind: "while", appName: "Xcode" } })), {
    title: "Caffeinated",
    subtitle: "While Xcode is running",
    startedAt: NOW - HOUR,
  });
});

test("a schedule ends at its saved end, or at its timeout when an older version saved none", () => {
  const schedule = { kind: "schedule", day: "monday", from: "09:00", to: "17:00" };
  const endsAt = NOW + 5 * HOUR;
  const saved = describe(
    managed({
      startTime: NOW - HOUR,
      totalSeconds: 6 * 3600 + 30,
      reason: { ...schedule, endsAt: new Date(endsAt).toISOString() },
    }),
  );
  assert.equal(saved.subtitle, `Until ${time(endsAt)}`);
  assert.equal(saved.endsAt, endsAt);
  const older = describe(managed({ startTime: NOW - HOUR, totalSeconds: 6 * 3600, reason: schedule }));
  assert.equal(older.subtitle, `Until ${time(endsAt)}`);
  assert.equal(older.endsAt, endsAt);
});

test("a timed session saved without a reason still ends at its timeout", () => {
  const state = describe(managed({ startTime: NOW - HOUR, totalSeconds: 7200 }));
  assert.equal(state.subtitle, `Until ${time(NOW + HOUR)}`);
  assert.equal(state.endsAt, NOW + HOUR);
});

test("Coffee's session comes first and external processes are counted after it", () => {
  assert.equal(describe(managed({ externalCount: 2 })).subtitle, "Indefinitely · 2 external");
  assert.equal(
    describe(managed({ externalCount: 1, reason: { kind: "while", appName: "Xcode" } })).subtitle,
    "While Xcode is running · 1 external",
  );
  const endsAt = NOW + HOUR;
  assert.equal(
    describe(managed({ externalCount: 1, reason: { kind: "for", endsAt: new Date(endsAt).toISOString() } })).subtitle,
    `Until ${time(endsAt)} · 1 external`,
  );
});

test("external caffeination alone is counted and never timed", () => {
  assert.deepEqual(describe({ isRunning: true, externalCount: 1 }), {
    title: "External Caffeination",
    subtitle: "1 other process",
  });
  assert.equal(describe({ isRunning: true, externalCount: 3 }).subtitle, "3 other processes");
});

test("a likely pre-update Coffee session is named apart from the external processes it is counted with", () => {
  const legacySession = { pid: 901, createdAt: "Mon Jan 5 10:00:00 2026", endsAt: null };
  assert.deepEqual(describe({ isRunning: true, externalCount: 1, legacySession }), {
    title: "External Caffeination",
    subtitle: "Started before update",
  });
  assert.equal(
    describe({ isRunning: true, externalCount: 2, legacySession }).subtitle,
    "Started before update · 1 external",
  );
});

test("a failed check is unavailable rather than decaffeinated, whatever was cached", () => {
  const unavailable = { title: "Status Unavailable", subtitle: "Couldn't check caffeination" };
  assert.deepEqual(describe(undefined, { hasError: true }), unavailable);
  assert.deepEqual(describe(managed({ startTime: NOW }), { hasError: true }), unavailable);
});

test("before the first check lands, the card claims no status", () => {
  assert.deepEqual(describe(undefined), { title: "Caffeination Status", subtitle: "Checking…" });
});

async function widget(options = {}) {
  const h = createHarness({
    platform: options.platform,
    preferences: { style: options.style ?? "status", ...options.preferences },
  });
  if (options.external) h.addProcess(900);
  if (options.coffee)
    await h
      .load("utils.ts")
      .startCaffeinate(
        { menubar: false, status: false },
        undefined,
        options.duration ? `-t ${options.duration}` : undefined,
      );
  const state = {
    data: options.empty ? undefined : await h.load("utils.ts").getCaffeinationState(),
    isLoading: Boolean(options.loading),
    error: options.error,
  };
  const optimisticStates = [];
  const revalidate = async () => {
    state.data = await h.load("utils.ts").getCaffeinationState();
    state.error = undefined;
  };
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useEffect: () => {},
  };
  function ActionPanel() {}
  ActionPanel.Submenu = "ActionPanel.Submenu";
  const Widget = { Status: "Widget.Status", Timer: "Widget.Timer", EmptyState: "Widget.EmptyState" };
  const Component = h.load("widgets/caffeination-status.tsx", {
    react,
    "@raycast/api": {
      ...h.api,
      Widget,
      ActionPanel,
      Action: "Action",
      Icon: {
        ArrowClockwise: "refresh",
        Stop: "stop",
        Play: "play",
        Clock: "clock",
        Calendar: "calendar",
        MagnifyingGlass: "search",
      },
    },
    "@raycast/utils": {
      useCachedPromise: () => ({
        ...state,
        revalidate,
        mutate: async (operation, config) => {
          const previous = state.data;
          if (config?.optimisticUpdate) {
            state.data = config.optimisticUpdate(previous);
            optimisticStates.push(state.data);
          }
          try {
            await operation;
          } catch (error) {
            state.data = previous;
            throw error;
          }
          await revalidate();
        },
      }),
    },
  }).default;
  const render = () => Component();
  const find = (tree, type) => {
    if (Array.isArray(tree)) return tree.flatMap((child) => find(child, type));
    if (!tree || typeof tree !== "object") return [];
    return [...(tree.type === type ? [tree] : []), ...find(tree.children, type)];
  };
  // Actions in the order the action panel lists them; the first is the card's primary action.
  const actions = (tree = render()) => find(tree.props.actions, "Action").map(({ props }) => props);
  const primary = () => actions()[0];
  return { ...h, render, find, actions, primary, state, optimisticStates, Widget };
}

function runSchedule(h) {
  const day = h.load("utils.ts").numberToDayString(new Date().getDay()).toLowerCase();
  h.storage.set(day, JSON.stringify({ day, from: "00:00", to: "23:59", IsManuallyDecafed: false, IsRunning: true }));
  return day;
}

test("the status style renders the status as text and passes loading straight through", async () => {
  const h = await widget({ coffee: true, loading: true });
  const tree = h.render();
  assert.equal(tree.type, h.Widget.Status);
  assert.equal(tree.props.title, "Caffeinated");
  assert.equal(tree.props.subtitle, "Indefinitely");
  assert.equal(tree.props.isLoading, true);
  h.state.isLoading = false;
  assert.equal(h.render().props.isLoading, false);
});

test("the timer style counts down a timed session and keeps the same text as its empty state", async () => {
  const h = await widget({ style: "timer", coffee: true, duration: 600 });
  const tree = h.render();
  assert.equal(tree.type, h.Widget.Timer);
  assert.equal(tree.props.title, "Caffeinated");
  assert.match(tree.props.subtitle, /^Until /);
  assert.equal(tree.props.endsAt, h.state.data.startTime + 600 * 1000);
  assert.equal(tree.props.duration, 600 * 1000);
  assert.equal(tree.props.startedAt, undefined);
  assert.equal(tree.props.isLoading, false);
  const [empty] = h.find(tree.children, h.Widget.EmptyState);
  assert.equal(empty.props.title, tree.props.title);
  assert.equal(empty.props.subtitle, tree.props.subtitle);
});

test("a clock change while a duration runs moves the end on the card along", async () => {
  const h = await widget({ style: "timer", coffee: true });
  await h
    .actions()
    .find(({ title }) => title === "10 Minutes")
    .onAction();
  const { endsAt } = h.render().props;
  for (const wallMs of [2 * HOUR, -2 * HOUR]) {
    h.clock.wallMs = wallMs;
    h.state.data = await h.load("utils.ts").getCaffeinationState();
    const { props } = h.render();
    assert.equal(props.endsAt, endsAt + wallMs);
    assert.ok(props.subtitle.endsWith(time(endsAt + wallMs)));
    assert.equal(props.duration, 600 * 1000);
  }
});

test("the timer style counts up an open-ended session and times nothing otherwise", async () => {
  const running = await widget({ style: "timer", coffee: true });
  const timer = running.render();
  assert.equal(timer.props.startedAt, running.state.data.startTime);
  assert.equal(timer.props.endsAt, undefined);
  assert.equal(timer.props.duration, undefined);

  for (const [options, title, subtitle] of [
    [{}, "Decaffeinated", "Your Mac can sleep"],
    [{ external: true }, "External Caffeination", "1 other process"],
    [{ coffee: true, error: new Error("Inspection denied") }, "Status Unavailable", "Couldn't check caffeination"],
  ]) {
    const h = await widget({ style: "timer", ...options });
    const tree = h.render();
    assert.equal(tree.props.endsAt, undefined);
    assert.equal(tree.props.startedAt, undefined);
    const [empty] = h.find(tree.children, h.Widget.EmptyState);
    assert.equal(empty.props.title, title);
    assert.equal(empty.props.subtitle, subtitle);
  }
});

test("the primary action starts Coffee without a HUD, leaving external processes alone", async () => {
  const h = await widget({ external: true });
  assert.equal(h.render().props.title, "External Caffeination");
  assert.equal(h.primary().title, "Caffeinate");
  await h.primary().onAction();
  assert.equal(h.state.data.isManaged, true);
  assert.equal(h.optimisticStates[0].isManaged, true);
  assert.equal(h.optimisticStates[0].totalSeconds, null);
  assert.ok(h.table.has(900));
  assert.equal(h.api.showHUD.mock.callCount(), 0);
  assert.equal(h.render().props.subtitle, "Indefinitely · 1 external");
  assert.equal(h.primary().title, "Decaffeinate");
});

test("the primary action stops Coffee without a HUD and refreshes the menu bar and status commands", async () => {
  const h = await widget({ coffee: true, external: true });
  assert.equal(h.primary().title, "Decaffeinate");
  await h.primary().onAction();
  assert.equal(h.state.data.isManaged, false);
  assert.equal(h.optimisticStates[0].isManaged, false);
  assert.equal(h.optimisticStates[0].isRunning, true);
  assert.equal(h.table.has(200), false);
  assert.ok(h.table.has(900));
  assert.equal(h.api.showHUD.mock.callCount(), 0);
  assert.deepEqual(
    h.api.launchCommand.mock.calls.map(({ arguments: [launch] }) => [launch.name, launch.type]),
    [
      ["index", "background"],
      ["status", "background"],
    ],
  );
  assert.equal(h.render().props.title, "External Caffeination");
});

test("a running schedule blocks the stop before any optimistic update", async () => {
  const h = await widget({ coffee: true });
  runSchedule(h);
  await h.primary().onAction();
  assert.equal(h.optimisticStates.length, 0);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  assert.equal(h.state.data.isManaged, true);
  assert.equal(h.api.showToast.mock.calls[0].arguments[0].title, "Caffeination schedule running");
});

test("with the preference on, the stop pauses the running schedule", async () => {
  const h = await widget({ coffee: true, preferences: { decaffeinatePausesSchedules: true } });
  const day = runSchedule(h);
  await h.primary().onAction();
  assert.equal(h.state.data.isManaged, false);
  const schedule = JSON.parse(h.storage.get(day));
  assert.equal(schedule.IsManuallyDecafed, true);
  assert.equal(schedule.IsRunning, false);
});

test("a failed stop keeps the session on the card and reports the failure", async () => {
  const h = await widget({ coffee: true });
  h.fakeProcess.kill.mock.mockImplementation(() => {
    throw new Error("Cannot stop");
  });
  await h.primary().onAction();
  assert.equal(h.state.data.isManaged, true);
  assert.equal(h.render().props.title, "Caffeinated");
  assert.equal(h.api.showToast.mock.calls[0].arguments[0].title, "Failed to decaffeinate");
});

test("a failed start reports the failure and claims no session", async () => {
  const h = await widget();
  h.processes.spawn.mock.mockImplementation(() => {
    throw new Error("Cannot spawn");
  });
  await h.primary().onAction();
  assert.equal(h.state.data.isManaged, false);
  assert.equal(h.api.showToast.mock.calls[0].arguments[0].title, "Failed to caffeinate");
});

test("a duration preset replaces the session with a timed one", async () => {
  const h = await widget({ coffee: true });
  const previousSessionId = h.state.data.sessionId;
  const presets = h.find(h.render().props.actions, "ActionPanel.Submenu")[0];
  assert.equal(presets.props.title, "Caffeinate for");
  const titles = h.find(presets, "Action").map(({ props }) => props.title);
  assert.equal(titles.length, 7);
  await h
    .actions()
    .find(({ title }) => title === "10 Minutes")
    .onAction();
  assert.equal(h.optimisticStates[0].sessionId, null);
  assert.equal(h.optimisticStates[0].totalSeconds, 600);
  assert.equal(h.state.data.totalSeconds, 600);
  assert.equal(h.state.data.reason.kind, "for");
  assert.notEqual(h.state.data.sessionId, previousSessionId);
  assert.equal(h.api.showHUD.mock.callCount(), 0);
  assert.match(h.render().props.subtitle, /^Until /);
});

test("the remaining actions open the commands that need a view", async () => {
  const h = await widget();
  for (const [title, name] of [
    ["Caffeinate Until…", "caffeinateUntil"],
    ["Schedule Caffeination", "addSchedule"],
    ["Show Sleep Blockers", "showSleepBlockers"],
  ]) {
    await h
      .actions()
      .find((action) => action.title === title)
      .onAction();
    assert.deepEqual({ ...h.api.launchCommand.mock.calls.at(-1).arguments[0] }, { name, type: "user" });
  }
});

test("Windows, which can't list sleep blockers, has no action for them", async () => {
  const h = await widget({ platform: "win32" });
  assert.equal(
    h.actions().some(({ title }) => title === "Show Sleep Blockers"),
    false,
  );
});

test("a failed check offers a refresh in place of a toggle it can't label", async () => {
  const h = await widget({ coffee: true, error: new Error("Inspection denied") });
  assert.equal(h.render().props.title, "Status Unavailable");
  assert.equal(h.primary().title, "Refresh");
  assert.equal(
    h.actions().some(({ title }) => title === "Decaffeinate" || title === "Caffeinate"),
    false,
  );
  await h.primary().onAction();
  assert.equal(h.render().props.title, "Caffeinated");
  assert.equal(h.primary().title, "Decaffeinate");
});

test("rendering changes nothing, so previews and background refreshes are safe", async () => {
  const h = await widget({ coffee: true, preferences: { startCaffeinateOnLaunch: true } });
  const launches = h.api.launchCommand.mock.callCount();
  const writes = h.api.LocalStorage.setItem.mock.callCount();
  h.render();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.api.launchCommand.mock.callCount(), launches);
  assert.equal(h.api.LocalStorage.setItem.mock.callCount(), writes);
  assert.equal(h.api.showToast.mock.callCount(), 0);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  assert.ok(h.table.has(200));
});
