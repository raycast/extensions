import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences, Widget } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";

import {
  defaultWorkingDirectory,
  FxSession,
  FxSessionsResponse,
  getFxPreferences,
  isFxNotInstalled,
  launchInTerminal,
  parseSessions,
  runFxJson,
  workspaceName,
} from "../lib/fx";

const MAX_SESSIONS = 12;

async function loadSessions() {
  const { fxPath, defaultWorkspace } = getFxPreferences();
  const response = parseSessions(
    await runFxJson<FxSessionsResponse>(fxPath, ["sessions", "--all", "--json", "--limit", String(MAX_SESSIONS)], {
      cwd: defaultWorkingDirectory(defaultWorkspace),
    }),
  );
  return response.sessions;
}

async function resumeSession(session: FxSession) {
  try {
    await launchInTerminal(getFxPreferences().fxPath, ["resume", "--id", session.id], session.workspace_root);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Resume Session" });
  }
}

function relativeTime(timestamp: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function RecentSessions() {
  const { data, error, isLoading, revalidate } = useCachedPromise(loadSessions);
  const failed = Boolean(error) && !data;
  const searchSessions = (
    <Action
      title="Search Sessions"
      icon={Icon.MagnifyingGlass}
      onAction={() => launchCommand({ name: "search-sessions", type: LaunchType.UserInitiated })}
    />
  );

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {searchSessions}
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {data?.slice(0, MAX_SESSIONS).map((session) => (
        <Widget.List.Item
          key={session.id}
          id={session.id}
          title={session.title || "Untitled Session"}
          subtitle={workspaceName(session.workspace_root)}
          icon={Icon.Message}
          accessories={[
            { text: relativeTime(session.updated_at_ms), tooltip: new Date(session.updated_at_ms).toLocaleString() },
          ]}
          actions={
            <ActionPanel>
              <Action title="Resume Session" icon={Icon.Terminal} onAction={() => resumeSession(session)} />
              {searchSessions}
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={failed ? (isFxNotInstalled(error) ? "fx Not Found" : "Could Not Load Sessions") : "No Sessions"}
        subtitle={
          failed
            ? isFxNotInstalled(error)
              ? "Set the fx executable path in the extension preferences"
              : error?.message
            : "Start an fx session to see it here"
        }
      />
    </Widget.List>
  );
}
