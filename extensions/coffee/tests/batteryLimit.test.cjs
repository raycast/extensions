const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { createHarness } = require("./helpers.cjs");

const quiet = { menubar: false, status: false };
const powerKey = "powerSource";

function pmsetOutput(power) {
  if (power.percent === undefined) return `Now drawing from '${power.onPower ? "AC Power" : "Battery Power"}'\n`;
  const source = power.onPower ? "AC Power" : "Battery Power";
  const state = power.onPower ? "charging" : "discharging";
  return `Now drawing from '${source}'\n -InternalBattery-0 (id=7733347)\t${power.percent}%; ${state}; 3:10 remaining present: true\n`;
}

/**
 * A harness whose pmset reports `h.power`: { percent, onPower }, or a string as raw output.
 * `h.duringPmset` can do something before pmset answers.
 */
function powerHarness(power, preferences = {}) {
  const h = createHarness({ preferences: { batteryLimit: "50", ...preferences } });
  h.power = power;
  h.processes.execFile.mock.mockImplementation((executable, args, options, callback) => {
    if (executable !== "/usr/bin/pmset") return h.ps(executable, args, options, callback);
    assert.deepEqual(Array.from(args), ["-g", "batt"]);
    const output = typeof h.power === "string" ? h.power : pmsetOutput(h.power);
    void Promise.resolve(h.duringPmset?.()).then(() => callback(null, output, ""));
  });
  h.pmsetCalls = () =>
    h.processes.execFile.mock.calls.filter(({ arguments: [executable] }) => executable === "/usr/bin/pmset").length;
  h.spawns = () => h.processes.spawn.mock.callCount();
  h.huds = () => h.api.showHUD.mock.calls.map(({ arguments: [message] }) => message);
  h.state = () => h.load("utils.ts").getCaffeinationState();
  return h;
}

const onBattery = (percent) => ({ percent, onPower: false });
const onPower = (percent) => ({ percent, onPower: true });

function today() {
  return ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][new Date().getDay()];
}

function addAllDaySchedule(h) {
  const day = today();
  h.storage.set(day, JSON.stringify({ day, from: "00:00", to: "23:59", IsRunning: false, IsManuallyDecafed: false }));
  return day;
}

