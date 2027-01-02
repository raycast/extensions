import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getAllSessionsWithInfo, type TmuxSession } from "../utils/sessionUtils";
import { getTerminalCapabilities, openCommandInTerminal } from "../utils/terminalLaunchUtils";
import { shq } from "../utils/shellUtils";

async function readTerminal() {
  try {
    return await getTerminalCapabilities();
  } catch {
    throw new Error("Check your default terminal and reload.");
  }
}

async function loadRecentSessions() {
  const terminal = await readTerminal();
  if (!terminal) return null;

  const sessions = await getAllSessionsWithInfo();
  sessions.sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
  return { terminal, sessions: sessions.slice(0, 12) };
}

async function returnToSession(session: TmuxSession, bundleId: string) {
  const terminal = await readTerminal();
  if (terminal?.bundleId !== bundleId) throw new Error("The default terminal changed. Reload Recent Sessions.");

  const sessions = await getAllSessionsWithInfo();
  const current = sessions.find((item) => item.id === session.id && item.name === session.name);
  if (!current) throw new Error("This session changed or closed. Reload Recent Sessions.");

  if (!terminal.supportsWindow) {
    await launchCommand({ name: "index", type: LaunchType.UserInitiated, context: { sessionId: current.id } });
    return;
  }

  const signal = AbortSignal.timeout(15000);
  try {
    // A new shell can reach a different server that has reused the same numeric session ID.
    const sameServer = shq(`#{==:#{pid},${current.serverPid}}`);
    const attach = shq(`attach-session -t \\${current.sessionId}`);
    const stale = shq('display-message -p "The tmux server changed. Reload Recent Sessions."');
    await openCommandInTerminal("window", `tmux -N if-shell -F ${sameServer} ${attach} ${stale}`, { terminal, signal });
  } catch {
    if (signal.aborted) throw new Error("The terminal timed out. Check for an open window before retrying.");
    throw new Error("Could not open the terminal window. Check your default terminal and its automation permissions.");
  }
}

export default function RecentSessions() {
  const { data, error, isLoading, revalidate } = usePromise(loadRecentSessions);
  const needsSetup = !error && data === null;
  const recent = error ? undefined : data;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {needsSetup && (
            <Action
              title="Change Default Terminal"
              icon={Icon.Terminal}
              onAction={() => launchCommand({ name: "choose_terminal_app", type: LaunchType.UserInitiated })}
            />
          )}
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Could not load sessions" subtitle={error.message} />
      ) : needsSetup ? (
        <Widget.EmptyState title="Choose a terminal" subtitle="Run Change Default Terminal and reload." />
      ) : (
        <Widget.EmptyState title="No tmux sessions" subtitle="Start tmux in your terminal and reload." />
      )}
      {recent?.sessions.map((session) => (
        <Widget.List.Item
          key={session.id}
          id={session.id}
          title={session.name}
          subtitle={session.attached ? "Attached" : "Detached"}
          accessories={[
            {
              icon: Icon.AppWindow,
              text: String(session.windows),
              tooltip: `${session.windows} ${session.windows === 1 ? "window" : "windows"}`,
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title={recent.terminal.supportsWindow ? "Open in New Window" : "Show in Manage Tmux Session"}
                icon={Icon.Terminal}
                onAction={() => returnToSession(session, recent.terminal.bundleId)}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
