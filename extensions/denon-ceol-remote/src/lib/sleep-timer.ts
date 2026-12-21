import type { DenonSleepTimerValue } from "./format";
import type { ControlPreferences } from "./preferences";

export function timerKey({ host, port }: ControlPreferences) {
  return `sleep-timer:${host.toLowerCase()}:${port}`;
}

export function timerDeadline(minutes: DenonSleepTimerValue, now = Date.now()) {
  return minutes === "off" ? 0 : now + Number(minutes) * 60000;
}

export function remainingMinutes(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 60000));
}