test("the manifest adds the three settings, off by default, in the agreed places", () => {
  const manifest = JSON.parse(readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  const names = manifest.preferences.map(({ name }) => name);
  const after = (name) => names[names.indexOf(name) + 1];
  assert.equal(after("preventSleepOnAC"), "batteryLimit");
  assert.equal(after("batteryLimit"), "ignoreBatteryLimitOnPower");
  assert.equal(after("startCaffeinateOnLaunch"), "startOnPowerConnected");

  const find = (name) => manifest.preferences.find((preference) => preference.name === name);
  const limit = find("batteryLimit");
  assert.equal(limit.type, "dropdown");
  assert.equal(limit.title, "Battery Limit");
  assert.equal(limit.default, "off");
  assert.deepEqual(
    limit.data.map(({ title }) => title),
    ["Off", ...Array.from({ length: 19 }, (_, index) => `${(index + 1) * 5}%`)],
  );
  assert.deepEqual(
    limit.data.map(({ value }) => value),
    ["off", ...Array.from({ length: 19 }, (_, index) => String((index + 1) * 5))],
  );
  for (const [name, label] of [
    ["ignoreBatteryLimitOnPower", "Ignore Battery Limit on power adapter"],
    ["startOnPowerConnected", "Start caffeination when power adapter is connected"],
  ]) {
    const checkbox = find(name);
    assert.equal(checkbox.type, "checkbox");
    assert.equal(checkbox.label, label);
    assert.equal(checkbox.title, undefined);
    assert.equal(checkbox.default, false);
    assert.match(checkbox.description, /macOS only$/);
  }
});

test("reads the charge and the power source from pmset", () => {
  const { parsePowerStatus } = createHarness().load("battery.ts");
  assert.deepEqual({ ...parsePowerStatus(pmsetOutput(onBattery(45))) }, { onPower: false, percent: 45 });
  assert.deepEqual({ ...parsePowerStatus(pmsetOutput(onPower(100))) }, { onPower: true, percent: 100 });
  // A Mac without a battery.
  assert.deepEqual({ ...parsePowerStatus("Now drawing from 'AC Power'\n") }, { onPower: true });
  // A desktop Mac on a UPS isn't on battery.
  assert.deepEqual({ ...parsePowerStatus("Now drawing from 'UPS Power'\n") }, { onPower: true });
  assert.throws(() => parsePowerStatus("pmset: unexpected output"), /battery state/);
});

test("the limit applies below it, on battery or with the power adapter not ignored", () => {
  const { limitApplies } = createHarness().load("battery.ts");
  assert.equal(limitApplies(50, onBattery(49), true), true);
  assert.equal(limitApplies(50, onBattery(50), false), false);
  assert.equal(limitApplies(50, onPower(49), true), false);
  assert.equal(limitApplies(50, onPower(49), false), true);
  assert.equal(limitApplies(50, { onPower: false }, false), false);
});

test("with the limit off, starting reads no battery state", async () => {
  const h = powerHarness(onBattery(10), { batteryLimit: "off" });
  await h.load("utils.ts").startCaffeinate(quiet);
  assert.equal(h.pmsetCalls(), 0);
  assert.equal(h.spawns(), 1);
});

test("a start below the limit is refused and says so", async () => {
  const h = powerHarness(onBattery(45));
  const result = await h.load("utils.ts").startCaffeinate(quiet, "Your Mac is now caffeinated");
  assert.equal(h.spawns(), 0);
  assert.equal(result.sessionId, null);
  assert.equal(result.batteryRefusal, "Coffee not started: battery below 50%");
  assert.deepEqual(h.huds(), ["Coffee not started: battery below 50%"]);
});

test("a start refused below the limit ends the session still running", async () => {
  const h = powerHarness(onBattery(80));
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  h.power = onBattery(45);
  const result = await utils.startCaffeinate(quiet, "Caffeinating your Mac for 1 hour", "-t 3600");
  assert.equal(h.spawns(), 1);
  assert.equal((await h.state()).isManaged, false);
  assert.equal(result.batteryRefusal, "Coffee stopped: battery below 50%");
  assert.deepEqual(h.huds(), ["Coffee stopped: battery below 50%"]);
});

for (const [label, power, preferences, starts] of [
  ["at the limit", onBattery(50), {}, true],
  ["on power with the power adapter ignored", onPower(10), { ignoreBatteryLimitOnPower: true }, true],
  ["on power without ignoring the power adapter", onPower(10), { ignoreBatteryLimitOnPower: false }, false],
  ["on a Mac without a battery", { onPower: true }, {}, true],
]) {
  test(`a start ${label} ${starts ? "starts" : "is refused"}`, async () => {
    const h = powerHarness(power, preferences);
    const result = await h.load("utils.ts").startCaffeinate(quiet);
    assert.equal(h.spawns(), starts ? 1 : 0);
    assert.equal(Boolean(result.batteryRefusal), !starts);
  });
}

test("an unreadable battery doesn't keep anyone from caffeinating", async () => {
  const h = powerHarness("pmset: unexpected output");
  await h.load("utils.ts").startCaffeinate(quiet);
  assert.equal(h.spawns(), 1);
});

test("a schedule below the limit waits quietly and starts once the limit no longer applies", async () => {
  const h = powerHarness(onBattery(45), { ignoreBatteryLimitOnPower: true });
  const day = addAllDaySchedule(h);
  const status = h.load("status.ts");
  assert.equal(await status.checkSchedule(), false);
  assert.equal(h.spawns(), 0);
  assert.deepEqual(h.huds(), []);
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, false);
  // Relaunching the commands would run their checks, and refuse again, every time.
  assert.equal(h.api.launchCommand.mock.callCount(), 0);
  h.power = onPower(45);
  assert.equal(await status.checkSchedule(), true);
  assert.equal(h.spawns(), 1);
});

