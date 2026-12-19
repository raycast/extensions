// src/backend/runner.ts
import { spawn as spawn2 } from "node:child_process";
import { randomUUID as randomUUID3 } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { join as join5 } from "node:path";

// src/core/sounds.ts
import { existsSync } from "node:fs";
import { join } from "node:path";
var tones = "/System/Library/PrivateFrameworks/ToneLibrary.framework/Versions/A/Resources/Ringtones";
var files = /* @__PURE__ */ new Map([
  ["Radar", "Radar.m4r"],
  ["Radial", "Radial-EncoreInfinitum.m4r"],
  ["Alarm", "Alarm.m4r"],
  ["Beacon", "Beacon.m4r"],
  ["Reflection", "Reflection-EncoreInfinitum.m4r"],
  ["Daybreak", "Daybreak-EncoreInfinitum.m4r"],
  ["Signal", "Signal.m4r"],
  ["Chimes", "Chimes.m4r"],
  ["Bell Tower", "Bell Tower.m4r"],
  ["Apex", "Apex.m4r"],
  ["Circuit", "Circuit.m4r"],
  ["Uplift", "Uplift.m4r"]
]);
var SOUNDS = [
  ...files.keys(),
  "Hero",
  "Glass",
  "Submarine",
  "Ping",
  "Funk",
  "Sosumi"
];
function resolveSoundPath(soundName) {
  const file = files.get(soundName);
  if (file && existsSync(join(tones, file))) return join(tones, file);
  if (soundName && !/[/\0]/.test(soundName)) {
    const legacy = join("/System/Library/Sounds", soundName + ".aiff");
    if (existsSync(legacy)) return legacy;
  }
  return "/System/Library/Sounds/Hero.aiff";
}

// src/core/recurrence.ts
function occurrence(hour, minute, second, rule, after, direction) {
  for (let i = 0; i <= 7; i++) {
    const d = new Date(
      after.getFullYear(),
      after.getMonth(),
      after.getDate() + direction * i,
      hour,
      minute,
      second
    );
    const day = d.getDay(), weekend = day === 0 || day === 6;
    if ((direction === 1 ? d <= after : d > after) || rule.kind === "weekly" && !rule.daysOfWeek?.includes(day) || rule.kind === "weekends" && !weekend || rule.kind === "weekdays" && weekend)
      continue;
    return d;
  }
  throw Error("Select at least one weekday");
}
function computeNextOccurrence(hour, minute, second, rule, after) {
  return occurrence(hour, minute, second, rule, after, 1);
}
function latestOccurrence(hour, minute, second, rule, now) {
  return occurrence(hour, minute, second, rule, now, -1);
}
function formatRecurrenceShort(rule) {
  if (rule.kind === "none") return null;
  if (rule.kind !== "weekly")
    return rule.kind[0].toUpperCase() + rule.kind.slice(1);
  const days = rule.daysOfWeek ?? [];
  return days.map(
    (i) => (days.length > 2 ? ["Su", "M", "Tu", "W", "Th", "F", "Sa"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])[i]
  ).join(" ");
}

