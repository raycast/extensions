import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { join } from "node:path";
import { resolveSoundPath } from "../core/sounds";
import { type Alarm, type AlarmSettings } from "../core/types";
import {
  alarmTime,
  formatAlertPayload,
  formatSnoozeProgress,
  formatTime24,
} from "../core/formatters";
import {
  getDataDir,
  clearRunnerLock,
  clearStopSignal,
  readRunnerLock,
  readSettings,
  readStore,
  updateStore,
  withLock,
  writeRunnerLock,
} from "../core/store";
import {
  autoSnoozeOrMissAlarm,
  dismissAlarm,
  findDueAlarms,
  findNextScheduledAlarm,
  reconcileAlarms,
  scheduled,
  snoozeAlarm,
  startRinging,
} from "../core/state-machine";
import { isRunner, syncSchedule } from "./scheduler";
export const volumeAt = (target: number, round: number, count: number) =>
  target * (count >= 1 ? 1 : ([0.75, 0.9, 1][round] ?? 1));
export async function waitUntil(
  target: number,
  clock = Date.now,
  pause: (ms: number) => Promise<void> = sleep,
) {
  for (;;) {
    const remaining = target - clock();
    if (remaining <= 0) return;
    await pause(Math.min(remaining, 1000));
  }
}
export function alertScript(s: AlarmSettings) {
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
function finished(child: ChildProcess) {
  return new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.once("close", () => resolve());
    child.once("error", () => resolve());
  });
}
async function terminate(child?: ChildProcess) {
  if (
    !child ||
    child.exitCode !== null ||
    child.signalCode !== null ||
    !child.pid
  )
    return;
  const done = finished(child);
  child.kill();
  const timer = setTimeout(() => child.kill("SIGKILL"), 1000);
  await done;
  clearTimeout(timer);
}
// Signals are only wakeups. The store is authoritative even after stale signals.
export function sessionAction(session: string) {
  const rows = readStore().alarms;
  if (
    !rows.some((a) => a.ringingSessionId === session && a.status === "ringing")
  )
    return "stop";
  if (findDueAlarms(rows, new Date()).length) return "refresh";
}
export function dialogResult(
  code: number | null,
  output: string,
  s: AlarmSettings,
) {
  if (code !== 0) return undefined;
  const text = output.trim();
  if (text.startsWith("{")) {
    try {
      const result = JSON.parse(text);
      if (result.action === "dismiss") return 0;
      if (result.action === "timeout") return null;
      if (
        result.action === "snooze" &&
        [s.defaultSnoozeMinutes, 2 * s.defaultSnoozeMinutes].includes(
          result.minutes,
        )
      )
        return Number(result.minutes);
    } catch {
      return undefined;
    }
    return undefined;
  }
  if (text === "Dismiss") return 0;
  if (text === "timeout") return null;
  for (const m of [s.defaultSnoozeMinutes, 2 * s.defaultSnoozeMinutes])
    if (text === "Snooze " + m + " min") return m;
}
async function ring(rows: Alarm[], s: AlarmSettings) {
  const a = rows[0],
    session = a.ringingSessionId!;
  const sound = resolveSoundPath(a.sound ?? s.defaultSound);
  let stopping = false,
    player: ChildProcess | undefined;
  const audio = async () => {
    for (let i = 0; !stopping; i++) {
      const volume = volumeAt(a.volume ?? s.soundVolume, i, a.autoSnoozeCount);
      player = spawn("/usr/bin/afplay", ["-v", String(volume), sound], {
        stdio: "ignore",
      });
      await finished(player);
      if (!stopping) await sleep(250);
    }
  };
  const payload = formatAlertPayload(rows, s);
  const bin = join(getDataDir(), "bin");
  let dialog: ChildProcess | undefined;
  async function showDialog(native: boolean) {
    const child = native
      ? spawn(join(bin, "alarm-alert"), [], { stdio: "pipe" })
      : spawn(
          "/usr/bin/osascript",
          scriptArgs(alertScript(s), payload.headline, payload.body),
          { stdio: ["ignore", "pipe", "pipe"] },
        );
    dialog = child;
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.resume();
    if (native && child.stdin) {
      // A failed exec can close stdin before the write finishes.
      child.stdin.on("error", () => undefined);
      child.stdin.end(
        JSON.stringify({
          ...payload,
          iconPath: join(bin, "extension-icon.png"),
          snoozeMinutes: s.defaultSnoozeMinutes,
          secondSnoozeMinutes: 2 * s.defaultSnoozeMinutes,
          timeoutSeconds: s.ringDurationSeconds,
        }),
      );
    }
    await finished(child);
    return dialogResult(child.exitCode, output, s);
  }
  const playing = audio();
  let stop!: () => void, refresh!: () => void;
  const stopped = new Promise<null | "refresh">((resolve) => {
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
  const timer = setTimeout(stop, (s.ringDurationSeconds + 5) * 1000);
  try {
    const answer = (async () => {
      let result = await showDialog(true);
      if (result === undefined && !stopping) result = await showDialog(false);
      // Keep ringing until the watchdog expires if neither UI is available.
      return result === undefined ? stopped : result;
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
export function scriptArgs(script: string, ...args: string[]) {
  return ["-e", script, "--", ...args];
}
export function notify(text: string, title = "Alarm") {
  const child = spawn(
    "/usr/bin/osascript",
    scriptArgs(
      "on run argv\ndisplay notification (item 1 of argv) with title (item 2 of argv)\nend run",
      text,
      title,
    ),
    { stdio: "ignore" },
  );
  child.on("error", () => undefined);
  child.unref();
}
export function notifyChanges(
  before: Alarm[],
  after: Alarm[],
  s: AlarmSettings,
  send = notify,
) {
  for (const a of after) {
    const old = before.find((x) => x.id === a.id);
    if (!old || old.triggerToken === a.triggerToken) continue;
    if (a.lastMissedAt && a.lastMissedAt !== old.lastMissedAt)
      send("Missed: " + formatTime24(a), a.title.trim() || "Alarm");
    else if (a.status === "auto_snoozing")
      send(
        "Ringing again at " +
          alarmTime(a) +
          " · " +
          formatSnoozeProgress(
            a.autoSnoozeCount,
            a.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount,
          ).replace("/", " of "),
        a.title.trim() || "Alarm",
      );
  }
}
export function recover(s = readSettings(), send = notify) {
  let before: Alarm[] = [];
  const data = updateStore((rows) => {
    before = rows;
    const lock = readRunnerLock();
    return reconcileAlarms(
      rows,
      s,
      new Date(),
      lock && isRunner(lock) ? lock.sessionId : null,
    );
  });
  notifyChanges(before, data.alarms, s, send);
  return data.alarms;
}
type Play = (
  rows: Alarm[],
  settings: AlarmSettings,
) => Promise<number | null | "refresh">;
export async function runSession(play: Play = ring, send = notify) {
  for (;;) {
    if (!(await playBatch(play, send))) return;
  }
}
async function playBatch(play: Play, send: typeof notify) {
  const s = readSettings(),
    session = randomUUID();
  function claim() {
    return withLock(() => {
      const lock = readRunnerLock();
      if (lock && lock.sessionId !== session && isRunner(lock)) return [];
      const now = new Date();
      let due: Alarm[] = [];
      updateStore((rows) => {
        due = [
          ...rows.filter(
            (a) => a.ringingSessionId === session && a.status === "ringing",
          ),
          ...findDueAlarms(rows, now).map((a) => startRinging(a, session, now)),
        ];
        if (!due.length) return rows;
        clearStopSignal();
        writeRunnerLock({
          pid: process.pid,
          startedAt: now.toISOString(),
          sessionId: session,
          alarmIds: due.map((a) => a.id),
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

    const now = new Date();
    const data = updateStore((rows) =>
      rows.map((a) => {
        if (
          a.ringingSessionId !== session ||
          !claimed.some(
            (x) => x.id === a.id && x.triggerToken === a.triggerToken,
          )
        )
          return a;
        return answer === null
          ? autoSnoozeOrMissAlarm(a, s, now)
          : answer === 0
            ? dismissAlarm(a, now)
            : snoozeAlarm(a, answer, now);
      }),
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
export async function main() {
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
  process.on("SIGUSR1", () => undefined);
  try {
    let rows = recover();
    if (rows.some((a) => a.status === "ringing")) {
      await sleep(5100);
      rows = recover();
    }
    const next = findNextScheduledAlarm(rows);
    if (!next) return;
    const target = Date.parse(next.nextTriggerAt!);
    if (target - Date.now() > 125000) return;
    const batch = scheduled(rows)
      .map((a) => Date.parse(a.nextTriggerAt!))
      .filter((t) => t <= target + 1500);
    await waitUntil(Math.max(...batch));
    recover();
    await runSession();
  } finally {
    syncSchedule({ caller: "runner" });
  }
}