test("the start with Raycast is refused quietly below the limit", async () => {
  const h = powerHarness(onBattery(45), { startCaffeinateOnLaunch: true });
  assert.equal(await h.load("status.ts").maybeAutoCaffeinate(false), false);
  assert.equal(h.spawns(), 0);
  assert.deepEqual(h.huds(), []);
});

test("the check ends Coffee's session below the limit, and only one check says so", async () => {
  const h = powerHarness(onBattery(80));
  await h.load("utils.ts").startCaffeinate(quiet);
  h.power = onBattery(49);
  const status = h.load("status.ts");
  await Promise.all([status.checkBatteryLimit(quiet), status.checkBatteryLimit(quiet)]);
  assert.equal((await h.state()).isManaged, false);
  assert.deepEqual(h.huds(), ["Coffee stopped: battery below 50%"]);
});

for (const [label, power, preferences] of [
  ["at the limit", onBattery(50), {}],
  ["on power with the power adapter ignored", onPower(10), { ignoreBatteryLimitOnPower: true }],
  ["with the limit off", onBattery(10), { batteryLimit: "off" }],
]) {
  test(`the check leaves Coffee's session running ${label}`, async () => {
    const h = powerHarness(onBattery(80), preferences);
    await h.load("utils.ts").startCaffeinate(quiet);
    h.power = power;
    await h.load("status.ts").checkBatteryLimit(quiet);
    assert.equal((await h.state()).isManaged, true);
    assert.deepEqual(h.huds(), []);
  });
}

test("the check reads no battery state while Coffee is off", async () => {
  const h = powerHarness(onBattery(10));
  await h.load("status.ts").checkBatteryLimit(quiet);
  assert.equal(h.pmsetCalls(), 0);
});

test("the check doesn't end a session started on power while it reads the battery", async () => {
  const h = powerHarness(onBattery(80), { ignoreBatteryLimitOnPower: true });
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  h.power = onBattery(45);
  let reads = 0;
  // While the check reads the battery, the user connects the power adapter and starts a new session.
  h.duringPmset = () => {
    if (++reads !== 1) return;
    h.power = onPower(45);
    return utils.startCaffeinate(quiet, undefined, "-t 3600");
  };
  await h.load("status.ts").checkBatteryLimit(quiet);
  const state = await h.state();
  assert.equal(state.isManaged, true);
  assert.equal(state.totalSeconds, 3600);
  assert.deepEqual(h.huds(), []);
});

test("the check ends a session on power when the power adapter isn't ignored", async () => {
  const h = powerHarness(onPower(80));
  await h.load("utils.ts").startCaffeinate(quiet);
  h.power = onPower(30);
  await h.load("status.ts").checkBatteryLimit(quiet);
  assert.equal((await h.state()).isManaged, false);
});

test("the check leaves external caffeinate processes alone", async () => {
  const h = powerHarness(onBattery(10));
  h.addProcess(900);
  await h.load("status.ts").checkBatteryLimit(quiet);
  assert.ok(h.table.has(900));
  assert.deepEqual(h.huds(), []);
});

test("a schedule the limit ended starts again in its window once the limit no longer applies", async () => {
  const h = powerHarness(onBattery(80), { ignoreBatteryLimitOnPower: true });
  const day = addAllDaySchedule(h);
  const status = h.load("status.ts");
  assert.equal(await status.checkSchedule(), true);
  h.power = onBattery(49);
  await status.checkBatteryLimit(quiet);
  assert.equal((await h.state()).isManaged, false);
  // It no longer counts as running, so it doesn't block Decaffeinate.
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, false);
  assert.equal(await status.checkSchedule(), false);
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, false);
  h.power = onPower(49);
  assert.equal(await status.checkSchedule(), true);
  assert.equal((await h.state()).reason.kind, "schedule");
});

