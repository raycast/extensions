import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useState } from "react";

import { historyNotice } from "./api/parse";
import { fetchProfile, fetchReport } from "./api/promethee";
import type { Profile, Report } from "./api/types";
import { ErrorList, DisconnectAction } from "./components/feedback";
import { addCalendarDays, formatClock, formatTimestamp, startOfZonedDay, todayIso } from "./lib/dates";
import {
  formatCount,
  formatDuration,
  isActiveSession,
  sessionElapsed,
  sessionStateLabel,
  streakLabel,
} from "./lib/format";
import { openPromethee } from "./lib/open-promethee";
import { useAsyncData } from "./lib/use-async";
import { AddSessionNoteForm } from "./add-session-note";

interface FocusSnapshot {
  profile: Profile;
  report: Report;
}

export default function Command() {
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`focus:${nonce}`, loadFocus);
  if (state.isLoading && !state.data) return <Detail isLoading navigationTitle="Focus Status" markdown="" />;
  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;

  const profile = state.data?.profile;
  const report = state.data?.report;
  const session = isActiveSession(profile?.session) ? profile.session : undefined;
  const notice = historyNotice(
    {
      windowStartMs: report?.history.windowStartMs ?? profile?.history.windowStartMs,
      lockedBeforeWindow: Boolean(profile?.history.lockedBeforeWindow || report?.history.lockedBeforeWindow),
    },
    (ms) => formatTimestamp(ms, profile?.timezone)
  );
  const elapsed = session ? sessionElapsed(session) : undefined;

  const lines = [
    notice ? `> ${notice}` : "",
    "## Current Session",
    session
      ? [
          `**${session.taskText || "Focus session"}**`,
          session.startedAtMs ? `Started ${formatClock(session.startedAtMs, profile?.timezone)}` : undefined,
          elapsed != null ? formatDuration(elapsed) : undefined,
          sessionStateLabel(session),
        ]
          .filter(Boolean)
          .join(" · ")
      : "No focus session running",
    "",
    "## Today",
    `Focus time: ${formatDuration(profile?.today.focusSeconds)}`,
    formatCount(profile?.today.sessions, "session"),
    formatCount(profile?.today.completedTasks, "completed task"),
    "Today counts ended sessions only.",
    "",
    "## Profile",
    [profile?.displayName, profile?.handle ? `@${profile.handle.replace(/^@/, "")}` : undefined]
      .filter(Boolean)
      .join(" "),
    profile?.level != null ? `Level ${profile.level}` : undefined,
    profile?.totalXp != null ? `${profile.totalXp} XP` : undefined,
    `Current streak: ${streakLabel(profile?.currentStreak)}`,
    `Best streak: ${streakLabel(profile?.bestStreak)}`,
    "",
    "## Last 7 Days",
    ...(report?.groups.length
      ? report.groups.map(
          (group) =>
            `- ${group.label}: ${formatDuration(group.focusSeconds)} · ${formatCount(group.sessions, "session")}`
        )
      : ["No ended sessions in the last 7 days."]),
  ].filter((line) => line !== undefined);

  return (
    <Detail
      isLoading={state.isLoading}
      navigationTitle="Focus Status"
      markdown={lines.join("\n")}
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setNonce((value) => value + 1)} />
          {session?.id ? (
            <Action.Push
              title="Add Session Note"
              icon={Icon.Pencil}
              target={<AddSessionNoteForm embedded sessionId={session.id} />}
            />
          ) : null}
          <Action title="Open Promethee" icon={Icon.AppWindow} onAction={() => openPromethee(session?.taskText)} />
          <DisconnectAction onDone={() => setNonce((value) => value + 1)} />
        </ActionPanel>
      }
    />
  );
}

async function loadFocus(): Promise<FocusSnapshot> {
  const profile = await fetchProfile();
  const timezone = profile.timezone;
  const today = todayIso(timezone);
  const from = startOfZonedDay(addCalendarDays(today, -6), timezone ?? "UTC");
  const report = await fetchReport(from, Date.now());
  return { profile, report };
}
