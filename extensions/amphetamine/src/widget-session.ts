import { runAppleScript } from "run-applescript";
import { parseDuration } from "./session-time";

export function defaultMinutes(duration: string, customMinutes?: string) {
  if (duration === "indefinite") return 0;
  return parseDuration(duration === "custom" ? (customMinutes ?? "") : duration);
}

// Amphetamine's "session time remaining" returns a special value for sessions without a countdown.
const sessionLabels = {
  0: "Indefinitely",
  [-1]: "Trigger active",
  [-2]: "App or end time",
};

export type ActiveSession =
  | { kind: "timed"; endsAt: number }
  | { kind: "untimed"; code: keyof typeof sessionLabels; label: string };

export type Session = { kind: "idle" } | { kind: "closed" } | ActiveSession;

export function sessionFromResult(result: string): Session {
  if (result === "closed") return { kind: "closed" };
  if (result === "-3") return { kind: "idle" };
  const seconds = Number(result);
  if (result && (seconds === 0 || seconds === -1 || seconds === -2)) {
    return { kind: "untimed", code: seconds, label: sessionLabels[seconds] };
  }
  if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new Error("Unknown Amphetamine session state");
  return { kind: "timed", endsAt: Date.now() + seconds * 1000 };
}

export type Change = { start: number } | { end: ActiveSession };

function changeScript(change: Change) {
  // Starting a new session would replace an existing one. Check again inside the same AppleScript.
  if ("start" in change) {
    const minutes = change.start;
    // Amphetamine 5.3.2 requires displaySleepAllowed when passing a duration.
    return `
      if not (session is active) then
        set allowSleep to display sleep allowed
        start new session with options {duration:${minutes}, interval:${minutes === 0 ? "0" : "minutes"}, displaySleepAllowed:allowSleep}
      end if`;
  }

  // Don't end a different session if the user changed it while this card was visible.
  const session = change.end;
  let expected: string;
  if (session.kind === "timed") {
    const seconds = Math.round((session.endsAt - Date.now()) / 1000);
    expected = `currentSeconds >= ${Math.max(1, seconds - 2)} and currentSeconds <= ${seconds + 2}`;
  } else {
    expected = `currentSeconds = ${session.code}`;
  }
  return `
    set currentSeconds to session time remaining
    if ${expected} then end session`;
}

export async function readSession(change?: Change): Promise<Session> {
  const result = await runAppleScript(
    `
    if not (application id "com.if.Amphetamine" is running) then return "closed"
    tell application id "com.if.Amphetamine"
      ${change ? changeScript(change) : ""}
      return session time remaining
    end tell
  `,
    { signal: AbortSignal.timeout(8000) },
  );
  return sessionFromResult(result);
}