test("Decaffeinate isn't blocked by a schedule the limit ended", async () => {
  const h = powerHarness(onBattery(80), { decaffeinatePausesSchedules: false });
  const day = addAllDaySchedule(h);
  const status = h.load("status.ts");
  await status.checkSchedule();
  h.power = onBattery(49);
  await status.checkBatteryLimit(quiet);
  await h.load("decaffeinate.ts").default();
  assert.equal(h.api.showToast.mock.callCount(), 0);
  assert.equal(
    h.huds().some((message) => /schedule running/.test(message)),
    false,
  );
  // Decaffeinate didn't pause it, so it starts again once it can.
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, false);
});

test("a start refused below the limit marks the schedule it ended as not running", async () => {
  const h = powerHarness(onBattery(80));
  const day = addAllDaySchedule(h);
  await h.load("status.ts").checkSchedule();
  h.power = onBattery(45);
  const result = await h.load("utils.ts").startCaffeinate(quiet, "Your Mac is now caffeinated");
  assert.equal(result.batteryRefusal, "Coffee stopped: battery below 50%");
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, false);
});

test("the limit marks today's schedule as not running when it ends a session that replaced the schedule's", async () => {
  const h = powerHarness(onBattery(80));
  const day = addAllDaySchedule(h);
  const status = h.load("status.ts");
  await status.checkSchedule();
  await h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 3600");
  h.power = onBattery(45);
  await status.checkBatteryLimit(quiet);
  assert.equal((await h.state()).isManaged, false);
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, false);
});

test("the limit stops only the session it saw, not one that replaced it", async () => {
  const h = powerHarness(onBattery(80));
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  const seen = await h.state();
  await utils.startCaffeinate(quiet, undefined, "-t 3600");
  assert.equal(await utils.stopCaffeinateForBatteryLimit(quiet, seen), false);
  const state = await h.state();
  assert.equal(state.isManaged, true);
  assert.equal(state.totalSeconds, 3600);
});

test("Caffeinate Status applies the limit on its background runs", async () => {
  const h = powerHarness(onBattery(80));
  await h.load("utils.ts").startCaffeinate(quiet);
  h.power = onBattery(49);
  await h.load("status.ts").default({});
  assert.equal((await h.state()).isManaged, false);
  const [{ subtitle }] = h.api.updateCommandMetadata.mock.calls.at(-1).arguments;
  assert.equal(subtitle, "✖ Coffee inactive");
});

test("connecting the power adapter starts an indefinite session when Coffee is off", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  assert.equal(await status.checkPowerConnected(false), false);
  h.power = onPower(80);
  assert.equal(await status.checkPowerConnected(false), true);
  const state = await h.state();
  assert.equal(state.isManaged, true);
  assert.equal(state.totalSeconds, null);
  assert.deepEqual(h.huds(), ["Coffee started: power adapter connected"]);
  // It starts once per connection, not while the adapter stays connected.
  await h.load("utils.ts").stopCaffeinate(quiet);
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal(h.spawns(), 1);
});

test("connecting the power adapter leaves a running session as it is", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  await h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 3600");
  h.power = onPower(80);
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal(h.spawns(), 1);
  assert.equal((await h.state()).totalSeconds, 3600);
  assert.deepEqual(h.huds(), []);
});

test("connecting the power adapter doesn't start a session a schedule covers", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = onPower(80);
  assert.equal(await status.checkPowerConnected(true), false);
  assert.equal(h.spawns(), 0);
});

test("connecting the power adapter below the limit starts nothing and says nothing", async () => {
  const h = powerHarness(onBattery(45), { startOnPowerConnected: true, ignoreBatteryLimitOnPower: false });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = onPower(45);
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal(h.spawns(), 0);
  assert.deepEqual(h.huds(), []);
});

test("connecting the power adapter below the limit keeps a session started while it checks", async () => {
  const h = powerHarness(onBattery(45), { startOnPowerConnected: true, ignoreBatteryLimitOnPower: false });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = onPower(45);
  let reads = 0;
  // The second read belongs to the start, after the check that Coffee is off. A session starts meanwhile.
  h.duringPmset = async () => {
    if (++reads !== 2) return;
    h.power = onPower(80);
    await h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 3600");
    h.power = onPower(45);
  };
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal((await h.state()).totalSeconds, 3600);
  assert.deepEqual(h.huds(), []);
});

