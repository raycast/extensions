import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { runAppleScript } from "@raycast/utils";
import {
  alarmTime,
  formatAlertPayload,
  formatSnoozeProgress,
  formatTime24,
} from "../core/formatters";
import { resolveSoundPath } from "../core/sounds";
import { notifyWindows, spawnWindowsSoundPreview } from "./windows-hud";
import {
  autoSnoozeOrMissAlarm,
  dismissAlarm,
  findDueAlarms,
  reconcileAlarms,
  snoozeAlarm,
  startRinging,
} from "../core/state-machine";
import {
  clearRunnerLock,
  getDataDir,
  readRunnerLock,
  updateStore,
  writeRunnerLock,
} from "../core/store";
import type { Alarm, AlarmSettings, RunnerLock } from "../core/types";

const NOTIFY_SCRIPT =
  "on run argv\ndisplay notification (item 1 of argv) with title (item 2 of argv)\nend run";
export function notify(text: string, title = "Alarm") {
  if (process.platform === "win32") {
    notifyWindows(text, title);
    return;
  }
  void runAppleScript(NOTIFY_SCRIPT, [text, title]).catch(() => undefined);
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

function isLive(lock: RunnerLock, rows: Alarm[], now: Date) {
  // A reused Raycast host PID is not proof that the old command is still running.
  const startedAt = Date.parse(lock.startedAt);
  const maxAge = (lock.timeoutSeconds ?? 90) * 1000 + 15000;
  if (
    !Number.isFinite(startedAt) ||
    +now - startedAt >= maxAge ||
    !Number.isSafeInteger(lock.pid) ||
    lock.pid <= 1 ||
    !rows.some(
      (a) => a.status === "ringing" && a.ringingSessionId === lock.sessionId,
    )
  )
    return false;
  try {
    process.kill(lock.pid, 0); // Existence check only. No signal is sent.
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function check(
  settings: AlarmSettings,
  now: Date | undefined,
  send: typeof notify,
  sessionId?: string,
) {
  let before: Alarm[] = [],
    due: Alarm[] = [];
  // updateStore holds the cross-command store lock throughout reconciliation and claim.
  const { alarms: rows } = updateStore((current) => {
    const at = now ?? new Date();
    before = current;
    const lock = readRunnerLock();
    const live = lock && isLive(lock, current, at) ? lock.sessionId : null;
    if (lock && !live) clearRunnerLock();
    const reconciled = reconcileAlarms(current, settings, at, live);
    if (live) return reconciled;
    due = findDueAlarms(reconciled, at);
    if (!sessionId || !due.length) return reconciled;
    due = due.map((a) => startRinging(a, sessionId, at));
    writeRunnerLock({
      sessionId,
      pid: process.pid,
      startedAt: at.toISOString(),
      timeoutSeconds: settings.ringDurationSeconds,
      alarmIds: due.map((a) => a.id),
    });
    const claimed = new Map(due.map((a) => [a.id, a]));
    return reconciled.map((a) => claimed.get(a.id) ?? a);
  });
  notifyChanges(before, rows, settings, send);
  return { rows, due };
}

export function reconcileAndCheckDue(
  settings: AlarmSettings,
  now?: Date,
  send = notify,
) {
  return check(settings, now, send);
}

type Result =
  | { action: "external" | "timeout" | "dismiss" }
  | { action: "snooze"; minutes: number };
function parseResponse(raw: string, snooze: number): Result {
  const result = JSON.parse(raw);
  if (
    ["external", "timeout", "dismiss"].includes(result?.action) ||
    (result?.action === "snooze" &&
      [snooze, 2 * snooze].includes(result.minutes))
  )
    return result;
  throw Error("Invalid response from Alarm HUD");
}

export type ShowHUD = (payloadJson: string) => Promise<string>;
type Options = {
  assetsPath?: string;
  send?: typeof notify;
  onClaim?: (rows: Alarm[]) => void;
};
export async function triggerDueAlarms(
  settings: AlarmSettings,
  showHud: ShowHUD,
  { assetsPath = "", send = notify, onClaim }: Options = {},
) {
  for (;;) {
    const sessionId = randomUUID();
    const { rows, due } = check(settings, undefined, send, sessionId);
    if (!due.length) return;
    let result: Result = { action: "timeout" };
    try {
      onClaim?.(rows);
      const first = due[0],
        snooze = settings.defaultSnoozeMinutes;
      const payload = {
        ...formatAlertPayload(due, settings),
        snoozeMinutes: snooze,
        secondSnoozeMinutes: snooze * 2,
        timeoutSeconds: settings.ringDurationSeconds,
        iconPath: join(assetsPath, "extension-icon.png"),
        soundPath: resolveSoundPath(first.sound ?? settings.defaultSound),
        targetVolume: first.volume ?? settings.soundVolume,
        autoSnoozeCount: first.autoSnoozeCount,
        stateFilePath: join(getDataDir(), "alarms.json"),
        sessionId,
      };
      result = parseResponse(await showHud(JSON.stringify(payload)), snooze);
    } finally {
      // A failed HUD follows the timeout policy. Only the still-owned occurrences can change.
      let before: Alarm[] = [];
      const data = updateStore((current) => {
        const now = new Date();
        if (readRunnerLock()?.sessionId !== sessionId) return current;
        clearRunnerLock();
        if (result.action === "external") return current;
        before = current;
        return current.map((a) => {
          if (
            a.status !== "ringing" ||
            a.ringingSessionId !== sessionId ||
            !due.some((x) => x.id === a.id && x.triggerToken === a.triggerToken)
          )
            return a;
          if (result.action === "dismiss") return dismissAlarm(a, now);
          if (result.action === "snooze")
            return snoozeAlarm(a, result.minutes, now);
          return autoSnoozeOrMissAlarm(a, settings, now);
        });
      });
      notifyChanges(before, data.alarms, settings, send);
    }
  }
}
let preview: ChildProcess | null = null;
export function stopSoundPreview() {
  preview?.kill();
  preview = null;
}
export function previewSound(sound: string, volume: number) {
  stopSoundPreview();

  const soundPath = resolveSoundPath(sound);
  const child =
    process.platform === "win32"
      ? spawnWindowsSoundPreview(soundPath, volume)
      : spawn("/usr/bin/afplay", ["-v", String(volume), "-t", "4", soundPath], {
          stdio: "ignore",
        });
  preview = child;
  const clear = () => {
    if (preview === child) preview = null;
  };
  child.once("error", clear);
  child.once("exit", clear);
}
