import { Detail, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { getBalance } from "./balance";
import { clockOut } from "./tracking";
import { getAccount, getWorkCalendar, getSessions } from "./storage";
import {
  getDaySummary,
  getDayTarget,
  formatDelta,
  formatTime,
  getActiveSession,
  getWorkAndBreak,
  msToClock,
} from "./utils";

export default function Command() {
  const { data: sessions, isLoading, error, revalidate } = usePromise(getSessions);
  const [summary, setSummary] = useState<string>();
  const active = !summary && sessions ? getActiveSession(sessions) : undefined;

  const endSession = async () => {
    if (!active) return;
    let result: Awaited<ReturnType<typeof clockOut>>;
    try {
      result = await clockOut(active.id);
    } catch (error) {
      await showFailureToast(error, { title: "Could not clock out" });
      await revalidate();
      return;
    }
    const { sessions, activeSession, now } = result;
    const endIso = now.toISOString();
    const totals = getWorkAndBreak(activeSession, endIso);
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
    summary ??
    (isLoading
      ? "Loading…"
      : error
        ? "Could not load sessions"
        : active
          ? `## Active Session\n\nStarted: ${formatTime(active.start)}`
          : "No active session.");

  return (
    <Detail
      isLoading={isLoading}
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