test("connecting the power adapter works without a Battery Limit", async () => {
  const h = powerHarness(onBattery(20), { batteryLimit: "off", startOnPowerConnected: true });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = onPower(20);
  assert.equal(await status.checkPowerConnected(false), true);
});

test("only a change from battery to the power adapter in the same Raycast session counts", async () => {
  for (const [label, prepare] of [
    ["the first check", () => {}],
    [
      "a check after Raycast restarted",
      (h) => h.storage.set(powerKey, JSON.stringify({ source: "battery", raycast: "pid:1" })),
    ],
    [
      "a check while the adapter stays connected",
      (h) => h.storage.set(powerKey, JSON.stringify({ source: "power", raycast: "pid:99" })),
    ],
  ]) {
    const h = powerHarness(onPower(80), { startOnPowerConnected: true });
    prepare(h);
    assert.equal(await h.load("status.ts").checkPowerConnected(false), false, label);
    assert.equal(h.spawns(), 0, label);
  }
});

test("stopping Coffee after connecting the power adapter doesn't start it again", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  const utils = h.load("utils.ts");
  await status.checkPowerConnected(false);
  await utils.startCaffeinate(quiet);
  h.power = onPower(80);
  await utils.stopCaffeinate(quiet);
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal(h.spawns(), 1);
});

test("connecting the power adapter after stopping Coffee still starts it", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  const utils = h.load("utils.ts");
  await status.checkPowerConnected(false);
  await utils.startCaffeinate(quiet);
  await utils.stopCaffeinate(quiet);
  h.power = onPower(80);
  assert.equal(await status.checkPowerConnected(false), true);
});

test("a desktop Mac switching from its UPS back to AC power doesn't count as a connection", async () => {
  const h = powerHarness("Now drawing from 'UPS Power'\n", { startOnPowerConnected: true });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = "Now drawing from 'AC Power'\n";
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal(h.spawns(), 0);
});

test("two checks at once start one session for one connection", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = onPower(80);
  const started = await Promise.all([status.checkPowerConnected(false), status.checkPowerConnected(false)]);
  assert.deepEqual(started.sort(), [false, true]);
  assert.equal(h.spawns(), 1);
});

test("connecting the power adapter keeps a session started while it checks", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: true });
  const status = h.load("status.ts");
  await status.checkPowerConnected(false);
  h.power = onPower(80);
  let reads = 0;
  // The first read sees the power adapter. The second belongs to the start, after the check that Coffee is off.
  h.duringPmset = () => {
    if (++reads === 2) return h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 3600");
  };
  assert.equal(await status.checkPowerConnected(false), false);
  assert.equal(h.spawns(), 1);
  assert.equal((await h.state()).totalSeconds, 3600);
  assert.deepEqual(h.huds(), []);
});

test("the start with Raycast keeps a session started while it checks", async () => {
  const h = powerHarness(onBattery(80), { startCaffeinateOnLaunch: true });
  let reads = 0;
  // The first read belongs to the start, after the check that Coffee is off.
  h.duringPmset = () => {
    if (++reads === 1) return h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 3600");
  };
  assert.equal(await h.load("status.ts").maybeAutoCaffeinate(false), false);
  assert.equal(h.spawns(), 1);
  assert.equal((await h.state()).totalSeconds, 3600);
  assert.deepEqual(h.huds(), []);
});

test("with the setting off, connecting the power adapter starts nothing and reads no battery state", async () => {
  const h = powerHarness(onBattery(80), { startOnPowerConnected: false });
  h.storage.set(powerKey, JSON.stringify({ source: "battery", raycast: "pid:99" }));
  h.power = onPower(80);
  assert.equal(await h.load("status.ts").checkPowerConnected(false), false);
  assert.equal(h.pmsetCalls(), 0);
  // Turned on later, the stored source mustn't count as a connection.
  assert.equal(h.storage.has(powerKey), false);
  // With nothing stored, it doesn't write on every check.
  await h.load("status.ts").checkPowerConnected(false);
  assert.equal(h.api.LocalStorage.removeItem.mock.callCount(), 1);
});

