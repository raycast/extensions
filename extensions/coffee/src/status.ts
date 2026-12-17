import {
  getPreferenceValues,
  launchCommand,
  LaunchType,
  LocalStorage,
  showHUD,
  updateCommandMetadata,
} from "@raycast/api";
import { execFileSync } from "node:child_process";
import {
  Schedule,
  startCaffeinate,
  getSchedule,
  parseSchedule,
  schedulesEqual,
  stopCaffeinateIfMatches,
  isCoffeeRunning,
  getCaffeinationState,
  formatDuration,
  deviceName,
  stopCaffeinateForBatteryLimit,
  Updates,
} from "./utils";
import { batteryStoppedMessage, getBatteryBlock, readPowerStatus } from "./battery";
import { withMacSessionLock } from "./caffeination";

const AUTO_CAFFEINATE_PID_KEY = "autoCaffeinateRaycastPid";
const SCHEDULE_MONITOR_LAST_RUN_KEY = "scheduleMonitorLastRun";
const SCHEDULE_MONITOR_STALE_AFTER_MS = 2 * 60 * 1000;
const POWER_SOURCE_KEY = "powerSource";

/** Opens the status command once so Raycast activates its recurring background refresh. */
export async function activateScheduleMonitor(returnToSchedule = false): Promise<boolean> {
  try {
    await launchCommand({
      name: "status",
      type: LaunchType.UserInitiated,
      context: { returnToSchedule },
    });
    return true;
  } catch (error) {
    console.error("Failed to launch the caffeination schedule monitor:", error);
    return false;
  }
}

export async function isScheduleMonitorActivated(): Promise<boolean> {
  const lastRun = await LocalStorage.getItem<number>(SCHEDULE_MONITOR_LAST_RUN_KEY);
  return typeof lastRun === "number" && Date.now() - lastRun <= SCHEDULE_MONITOR_STALE_AFTER_MS;
}

/**
 * Returns a session identifier for the currently-running Raycast instance.
 *
 * macOS: uses `lsappinfo` to query Raycast's start time via LaunchServices using
 * the bundle ID — immune to process-table visibility restrictions that cause
 * `pgrep` to return nothing from within the extension context.
 *
 * Windows: queries the Raycast.exe PID via `tasklist` — stable across the session
 * regardless of which process spawns the extension command.
 *
 * Fallback: `process.ppid` (the Raycast Helper PID) which is stable within a
 * session in production builds, though it may vary across commands in dev mode.
 */
function getRaycastSessionId(): string {
  if (process.platform === "win32") {
    try {
      const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq Raycast.exe", "/FO", "CSV", "/NH"], {
        encoding: "utf8",
      }).trim();

      // CSV output: "Raycast.exe","12345","Console","1","12,452 K"
      const pidMatch = out.match(/"Raycast\.exe","(\d+)"/);
      if (pidMatch?.[1]) {
        return `pid:${pidMatch[1]}`;
      }
    } catch {
      // tasklist failed or Raycast not running — fall through.
    }
  } else {
    try {
      const out = execFileSync("/usr/bin/lsappinfo", ["info", "-app", "com.raycast.macos"], {
        encoding: "utf8",
      }).trim();

      const pidMatch = out.match(/pid\s*=\s*(\d+)/);
      if (pidMatch?.[1]) {
        return `pid:${pidMatch[1]}`;
      }

      const dateMatch = out.match(/\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2}/);
      if (dateMatch?.[0]) {
        return `launch:${dateMatch[0]}`;
      }
    } catch {
      // lsappinfo unavailable or Raycast not registered yet — fall through.
    }
  }

  // Fallback: parent PID (stable in production on both platforms; may vary in dev).
  return `ppid:${process.ppid}`;
}

async function isStillStored(schedule: Schedule): Promise<boolean> {
  const stored = parseSchedule(await LocalStorage.getItem(schedule.day));
  // Other checks save IsRunning too; only a change to the schedule itself counts.
  return schedulesEqual(stored && { ...stored, IsRunning: schedule.IsRunning }, schedule);
}

