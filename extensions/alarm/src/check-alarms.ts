import {
  environment,
  LaunchProps,
  LaunchType,
  showHUD,
  updateCommandMetadata,
} from "@raycast/api";
import { showPlatformAlarmHUD } from "./backend/hud";
import { reconcileAndCheckDue, triggerDueAlarms } from "./backend/ring";
import { alarmTime, formatCountdown } from "./core/formatters";
import { scheduled } from "./core/state-machine";
import type { Alarm } from "./core/types";
import { preferences, report } from "./lib/preferences";

export function formatMonitorSubtitle(rows: Alarm[], now = new Date()): string {
  const ringing = rows.filter((a) => a.status === "ringing");
  if (ringing.length > 0) {
    const label = [alarmTime(ringing[0]), ringing[0].title]
      .filter(Boolean)
      .join(" ");
    return ringing.length > 1
      ? `Ringing (${ringing.length}) · ${label}`
      : `Ringing · ${label}`;
  }

  const missedCount = rows.filter((a) => a.lastMissedAt).length;
  const next = scheduled(rows)[0];
  const nextLabel = next
    ? `Next · ${[alarmTime(next), next.title].filter(Boolean).join(" ")}${
        next.nextTriggerAt
          ? ` (${formatCountdown(new Date(next.nextTriggerAt), now)})`
          : ""
      }`
    : "";

  if (missedCount > 0 && nextLabel) {
    return `${missedCount} missed · ${nextLabel}`;
  }
  if (missedCount > 0) {
    return `${missedCount} missed`;
  }
  return nextLabel || "No upcoming alarms";
}

export default async function Command({ launchType }: LaunchProps) {
  try {
    const settings = preferences();
    const initial = reconcileAndCheckDue(settings);
    let triggered = false;
    if (initial.due.length > 0) {
      triggered = true;
      await triggerDueAlarms(settings, showPlatformAlarmHUD, {
        assetsPath: environment.assetsPath,
        onClaim: (rows) => {
          void updateCommandMetadata({
            subtitle: formatMonitorSubtitle(rows),
          }).catch(() => undefined);
        },
      });
    }
    const after = triggered ? reconcileAndCheckDue(settings) : initial;
    const subtitle = formatMonitorSubtitle(after.rows);
    await updateCommandMetadata({ subtitle }).catch(() => undefined);
    if (launchType === LaunchType.UserInitiated && !triggered) {
      await showHUD(`Alarm Monitor active · ${subtitle}`);
    }
  } catch (error) {
    if (launchType === LaunchType.UserInitiated) {
      await report(error, "Could Not Check Alarms");
    }
  }
}