test("the Battery Limit and the power adapter start have no effect on Windows", async () => {
  const h = createHarness({
    platform: "win32",
    preferences: { batteryLimit: "50", startOnPowerConnected: true },
  });
  assert.equal(h.load("battery.ts").getBatteryLimit(), null);
  assert.equal(await h.load("status.ts").checkPowerConnected(false), false);
});

test("Caffeinate below the limit doesn't pause the running schedule", async () => {
  const h = powerHarness(onBattery(45));
  const day = today();
  h.storage.set(day, JSON.stringify({ day, from: "00:00", to: "23:59", IsRunning: true, IsManuallyDecafed: false }));
  await h.load("caffeinate.ts").default();
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, false);
  assert.deepEqual(h.huds(), ["Coffee not started: battery below 50%"]);
});

test("Caffeinate reads the battery once, so it pauses the running schedule only for a start that goes ahead", async () => {
  const h = powerHarness(onBattery(80));
  const day = today();
  h.storage.set(day, JSON.stringify({ day, from: "00:00", to: "23:59", IsRunning: true, IsManuallyDecafed: false }));
  // The battery falls below the limit right after the first read.
  h.duringPmset = () => {
    h.power = onBattery(45);
  };
  await h.load("caffeinate.ts").default();
  assert.equal(h.pmsetCalls(), 1);
  assert.equal(h.spawns(), 1);
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, true);
});

test("the AI tools answer with the refusal below the limit", async () => {
  const h = powerHarness(onBattery(45));
  assert.equal(await h.load("tools/caffeinate.ts").default(), "Coffee not started: battery below 50%");
  assert.deepEqual(h.huds(), []);
});

/** Renders the menu bar command. `load` runs its loading step, which Raycast waits for. */
async function renderMenu(h) {
  const data = await h.state();
  const sleepOptions = await h.load("sleepOptions.ts").getSleepOptions();
  const cached = [];
  const optimistic = [];
  let loader;
  function MenuBarExtra() {}
  MenuBarExtra.Item = "MenuBarExtra.Item";
  MenuBarExtra.Section = "MenuBarExtra.Section";
  MenuBarExtra.Submenu = "MenuBarExtra.Submenu";
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
    useEffect: () => {},
  };
  const Component = h.load("index.tsx", {
    react,
    "@raycast/api": { ...h.api, MenuBarExtra, Color: { PrimaryText: "primary" }, Icon: { Checkmark: "check" } },
    "@raycast/utils": {
      usePromise: () => ({ data: sleepOptions, isLoading: false, revalidate: async () => {} }),
      useCachedState: () => [false, (value) => cached.push(value)],
      useCachedPromise: (load) => {
        loader = load;
        return {
          data,
          isLoading: false,
          revalidate: async () => {},
          mutate: async (operation, config) => {
            if (config?.optimisticUpdate) optimistic.push(config.optimisticUpdate(data));
            await operation;
          },
        };
      },
    },
  }).default;
  const items = (tree) => {
    if (Array.isArray(tree)) return tree.flatMap(items);
    if (!tree || typeof tree !== "object") return [];
    return [...(tree.type === MenuBarExtra.Item ? [tree.props] : []), ...tree.children.flatMap(items)];
  };
  const rendered = items(Component({ launchType: "background" }));
  return { items: rendered, cached, optimistic, load: () => loader() };
}

test("the menu bar icon doesn't show a refused start as running", async () => {
  for (const [power, refused] of [
    [onBattery(45), true],
    [onBattery(80), false],
  ]) {
    const h = powerHarness(power, { icon: "pot" });
    const menu = await renderMenu(h);
    await menu.items.find(({ title }) => title === "1 Hour").onAction();
    assert.equal(menu.cached.includes(true), !refused);
    assert.equal(menu.optimistic.length, refused ? 0 : 1);
    assert.equal(h.spawns(), refused ? 0 : 1);
  }
});

