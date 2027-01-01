import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { ReactNode, useEffect, useState } from "react";
import { SessionActionSections, SessionDetail } from "./components/session";
import { isActive, isExternalSession, isRunning, isSessionId, pruneLogs, YabSession } from "./lib/agent";
import { formatDuration, openCommand, sessionAppearance, sessionTitle, useSessionList } from "./lib/ui";
import { errorMessage } from "./lib/yab";

type Scope = "tasks" | "all";

export default function Command(props: LaunchProps<{ launchContext: { sessionId?: string } }>) {
  const sessionId = props.launchContext?.sessionId;
  // The menu bar opens this command on one session. A link can do the same with any text, so
  // anything that isn't shaped like a session id shows the list instead.
  return isSessionId(sessionId) ? <SessionDetail sessionId={sessionId} isRoot /> : <SessionList />;
}

function SessionList() {
  const [scope, setScope] = useState<Scope>("tasks");
  const isShown = (session: YabSession) => scope === "all" || !isExternalSession(session);
  // Quick while something is happening, slow otherwise, so new tasks still appear.
  const {
    sessions: data,
    isLoading,
    error,
    revalidate,
  } = useSessionList((all) => ((all ?? []).some((session) => isShown(session) && isActive(session)) ? 2000 : 10_000));

  useEffect(() => pruneLogs(), []);

  const sessions = (data ?? []).filter(isShown);
  const needsYou = sessions.filter((session) => session.waiting);
  const running = sessions.filter((session) => isRunning(session) && !session.waiting);
  const recent = sessions.filter((session) => !isActive(session));

  const newTask = (
    <Action
      title="Run Agent Task…"
      icon={Icon.Play}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => openCommand("run-task")}
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search sessions by task or agent"
      searchBarAccessory={
        <List.Dropdown tooltip="Sessions to Show" storeValue onChange={(value) => setScope(value as Scope)}>
          <List.Dropdown.Item value="tasks" title="Agent Tasks" />
          <List.Dropdown.Item value="all" title="All Sessions" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Stars}
        title={error ? "Couldn't Read Yab's Sessions" : "No Agent Tasks Yet"}
        description={
          error ? errorMessage(error) : "Tasks appear here while Yab is open. Sessions are cleared when Yab restarts."
        }
        actions={
          <ActionPanel>
            {newTask}
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
      <SessionSection title="Needs You" sessions={needsYou} onChanged={revalidate} extraAction={newTask} />
      <SessionSection title="Running" sessions={running} onChanged={revalidate} extraAction={newTask} />
      <SessionSection title="Recent" sessions={recent} onChanged={revalidate} extraAction={newTask} />
    </List>
  );
}

interface SessionSectionProps {
  title: string;
  sessions: YabSession[];
  onChanged: () => void;
  extraAction: ReactNode;
}

function SessionSection({ title, sessions, onChanged, extraAction }: SessionSectionProps) {
  if (!sessions.length) return null;
  return (
    <List.Section title={title} subtitle={String(sessions.length)}>
      {sessions.map((session) => {
        const appearance = sessionAppearance(session);
        const started = new Date(session.started);
        const accessories: List.Item.Accessory[] = [];
        const duration = formatDuration(session.started, session.finished);
        if (duration) {
          accessories.push({ text: duration, tooltip: session.finished ? "How long it took" : "Running for" });
        }
        accessories.push({ tag: { value: appearance.label, color: appearance.color } });
        if (!Number.isNaN(started.getTime())) {
          accessories.push({ date: started, tooltip: `Started ${started.toLocaleString()}` });
        }
        return (
          <List.Item
            key={session.id}
            icon={{ source: appearance.icon, tintColor: appearance.color }}
            title={sessionTitle(session)}
            subtitle={session.agent}
            keywords={[session.id, session.agent, session.cli, session.state].filter(Boolean)}
            accessories={accessories}
            actions={
              <ActionPanel title={sessionTitle(session)}>
                <ActionPanel.Section>
                  <Action.Push title="Show Output" icon={Icon.Eye} target={<SessionDetail sessionId={session.id} />} />
                </ActionPanel.Section>
                <SessionActionSections session={session} onChanged={onChanged} />
                <ActionPanel.Section>
                  {extraAction}
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={onChanged}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List.Section>
  );
}