async function handleScheduledCaffeinate(schedule: Schedule): Promise<boolean> {
  if (!schedule || Object.keys(schedule).length === 0) {
    return false;
  }

  const currentDate = new Date();
  const [startHour, startMinute] = schedule.from.split(":").map(Number);
  const [endHour, endMinute] = schedule.to.split(":").map(Number);
  const currentHour = currentDate.getHours();
  const currentMinute = currentDate.getMinutes();

  const isWithinSchedule =
    (currentHour > startHour || (currentHour === startHour && currentMinute >= startMinute)) &&
    (currentHour < endHour || (currentHour === endHour && currentMinute < endMinute));

  const state = await getCaffeinationState();

  // Change isRunning to false when the schedule has finished its run
  if (isWithinSchedule === false && schedule.IsRunning === true) {
    const reason = state.reason;
    if (
      state.sessionId &&
      reason?.kind === "schedule" &&
      reason.day === schedule.day &&
      // A session with other times may be a newer version's, so stop it only if the schedule is unchanged.
      ((reason.from === schedule.from && reason.to === schedule.to) || (await isStillStored(schedule)))
    ) {
      await stopCaffeinateIfMatches({ menubar: true, status: false }, state.sessionId);
    }
    // LocalStorage has no compare-and-set; re-reading narrows, but can't close, the window for losing an edit.
    if (await isStillStored(schedule)) {
      schedule.IsRunning = false;
      await LocalStorage.setItem(schedule.day, JSON.stringify(schedule));
    }
    return false;
  }

  // If the current time is within scheduled time, start caffeination
  if (isWithinSchedule === true && (!schedule.IsRunning || !state.isManaged)) {
    const endTime = new Date(currentDate);
    endTime.setHours(endHour, endMinute, 0, 0);
    const remainingSeconds = Math.ceil((endTime.getTime() - currentDate.getTime()) / 1000);

    // Reading the state can take seconds; don't replace a session for a schedule changed or deleted meanwhile.
    if (!(await isStillStored(schedule))) return false;
    const { sessionId, batteryRefusal } = await startCaffeinate(
      { menubar: true, status: true },
      undefined,
      `-t ${remainingSeconds}`,
      { kind: "schedule", day: schedule.day, from: schedule.from, to: schedule.to, endsAt: endTime.toISOString() },
      { automatic: true },
    );
    // Below the Battery Limit the schedule waits, and a later check starts it.
    if (batteryRefusal) return false;
    // A delete or edit made during the start didn't see this session running, so it didn't stop it.
    if (!(await isStillStored(schedule))) {
      if (sessionId) await stopCaffeinateIfMatches({ menubar: true, status: true }, sessionId);
      return false;
    }
    schedule.IsRunning = true;
    await LocalStorage.setItem(schedule.day, JSON.stringify(schedule));
    return true;
  }

  return isWithinSchedule && state.isManaged;
}

// Function to check and handle schedule
export async function checkSchedule() {
  const schedule = await getSchedule();

  if (schedule === undefined) return false;

  if (!schedule.IsManuallyDecafed) {
    const isScheduled = await handleScheduledCaffeinate(schedule);
    return isScheduled;
  }

  return false;
}

/**
 * Starts caffeination (indefinitely) once per Raycast session when the
 * "Start caffeination when Raycast starts" preference is enabled and the
 * Coffee has no active session and is not covered by a schedule. Returns true when
 * caffeination was started, here or by another command since the check.
 *
 * Session detection is keyed off the Raycast launch time stored in
 * LocalStorage. The session ID changes only when Raycast actually relaunches, so
 * sleep/wake cycles (where background intervals simply don't fire but the ID
 * stays the same) cannot trigger a spurious auto-caffeinate.
 */
export async function maybeAutoCaffeinate(isScheduled?: boolean): Promise<boolean> {
  const currentSessionId = getRaycastSessionId();
  const storedSessionId = await LocalStorage.getItem<string>(AUTO_CAFFEINATE_PID_KEY);

  // Always refresh the stored session ID so it reflects the running Raycast process.
  // This must happen before the early returns so that after a manual decaf the
  // marker stays current and won't look like a new session on the next tick.
  await LocalStorage.setItem(AUTO_CAFFEINATE_PID_KEY, currentSessionId);

  if (!getPreferenceValues<Preferences>().startCaffeinateOnLaunch) return false;
  if (await isCoffeeRunning()) return false;

  const scheduled = isScheduled ?? (await checkSchedule());
  if (scheduled) return false;

  // A different (or absent) session ID means Raycast relaunched — treat as new session.
  // Sleep/wake does not change the session ID, so it cannot trigger a false positive.
  if (currentSessionId === storedSessionId) return false;

  const { batteryRefusal } = await startCaffeinate(
    { menubar: true, status: true },
    `Auto-caffeinating your ${deviceName()}`,
    undefined,
    undefined,
    { automatic: true, onlyIfStopped: true },
  );
  // A start refused below the Battery Limit isn't retried until Raycast relaunches.
  return !batteryRefusal;
}

/** Ends Coffee's session while the Battery Limit applies. */
export async function checkBatteryLimit(updates: Updates): Promise<void> {
  const limit = await getBatteryBlock();
  if (limit === undefined) return;
  const state = await getCaffeinationState();
  // Only the command that stopped the session says so, when two check at once.
  if (await stopCaffeinateForBatteryLimit(updates, state)) await showHUD(batteryStoppedMessage(limit));
}

/**
 * Starts caffeination (indefinitely) when the power adapter was connected since the last check, the
 * "Start caffeination when power adapter is connected" preference is enabled, and Coffee has no
 * active session and is not covered by a schedule. Returns true when caffeination was started, here
 * or by another command since the check.
 */