// src/core/parser.ts
var unit = /(\d+(?:\.\d+)?|一)?\s*(个半小时|半小时|个?小时|分钟|秒|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/gi;
var duration = new RegExp(
  "(?<![a-z0-9.:-])(?:in\\s+)?(?:(?=\\d|\u4E00|\u534A)" + unit.source + "(?:\\s*(?=\\d))?)+\u540E?(?![a-z0-9])",
  "gi"
);

// src/core/types.ts
var SYSTEM_SOUNDS = "Basso Blow Bottle Frog Funk Glass Hero Morse Ping Pop Purr Sosumi Submarine Tink".split(
  " "
);
var DEFAULT_SETTINGS = {
  defaultSound: "Radar",
  soundVolume: 1,
  ringDurationSeconds: 45,
  autoSnoozeEnabled: true,
  autoSnoozeIntervalMinutes: 5,
  autoSnoozeMaxCount: 5,
  defaultSnoozeMinutes: 5,
  menuBarDisplayMode: "smart",
  hideMenuBarWhenEmpty: false
};

// src/core/formatters.ts
var pad = (n) => String(n).padStart(2, "0");
var formatTime24 = (d) => d instanceof Date ? pad(d.getHours()) + ":" + pad(d.getMinutes()) : pad(d.hour) + ":" + pad(d.minute);
var alarmTime = (a) => formatTime24(a.nextTriggerAt ? new Date(a.nextTriggerAt) : a);
function formatAlertPayload(rows, s, now = /* @__PURE__ */ new Date()) {
  const late = (a) => +now - Date.parse(a.nextTriggerAt) > 5e3;
  const title = (a) => [formatTime24(a), a.title.trim()].filter(Boolean).join("  ");
  const detail = (a) => [
    a.tags.map((t) => "#" + t).join(" "),
    formatRecurrenceShort(a.recurrence),
    a.autoSnoozeCount ? formatSnoozeReminderLine(
      a.autoSnoozeCount,
      a.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount
    ) : "",
    late(a) ? "Scheduled for " + alarmTime(a) + (rows.length === 1 ? " \u2014 your Mac was asleep" : "") : ""
  ].filter(Boolean).join(" \xB7 ");
  const first = rows[0];
  const multi = rows.length > 1;
  const headline = multi ? rows.length + " alarms" : title(first);
  const asleep = rows.some(late);
  const lines = multi ? rows.map((a) => [title(a), detail(a)].filter(Boolean).join(" \xB7 ")) : [];
  const reminder = formatSnoozeReminderLine(
    first.autoSnoozeCount,
    first.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount
  );
  return {
    title: headline,
    headline,
    body: multi ? lines.join("\n") + (asleep ? "\n\nyour Mac was asleep" : "") : detail(first) || "Return snoozes " + s.defaultSnoozeMinutes + " min \xB7 Esc dismisses",
    timeText: formatTime24(first),
    titleText: first.title.trim() || "Alarm",
    badgeText: multi ? headline.toUpperCase() : asleep ? "MISSED WHILE ASLEEP" : first.autoSnoozeCount ? reminder.toUpperCase() : "ALARM",
    tags: [
      ...first.tags.map((t) => "#" + t),
      formatRecurrenceShort(first.recurrence)
    ].filter(Boolean),
    lines: [
      ...lines.slice(1),
      ...asleep ? [multi ? "Your Mac was asleep" : "Scheduled for " + alarmTime(first)] : []
    ]
  };
}
function formatSnoozeProgress(count, max) {
  return String(count) + (max === "unlimited" ? "" : "/" + max);
}
function formatSnoozeReminderLine(count, max) {
  return "Reminder " + formatSnoozeProgress(count, max).replace("/", " of ");
}

// src/core/store.ts
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync
} from "node:fs";
import { homedir } from "node:os";
import { join as join2 } from "node:path";
import { randomUUID } from "node:crypto";
function getDataDir() {
  const dir = process.env.RAYCAST_ALARM_DATA_DIR || join2(homedir(), ".config", "raycast-alarm");
  mkdirSync(dir, { recursive: true, mode: 448 });
  return dir;
}
function read(file, fallback) {
  try {
    return JSON.parse(readFileSync(join2(getDataDir(), file), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}
function atomicWrite(path, text, mode = 384) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, text, { mode });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}
var write = (file, data) => atomicWrite(join2(getDataDir(), file), JSON.stringify(data));
function withLock(fn, name = "store.lock", timeoutMs = name === "schedule.lock" ? 15e3 : 2e3, staleMs = name === "schedule.lock" ? 3e4 : 1e4) {
  const dir = join2(getDataDir(), name), deadline = Date.now() + timeoutMs;
  for (; ; ) {
    try {
      mkdirSync(dir);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try {
        const age = Date.now() - statSync(dir).mtimeMs;
        if (age > staleMs) {
          const owner = read(
            join2(name, "owner.json"),
            null
          );
          let alive = !!owner;
          if (owner)
            try {
              process.kill(owner.pid, 0);
            } catch (e2) {
              alive = e2.code !== "ESRCH";
            }
          if (!alive && Date.now() - statSync(dir).mtimeMs > staleMs) {
            const stale = dir + "." + randomUUID();
            renameSync(dir, stale);
            rmSync(stale, { recursive: true });
            continue;
          }
        }
      } catch (e2) {
        if (e2.code === "ENOENT") continue;
        throw e2;
      }
      if (Date.now() >= deadline) throw Error("Alarm store busy");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
    }
  }
  try {
    write(join2(name, "owner.json"), {
      pid: process.pid,
      timestamp: Date.now()
    });
    return fn();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
var readStore = () => read("alarms.json", {
  version: 1,
  revision: 0,
  alarms: [],
  updatedAt: (/* @__PURE__ */ new Date()).toISOString()
});
function updateStore(change, guard) {
  return withLock(() => {
    const data = readStore();
    if (guard && !data.alarms.some(
      (a) => a.id === guard.id && a.triggerToken === guard.triggerToken
    ))
      return data;
    const before = JSON.stringify(data.alarms);
    data.alarms = change(data.alarms);
    if (before !== JSON.stringify(data.alarms)) {
      data.revision++;
      data.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      write("alarms.json", data);
    }
    return data;
  });
}
var readSettings = () => read("settings.json", DEFAULT_SETTINGS);
var readRunnerLock = () => read("runner.lock.json", null);
var writeRunnerLock = (r) => write("runner.lock.json", r);
var clearRunnerLock = () => rmSync(join2(getDataDir(), "runner.lock.json"), { force: true });
var clearStopSignal = () => rmSync(join2(getDataDir(), "stop-signal.json"), { force: true });

// src/core/state-machine.ts
import { randomUUID as randomUUID2 } from "node:crypto";
var makeTriggerToken = () => randomUUID2();
function next(a, now) {
  return computeNextOccurrence(a.hour, a.minute, a.second, a.recurrence, now);
}
function transition(a, status, date, now) {
  return {
    ...a,
    status,
    enabled: !!date,
    nextTriggerAt: date?.toISOString() ?? null,
    triggerToken: date ? makeTriggerToken() : null,
    updatedAt: now.toISOString(),
    autoSnoozeCount: 0,
    ringingSince: null,
    ringingSessionId: null,
    skippedUntil: null,
    completedAt: status === "completed" ? now.toISOString() : null
  };
}
function startRinging(a, session, now) {
  return {
    ...a,
    status: "ringing",
    ringingSessionId: session,
    ringingSince: now.toISOString(),
    lastTriggeredAt: now.toISOString(),
    updatedAt: now.toISOString(),
    skippedUntil: null
  };
}
function dismissAlarm(a, now = /* @__PURE__ */ new Date()) {
  return a.recurrence.kind === "none" ? transition(a, "completed", null, now) : transition(a, "scheduled", next(a, now), now);
}
function miss(a, now) {
  return {
    ...a.recurrence.kind === "none" ? transition(a, "missed", null, now) : dismissAlarm(a, now),
    lastMissedAt: now.toISOString()
  };
}
function snoozeAlarm(a, minutes, now = /* @__PURE__ */ new Date(), automatic = false) {
  const candidate = new Date(+now + minutes * 6e4);
  if (a.recurrence.kind !== "none" && candidate >= next(a, now))
    return dismissAlarm(a, now);
  return {
    ...transition(a, automatic ? "auto_snoozing" : "snoozed", candidate, now),
    autoSnoozeCount: automatic ? a.autoSnoozeCount + 1 : 0
  };
}
function autoSnoozeOrMissAlarm(a, s, now = /* @__PURE__ */ new Date()) {
  const max = a.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount;
  return (a.autoSnoozeEnabled ?? s.autoSnoozeEnabled) && (max === "unlimited" || a.autoSnoozeCount < max) ? snoozeAlarm(
    a,
    a.autoSnoozeIntervalMinutes ?? s.autoSnoozeIntervalMinutes,
    now,
    true
  ) : miss(a, now);
}
function reconcileAlarms(rows, s, now, liveSession) {
  return rows.map((a) => {
    if (!a.enabled || !a.nextTriggerAt) return a;
    if (a.status === "ringing") {
      if (liveSession && a.ringingSessionId === liveSession || +now - Date.parse(a.ringingSince ?? a.updatedAt) < 5e3)
        return a;
      if (+now - Date.parse(a.nextTriggerAt) <= 432e5)
        return autoSnoozeOrMissAlarm(a, s, now);
    }
    if (+now - Date.parse(a.nextTriggerAt) <= 432e5) return a;
    if (a.recurrence.kind !== "none") {
      const latest = latestOccurrence(
        a.hour,
        a.minute,
        a.second,
        a.recurrence,
        now
      );
      if (+now - +latest <= 432e5)
        return {
          ...transition(a, "scheduled", latest, now),
          lastMissedAt: now.toISOString()
        };
    }
    return miss(a, now);
  });
}
var scheduled = (rows) => rows.filter((a) => a.enabled && a.nextTriggerAt && a.status !== "ringing").sort(
  (a, b) => Date.parse(a.nextTriggerAt) - Date.parse(b.nextTriggerAt)
);
var findNextScheduledAlarm = (rows) => scheduled(rows)[0];
var findDueAlarms = (rows, now) => scheduled(rows).filter((a) => Date.parse(a.nextTriggerAt) <= +now);

// src/backend/scheduler.ts
import { execFileSync, spawn } from "node:child_process";
import {
  accessSync,
  constants,
  statSync as statSync2,
  existsSync as existsSync2,
  mkdirSync as mkdirSync2,
  readFileSync as readFileSync3,
  rmSync as rmSync2
} from "node:fs";
import { homedir as homedir2 } from "node:os";
import { basename, dirname, isAbsolute, join as join4 } from "node:path";

// src/backend/runner-source.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join3 } from "node:path";
var RUNNER_VERSION = "1.1.0";
function buildRunnerScript(assetsPath = join3(process.cwd(), "assets")) {
  return "// Raycast Alarm " + RUNNER_VERSION + "\n" + readFileSync2(join3(assetsPath, "alarm-runner.mjs"), "utf8");
}

// src/backend/scheduler.ts
var label = "com.raycast-alarm.scheduler";
var domain = "gui/" + process.getuid();
var service = domain + "/" + label;
var runnerPath = () => join4(getDataDir(), "bin", "alarm-runner.mjs");
var agentsDir = () => process.env.RAYCAST_ALARM_AGENTS_DIR || join4(homedir2(), "Library", "LaunchAgents");
var execute = (file, args) => execFileSync(file, args, {
  encoding: "utf8",
  timeout: 4e3,
  stdio: ["ignore", "pipe", "pipe"]
});
function executable(p) {
  try {
    accessSync(p, constants.X_OK);
    return statSync2(p).isFile();
  } catch {
    return false;
  }
}
function nodePath(check = executable) {
  const node = [
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
    process.execPath
  ].find((p) => isAbsolute(p) && basename(p) === "node" && check(p));
  if (!node) throw Error("Install Node.js to schedule alarms");
  return node;
}
var companions = ["alarm-alert", "extension-icon.png"];
function compileHudInBackground(swiftSource, binDir) {
  const swiftTarget = join4(binDir, "AlarmAlert.swift");
  const binTarget = join4(binDir, "alarm-alert");
  const bytes = readFileSync3(swiftSource);
  const unchanged = existsSync2(swiftTarget) && readFileSync3(swiftTarget).equals(bytes) && executable(binTarget);
  if (unchanged) return;
  atomicWrite(swiftTarget, bytes, 384);
  if (!executable("/usr/bin/swiftc")) return;
  const tmpBin = join4(binDir, `alarm-alert.${process.pid}.tmp`);
  const child = spawn(
    "/bin/sh",
    [
      "-c",
      '/usr/bin/swiftc -O -parse-as-library -framework AppKit -framework SwiftUI "$1" -o "$2" && /bin/chmod 755 "$2" && /bin/mv -f "$2" "$3" || /bin/rm -f "$2"',
      "_",
      swiftTarget,
      tmpBin,
      binTarget
    ],
    { detached: true, stdio: "ignore" }
  );
  child.unref();
}
function deployIfChanged(script, assetsPath = join4(process.cwd(), "assets")) {
  const file = runnerPath();
  const binDir = dirname(file);
  mkdirSync2(binDir, { recursive: true, mode: 448 });
  let deployedHudBinary = false;
  for (const name of companions) {
    const target = join4(binDir, name);
    const source = join4(assetsPath, name);
    if (!existsSync2(source)) continue;
    if (name === "alarm-alert") deployedHudBinary = true;
    const bytes = readFileSync3(source);
    if (!existsSync2(target) || !readFileSync3(target).equals(bytes) || name === "alarm-alert" && !executable(target))
      atomicWrite(target, bytes, name === "alarm-alert" ? 493 : 384);
  }
  if (!deployedHudBinary) {
    const swiftSource = join4(assetsPath, "AlarmAlert.swift");
    if (existsSync2(swiftSource)) compileHudInBackground(swiftSource, binDir);
  }
  if (existsSync2(file) && readFileSync3(file, "utf8") === script) return false;
  atomicWrite(file, script);
  return true;
}
var xml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function buildLaunchAgentPlist(node, wake, launchAgentsDir = agentsDir()) {
  if (!isAbsolute(node)) throw Error("Node path must be absolute");
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(runnerPath())}</string></array>
<key>EnvironmentVariables</key><dict><key>RAYCAST_ALARM_DATA_DIR</key><string>${xml(getDataDir())}</string><key>RAYCAST_ALARM_AGENTS_DIR</key><string>${xml(launchAgentsDir)}</string></dict>
<key>AbandonProcessGroup</key><true/>
<key>StartCalendarInterval</key><dict>
<key>Month</key><integer>${wake.getMonth() + 1}</integer>
<key>Day</key><integer>${wake.getDate()}</integer>
<key>Hour</key><integer>${wake.getHours()}</integer>
<key>Minute</key><integer>${wake.getMinutes()}</integer>
</dict></dict></plist>`;
}
function isRunner(lock, exec = execute) {
  if (!Number.isSafeInteger(lock.pid) || lock.pid <= 1) return false;
  try {
    const command = exec("/bin/ps", [
      "-ww",
      "-p",
      String(lock.pid),
      "-o",
      "command="
    ]).trim();
    return command.endsWith(" " + runnerPath()) && basename(command.slice(0, -runnerPath().length - 1)) === "node";
  } catch {
    return false;
  }
}
function deferReload() {
  const child = spawn(
    process.execPath,
    [runnerPath(), "--reload", String(process.pid)],
    { detached: true, stdio: "ignore" }
  );
  child.unref();
}
var statusFile = () => join4(getDataDir(), "scheduler-status.json");
function lastError() {
  try {
    return JSON.parse(readFileSync3(statusFile(), "utf8")).error;
  } catch {
    return void 0;
  }
}
function matchesLoaded(output, node, wake) {
  const lines = output.split("\n").map((x) => x.trim());
  return lines.includes("program = " + node) && lines.includes(runnerPath()) && Object.entries({
    Month: wake.getMonth() + 1,
    Day: wake.getDate(),
    Hour: wake.getHours(),
    Minute: wake.getMinutes()
  }).every(([key, value]) => lines.includes('"' + key + '" => ' + value));
}
function syncSchedule(options) {
  if (options.caller === "runner") return (options.defer ?? deferReload)();
  return schedule(options, false);
}
function schedule({
  caller,
  assetsPath,
  now: clock,
  launchAgentsDir = agentsDir(),
  node,
  exec = execute
}, checkOnly) {
  withLock(() => {
    try {
      const alarm = findNextScheduledAlarm(readStore().alarms);
      const file = join4(launchAgentsDir, label + ".plist");
      if (checkOnly && !alarm && !existsSync2(file) && !lastError()) return;
      const lock = readRunnerLock();
      const active = lock && isRunner(lock, exec);
      const ctl = (...args) => exec("/bin/launchctl", args);
      const unload = () => {
        try {
          ctl("bootout", service);
        } catch (e) {
          const message = String(e);
          if (!/No such process|Could not find (?:specified )?service|Boot-out failed: 3:/.test(
            message
          ))
            throw e;
        }
      };
      if (!alarm) {
        if (active) return;
        unload();
        rmSync2(file, { force: true });
      } else {
        const redeployed = caller === "raycast" && deployIfChanged(buildRunnerScript(assetsPath), assetsPath);
        const binary = node ?? nodePath();
        if (!executable(binary)) throw Error("Node is not executable");
        const now = clock ?? /* @__PURE__ */ new Date(), target = Date.parse(alarm.nextTriggerAt);
        const near = target - +now <= 75e3;
        const wake = new Date(target - 6e4);
        wake.setSeconds(0, 0);
        const xml2 = buildLaunchAgentPlist(binary, wake, launchAgentsDir);
        const matches = existsSync2(file) && readFileSync3(file, "utf8") === xml2;
        if (!matches) {
          mkdirSync2(launchAgentsDir, { recursive: true });
          atomicWrite(file, xml2);
        }
        if (active) return;
        if (checkOnly && matches && !redeployed && !lastError()) {
          let output = "";
          try {
            output = ctl("print", service);
          } catch {
          }
          if (matchesLoaded(output, binary, wake)) {
            if ((near || +wake <= +now) && !output.includes("state = running"))
              ctl("kickstart", service);
            return;
          }
        }
        unload();
        ctl("bootstrap", domain, file);
        ctl("print", service);
        if (near || +wake <= (clock?.getTime() ?? Date.now()))
          ctl("kickstart", service);
      }
      rmSync2(statusFile(), { force: true });
    } catch (error) {
      atomicWrite(
        statusFile(),
        JSON.stringify({ error: String(error), at: (/* @__PURE__ */ new Date()).toISOString() })
      );
      throw error;
    }
  }, "schedule.lock");
}

// src/backend/runner.ts
var volumeAt = (target, round, count) => target * (count >= 1 ? 1 : [0.75, 0.9, 1][round] ?? 1);
async function waitUntil(target, clock = Date.now, pause = sleep) {
  for (; ; ) {
    const remaining = target - clock();
    if (remaining <= 0) return;
    await pause(Math.min(remaining, 1e3));
  }
}
function alertScript(s) {
  const n = Number(s.defaultSnoozeMinutes);
  return `on run argv
activate
try
 set answer to display alert (item 1 of argv) message (item 2 of argv) buttons {"Dismiss", "Snooze ${2 * n} min", "Snooze ${n} min"} default button "Snooze ${n} min" cancel button "Dismiss" giving up after ${Number(s.ringDurationSeconds)}
 if gave up of answer then return "timeout"
 return button returned of answer
on error number -128
 return "Dismiss"
end try
end run`;
}
function finished(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.once("close", () => resolve());
    child.once("error", () => resolve());
  });
}
async function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid)
    return;
  const done = finished(child);
  child.kill();
  const timer = setTimeout(() => child.kill("SIGKILL"), 1e3);
  await done;
  clearTimeout(timer);
}
function sessionAction(session) {
  const rows = readStore().alarms;
  if (!rows.some((a) => a.ringingSessionId === session && a.status === "ringing"))
    return "stop";
  if (findDueAlarms(rows, /* @__PURE__ */ new Date()).length) return "refresh";
}
function dialogResult(code, output, s) {
  if (code !== 0) return void 0;
  const text = output.trim();
  if (text.startsWith("{")) {
    try {
      const result = JSON.parse(text);
      if (result.action === "dismiss") return 0;
      if (result.action === "timeout") return null;
      if (result.action === "snooze" && [s.defaultSnoozeMinutes, 2 * s.defaultSnoozeMinutes].includes(
        result.minutes
      ))
        return Number(result.minutes);
    } catch {
      return void 0;
    }
    return void 0;
  }
  if (text === "Dismiss") return 0;
  if (text === "timeout") return null;
  for (const m of [s.defaultSnoozeMinutes, 2 * s.defaultSnoozeMinutes])
    if (text === "Snooze " + m + " min") return m;
}
async function ring(rows, s) {
  const a = rows[0], session = a.ringingSessionId;
  const sound = resolveSoundPath(a.sound ?? s.defaultSound);
  let stopping = false, player;
  const audio = async () => {
    for (let i = 0; !stopping; i++) {
      const volume = volumeAt(a.volume ?? s.soundVolume, i, a.autoSnoozeCount);
      player = spawn2("/usr/bin/afplay", ["-v", String(volume), sound], {
        stdio: "ignore"
      });
      await finished(player);
      if (!stopping) await sleep(250);
    }
  };
  const payload = formatAlertPayload(rows, s);
  const bin = join5(getDataDir(), "bin");
  let dialog;
  async function showDialog(native) {
    const child = native ? spawn2(join5(bin, "alarm-alert"), [], { stdio: "pipe" }) : spawn2(
      "/usr/bin/osascript",
      scriptArgs(alertScript(s), payload.headline, payload.body),
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    dialog = child;
    let output = "";
    child.stdout.on("data", (chunk) => output += chunk);
    child.stderr.resume();
    if (native && child.stdin) {
      child.stdin.on("error", () => void 0);
      child.stdin.end(
        JSON.stringify({
          ...payload,
          iconPath: join5(bin, "extension-icon.png"),
          snoozeMinutes: s.defaultSnoozeMinutes,
          secondSnoozeMinutes: 2 * s.defaultSnoozeMinutes,
          timeoutSeconds: s.ringDurationSeconds
        })
      );
    }
    await finished(child);
    return dialogResult(child.exitCode, output, s);
  }
  const playing = audio();
  let stop, refresh;
  const stopped = new Promise((resolve) => {
    stop = () => resolve(null);
    refresh = () => {
      const action = sessionAction(session);
      if (action === "stop") stop();
      if (action === "refresh") resolve("refresh");
    };
  });
  const poll = setInterval(refresh, 500);
  process.on("SIGUSR1", refresh);
  process.on("SIGTERM", stop);
  const timer = setTimeout(stop, (s.ringDurationSeconds + 5) * 1e3);
  try {
    const answer = (async () => {
      let result = await showDialog(true);
      if (result === void 0 && !stopping) result = await showDialog(false);
      return result === void 0 ? stopped : result;
    })();
    return await Promise.race([answer, stopped]);
  } finally {
    stopping = true;
    clearInterval(poll);
    clearTimeout(timer);
    await Promise.all([terminate(player), terminate(dialog), playing]);
    process.off("SIGUSR1", refresh);
    process.off("SIGTERM", stop);
  }
}
function scriptArgs(script, ...args) {
  return ["-e", script, "--", ...args];
}
function notify(text, title = "Alarm") {
  const child = spawn2(
    "/usr/bin/osascript",
    scriptArgs(
      "on run argv\ndisplay notification (item 1 of argv) with title (item 2 of argv)\nend run",
      text,
      title
    ),
    { stdio: "ignore" }
  );
  child.on("error", () => void 0);
  child.unref();
}
function notifyChanges(before, after, s, send = notify) {
  for (const a of after) {
    const old = before.find((x) => x.id === a.id);
    if (!old || old.triggerToken === a.triggerToken) continue;
    if (a.lastMissedAt && a.lastMissedAt !== old.lastMissedAt)
      send("Missed: " + formatTime24(a), a.title.trim() || "Alarm");
    else if (a.status === "auto_snoozing")
      send(
        "Ringing again at " + alarmTime(a) + " \xB7 " + formatSnoozeProgress(
          a.autoSnoozeCount,
          a.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount
        ).replace("/", " of "),
        a.title.trim() || "Alarm"
      );
  }
}
function recover(s = readSettings(), send = notify) {
  let before = [];
  const data = updateStore((rows) => {
    before = rows;
    const lock = readRunnerLock();
    return reconcileAlarms(
      rows,
      s,
      /* @__PURE__ */ new Date(),
      lock && isRunner(lock) ? lock.sessionId : null
    );
  });
  notifyChanges(before, data.alarms, s, send);
  return data.alarms;
}
async function runSession(play = ring, send = notify) {
  for (; ; ) {
    if (!await playBatch(play, send)) return;
  }
}
async function playBatch(play, send) {
  const s = readSettings(), session = randomUUID3();
  function claim() {
    return withLock(() => {
      const lock = readRunnerLock();
      if (lock && lock.sessionId !== session && isRunner(lock)) return [];
      const now = /* @__PURE__ */ new Date();
      let due = [];
      updateStore((rows) => {
        due = [
          ...rows.filter(
            (a) => a.ringingSessionId === session && a.status === "ringing"
          ),
          ...findDueAlarms(rows, now).map((a) => startRinging(a, session, now))
        ];
        if (!due.length) return rows;
        clearStopSignal();
        writeRunnerLock({
          pid: process.pid,
          startedAt: now.toISOString(),
          sessionId: session,
          alarmIds: due.map((a) => a.id)
        });
        return rows.map((a) => due.find((x) => x.id === a.id) ?? a);
      });
      return due;
    }, "schedule.lock");
  }
  try {
    let claimed = claim();
    if (!claimed.length) return false;
    let result = await play(claimed, s);
    while (result === "refresh") {
      claimed = claim();
      if (!claimed.length) return true;
      result = await play(claimed, s);
    }
    const answer = result;
    const now = /* @__PURE__ */ new Date();
    const data = updateStore(
      (rows) => rows.map((a) => {
        if (a.ringingSessionId !== session || !claimed.some(
          (x) => x.id === a.id && x.triggerToken === a.triggerToken
        ))
          return a;
        return answer === null ? autoSnoozeOrMissAlarm(a, s, now) : answer === 0 ? dismissAlarm(a, now) : snoozeAlarm(a, answer, now);
      })
    );
    notifyChanges(claimed, data.alarms, s, send);
    return true;
  } finally {
    withLock(() => {
      if (readRunnerLock()?.sessionId === session) {
        clearRunnerLock();
        clearStopSignal();
      }
    });
  }
}
async function main() {
  if (process.argv[2] === "--dry-run") {
    readStore();
    return;
  }
  if (process.argv[2] === "--reload") {
    const parent = Number(process.argv[3]);
    while (process.ppid === parent) await sleep(100);
    syncSchedule({ caller: "reload" });
    return;
  }
  process.on("SIGUSR1", () => void 0);
  try {
    let rows = recover();
    if (rows.some((a) => a.status === "ringing")) {
      await sleep(5100);
      rows = recover();
    }
    const next2 = findNextScheduledAlarm(rows);
    if (!next2) return;
    const target = Date.parse(next2.nextTriggerAt);
    if (target - Date.now() > 125e3) return;
    const batch = scheduled(rows).map((a) => Date.parse(a.nextTriggerAt)).filter((t) => t <= target + 1500);
    await waitUntil(Math.max(...batch));
    recover();
    await runSession();
  } finally {
    syncSchedule({ caller: "runner" });
  }
}
export {
  alertScript,
  dialogResult,
  main,
  notify,
  notifyChanges,
  recover,
  runSession,
  scriptArgs,
  sessionAction,
  volumeAt,
  waitUntil
};
await main();
