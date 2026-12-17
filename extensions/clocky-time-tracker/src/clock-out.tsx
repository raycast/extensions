import { Detail, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { getBalance } from "./balance";
import { finishWork } from "./tracking";
import { getAccount, getWorkCalendar, getSessions } from "./storage";
import {
  getDaySummary,
  getDayTarget,
  formatDelta,
  formatTime,
  getActiveSession,
  getWorkAndBreak,
  isoNow,
  msToClock,
} from "./utils";
import { Session } from "./types";

export default function Command() {
  const [active, setActive] = useState<Session | null>(null);
  const [summary, setSummary] = useState<string>();

  useEffect(() => {
    (async () => {
      const sessions = await getSessions();
      setActive(getActiveSession(sessions) ?? null);
    })();
  }, []);

  const endSession = async () => {
    const sessions = await getSessions();
    const activeSession = getActiveSession(sessions);
    if (!activeSession || activeSession.id !== active?.id) {
      await showToast(Toast.Style.Failure, "Active session changed");
      return;
    }
    const endIso = isoNow();
    await finishWork(sessions, activeSession, new Date(endIso));
    const totals = getWorkAndBreak(activeSession, endIso);
    setActive(null);
    const now = new Date(endIso);
    const sessionSummary = `## Session\n\nElapsed ${msToClock(totals.totalWork)} · Breaks ${msToClock(totals.breaks)} · Net ${msToClock(totals.net)}`;
    try {
      const [calendar, account] = await Promise.all([getWorkCalendar(), getAccount()]);
      const { net } = getDaySummary(sessions, now, endIso).totals;
      const { targetMs } = getDayTarget(now, calendar);
      const overtime = account && getBalance(sessions, calendar, account, now);
      setSummary(
        [
          sessionSummary,
          "## Today",
          `Net ${msToClock(net)} · Target ${msToClock(targetMs)} · Delta ${formatDelta(net - targetMs)}`,
          ...(overtime ? [`Overtime if done today **${formatDelta(overtime.ifDoneToday)}**`] : []),
        ].join("\n\n"),
      );
    } catch {
      setSummary(sessionSummary + "\n\nClocked out. Could not load the daily target or overtime balance.");
    }
    await showToast(Toast.Style.Success, "Clocked out");
  };

  const summaryMarkdown =
    summary ?? (active ? `## Active Session\n\nStarted: ${formatTime(active.start)}` : "No active session.");

  return (
    <Detail
      markdown={`# Clock Out

End the active work session and show a summary.\n\n${summaryMarkdown}`}
      actions={
        active ? (
          <ActionPanel>
            <Action title="End Session" onAction={endSession} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