export async function checkPowerConnected(isScheduled?: boolean): Promise<boolean> {
  if (process.platform === "win32") return false;
  if (!getPreferenceValues<Preferences>().startOnPowerConnected) {
    // A source kept while this is off could look like a change once it's turned on again.
    if ((await LocalStorage.getItem(POWER_SOURCE_KEY)) !== undefined) await LocalStorage.removeItem(POWER_SOURCE_KEY);
    return false;
  }
  if (!(await claimPowerConnected())) return false;
  if (await isCoffeeRunning()) return false;
  const scheduled = isScheduled ?? (await checkSchedule());
  if (scheduled) return false;
  const { batteryRefusal } = await startCaffeinate(
    { menubar: true, status: true },
    "Coffee started: power adapter connected",
    undefined,
    undefined,
    { onlyIfStopped: true },
  );
  return !batteryRefusal;
}

/**
 * Whether the power adapter was connected since the last check. The power source is stored under the
 * session lock, so only one command claims each change, and with the Raycast session, so the first
 * check after Raycast starts never counts as one.
 */
async function claimPowerConnected(): Promise<boolean> {
  let onPower: boolean;
  try {
    onPower = (await readPowerStatus()).onPower;
  } catch (error) {
    console.error("Cannot read the power source:", error);
    return false;
  }
  const current = { source: onPower ? "power" : "battery", raycast: getRaycastSessionId() };
  return withMacSessionLock(async () => {
    const previous = parseStoredPowerSource(await LocalStorage.getItem(POWER_SOURCE_KEY));
    await LocalStorage.setItem(POWER_SOURCE_KEY, JSON.stringify(current));
    return previous?.raycast === current.raycast && previous.source === "battery" && current.source === "power";
  });
}

function parseStoredPowerSource(value: unknown): { source: string; raycast: string } | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (typeof parsed.source !== "string" || typeof parsed.raycast !== "string") return undefined;
    return { source: parsed.source, raycast: parsed.raycast };
  } catch {
    return undefined;
  }
}

export default async function Command(props: {
  launchContext?: { returnToSchedule?: boolean; skipScheduleMonitorHeartbeat?: boolean };
}) {
  if (!props.launchContext?.skipScheduleMonitorHeartbeat) {
    await LocalStorage.setItem(SCHEDULE_MONITOR_LAST_RUN_KEY, Date.now());
  }

  let subtitle = "✖ Coffee inactive";
  try {
    await checkBatteryLimit({ menubar: true, status: false }).catch((error) =>
      console.error("Cannot apply the Battery Limit:", error),
    );
    const isScheduled = await checkSchedule();
    await maybeAutoCaffeinate(isScheduled);
    await checkPowerConnected(isScheduled).catch((error) =>
      console.error("Cannot start caffeination on power:", error),
    );
    const state = await getCaffeinationState();
    if (state.isManaged) {
      subtitle = "✓ Caffeinated by Coffee";
      const reason = state.reason;
      if (reason?.kind === "while") {
        subtitle = `✓ Caffeinated (while ${reason.appName} is running)`;
      } else if (reason?.kind === "for") {
        const endsAt = new Date(reason.endsAt);
        const remainingSeconds = Math.floor((endsAt.getTime() - Date.now()) / 1000);
        if (!Number.isNaN(endsAt.getTime()) && remainingSeconds > 0) {
          subtitle = `✓ Caffeinated (${formatDuration(remainingSeconds)} left)`;
        }
      } else if (reason?.kind === "until") {
        const until = new Date(reason.until);
        if (!Number.isNaN(until.getTime()) && until.getTime() > Date.now()) {
          const time = until.toLocaleTimeString([], { timeStyle: "short" });
          const sameDay = until.toDateString() === new Date().toDateString();
          const label = sameDay ? time : `${until.toLocaleDateString([], { weekday: "short" })} ${time}`;
          subtitle = `✓ Caffeinated (until ${label})`;
        }
      } else if (reason?.kind === "schedule") {
        subtitle = `✓ Caffeinated (schedule: ${pluralDay(reason.day)} from ${reason.from} to ${reason.to})`;
      }
    }
    if (state.externalCount) {
      const external = `External caffeination (${state.externalCount} ${state.externalCount === 1 ? "process" : "processes"})`;
      subtitle = state.isManaged ? `${subtitle} · ${external}` : `✓ ${external}`;
    }
  } catch (error) {
    console.error("Cannot determine caffeination status:", error);
    subtitle = "Caffeination status unavailable";
  }

  await updateCommandMetadata({ subtitle });

  if (props.launchContext?.returnToSchedule) {
    await launchCommand({ name: "addSchedule", type: LaunchType.UserInitiated });
  }
}

function pluralDay(day: string): string {
  const name = day.charAt(0).toUpperCase() + day.slice(1).toLowerCase();
  return name.endsWith("s") ? name : `${name}s`;
}