test("the menu bar gets no row for the Battery Limit", async () => {
  const h = powerHarness(onBattery(80), { icon: "pot" });
  const titles = (await renderMenu(h)).items.map(({ title }) => title);
  assert.equal(
    titles.some((title) => /battery/i.test(title ?? "")),
    false,
  );
});

/** Renders the Caffeination Status widget; `optimistic` collects what the card shows before a start finishes. */
async function renderWidget(h) {
  const data = await h.state();
  const optimistic = [];
  function ActionPanel() {}
  ActionPanel.Submenu = "ActionPanel.Submenu";
  const Component = h.load("widgets/caffeination-status.tsx", {
    react: {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useEffect: () => {},
    },
    "@raycast/api": {
      ...h.api,
      Widget: { Status: "Widget.Status", Timer: "Widget.Timer", EmptyState: "Widget.EmptyState" },
      ActionPanel,
      Action: "Action",
      Icon: {},
    },
    "@raycast/utils": {
      useCachedPromise: () => ({
        data,
        isLoading: false,
        revalidate: async () => {},
        mutate: async (operation, config) => {
          if (config?.optimisticUpdate) optimistic.push(config.optimisticUpdate(data));
          await operation;
        },
      }),
    },
  }).default;
  const find = (tree) => {
    if (Array.isArray(tree)) return tree.flatMap(find);
    if (!tree || typeof tree !== "object") return [];
    return [...(tree.type === "Action" ? [tree.props] : []), ...find(tree.children)];
  };
  const actions = find(Component().props.actions);
  return { primary: actions[0], actions, optimistic };
}

const toasts = (h) => h.api.showToast.mock.calls.map(({ arguments: [options] }) => options.title);

test("the widget doesn't show a refused start as running and says why in a toast", async () => {
  for (const [power, refused] of [
    [onBattery(45), true],
    [onBattery(80), false],
  ]) {
    const h = powerHarness(power);
    const widget = await renderWidget(h);
    await widget.primary.onAction();
    assert.equal(widget.optimistic.length, refused ? 0 : 1);
    assert.equal(h.spawns(), refused ? 0 : 1);
    assert.deepEqual(toasts(h), refused ? ["Coffee not started: battery below 50%"] : []);
    // A HUD would close the Raycast window.
    assert.deepEqual(h.huds(), []);
  }
});

test("a widget start below the limit that ends a running session says so", async () => {
  const h = powerHarness(onBattery(80));
  await h.load("utils.ts").startCaffeinate(quiet);
  h.power = onBattery(45);
  const widget = await renderWidget(h);
  await widget.actions.find(({ title }) => title === "1 Hour").onAction();
  assert.equal((await h.state()).isManaged, false);
  assert.equal(widget.optimistic.length, 0);
  assert.deepEqual(toasts(h), ["Coffee stopped: battery below 50%"]);
  assert.deepEqual(h.huds(), []);
});

test("the menu bar starts Coffee on power before it stops loading, so the icon switches", async () => {
  for (const [label, stored, starts] of [
    ["after a change from battery", "battery", true],
    ["while the adapter stays connected", "power", false],
  ]) {
    const h = powerHarness(onPower(80), { startOnPowerConnected: true });
    h.storage.set(powerKey, JSON.stringify({ source: stored, raycast: "pid:99" }));
    // Not a Raycast launch, so the start with Raycast stays out of it.
    h.storage.set("autoCaffeinateRaycastPid", "pid:99");
    const state = await (await renderMenu(h)).load();
    assert.equal(h.spawns(), starts ? 1 : 0, label);
    assert.equal(state.isManaged, starts, label);
  }
});

test("the menu bar starts Coffee with Raycast before it stops loading, so the icon switches", async () => {
  const h = powerHarness(onBattery(80), { startCaffeinateOnLaunch: true });
  const state = await (await renderMenu(h)).load();
  assert.equal(h.spawns(), 1);
  assert.equal(state.isManaged, true);
});
