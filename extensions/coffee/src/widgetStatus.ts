import { calendarEnd } from "./caffeination";
import { CaffeinationState, deviceName } from "./utils";

export interface WidgetStatus {
  title: string;
  subtitle: string;
  /** When a session with a time limit ends, in milliseconds since the epoch. */
  endsAt?: number;
  /** When a session without a time limit started, in milliseconds since the epoch. */
  startedAt?: number;
  /** The full length of a session with a time limit, in milliseconds. */
  duration?: number;
}

function sessionEnd(state: CaffeinationState): number | undefined {
  const reason = state.reason;
  const end = reason?.kind === "for" ? Date.parse(reason.endsAt) : calendarEnd(reason);
  if (end !== undefined && Number.isFinite(end)) return end;
  // Sessions saved without their end, such as an older version's, still have their timeout.
  if (state.totalSeconds === null || state.startTime === null) return undefined;
  return state.startTime + state.totalSeconds * 1000;
}

// The card is saved and shown again later, so it names the end time rather than the time left.
function endLabel(end: number, now: number): string {
  const target = new Date(end);
  const time = target.toLocaleTimeString([], { timeStyle: "short" });
  const sameDay = target.toDateString() === new Date(now).toDateString();
  return sameDay ? time : `${target.toLocaleDateString([], { weekday: "short" })} ${time}`;
}

/** What the Caffeination Status widget shows. `state` is undefined until the first scan lands. */
export function describeWidgetStatus(
  state: CaffeinationState | undefined,
  hasError: boolean,
  now: number = Date.now(),
): WidgetStatus {
  if (hasError) return { title: "Status Unavailable", subtitle: "Couldn't check caffeination" };
  if (!state) return { title: "Caffeination Status", subtitle: "Checking…" };

  const external = state.externalCount ?? 0;
  if (state.isManaged) {
    const title = "Caffeinated";
    const suffix = external > 0 ? ` · ${external} external` : "";
    const end = state.reason?.kind === "while" ? undefined : sessionEnd(state);
    if (end !== undefined) {
      return {
        title,
        subtitle: `Until ${endLabel(end, now)}${suffix}`,
        endsAt: end,
        ...(state.totalSeconds !== null && { duration: state.totalSeconds * 1000 }),
      };
    }
    const period = state.reason?.kind === "while" ? `While ${state.reason.appName} is running` : "Indefinitely";
    return { title, subtitle: `${period}${suffix}`, ...(state.startTime !== null && { startedAt: state.startTime }) };
  }

  if (external > 0) {
    const title = "External Caffeination";
    if (!state.legacySession)
      return { title, subtitle: `${external} other ${external === 1 ? "process" : "processes"}` };
    // The session an earlier version of Coffee likely started is one of the counted processes.
    const others = external - 1;
    return { title, subtitle: others > 0 ? `Started before update · ${others} external` : "Started before update" };
  }

  return { title: "Decaffeinated", subtitle: `Your ${deviceName()} can sleep` };
}
