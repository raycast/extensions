import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  confirmAlert,
  getPreferenceValues,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect } from "react";
import { reveal } from "./reveal";
import { allSessions, closeTab, goToTab, newTabIn, RexSession, State, Tab, tilde, watchSessions } from "./rex";

const STATES: Record<State, { title: string; icon: Icon; color: Color }> = {
  blocked: { title: "Needs you", icon: Icon.ExclamationMark, color: Color.Orange },
  error: { title: "Error", icon: Icon.XMarkCircle, color: Color.Red },
  working: { title: "Working", icon: Icon.CircleProgress50, color: Color.Blue },
  done: { title: "Done", icon: Icon.CheckCircle, color: Color.Green },
};

const KINDS: Record<string, string> = {
  permission: "Needs permission",
  question: "Has a question",
  auth: "Needs a password",
};

const tabName = (tab: Tab) => tab.label ?? tab.title ?? tab.program ?? "Tab";

function matches(filter: string, session: RexSession, tab: Tab) {
  if (filter === "all") return true;
  if (filter === "attention") return tab.state === "blocked" || tab.state === "error";
  if (filter.startsWith("state:")) return tab.state === filter.slice(6);
  if (filter.startsWith("host:")) return (session.host ?? "") === filter.slice(5);
  return true;
}

export default function Command() {
  const { command } = getPreferenceValues<Preferences>();
  const run = command?.trim() || undefined;
  const [filter, setFilter] = useCachedState("filter", "all");
  const { data, error, isLoading, revalidate } = useCachedPromise(allSessions, [], {
    failureToastOptions: { title: "Couldn't list sessions" },
    keepPreviousData: true,
  });

  const sessions = data ?? [];
  const hosts = [...new Set(sessions.map((s) => s.host).filter((h): h is string => Boolean(h)))];

  // Reload as tabs change while the list is open, once for a burst of events
  const watched = hosts.join("\n");
  useEffect(() => {
    let timer: NodeJS.Timeout | undefined;
    const stop = watchSessions(watched ? watched.split("\n") : [], () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        revalidate();
      }, 300);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [watched, revalidate]);
  const waiting = sessions.flatMap((s) => s.tabs).filter((t) => t.state === "blocked").length;

  const item = (session: RexSession, tab: Tab) => {
    const state = tab.state ? STATES[tab.state] : undefined;
    const where = session.host ? `${session.label} on ${session.host}` : session.label;
    const status = tab.state === "blocked" && tab.kind ? KINDS[tab.kind] : state?.title;
    return (
      <List.Item
        key={`${session.host ?? ""}:${tab.window_id}`}
        title={tabName(tab)}
        subtitle={(tab.state === "blocked" ? status : undefined) ?? tab.msg ?? (tab.cwd ? tilde(tab.cwd) : undefined)}
        icon={{
          value: state ? { source: state.icon, tintColor: state.color } : Icon.Terminal,
          tooltip: [status ?? "No status", tab.app ?? tab.program].filter(Boolean).join(" · "),
        }}
        keywords={[session.label, session.host ?? "", tab.program ?? "", tab.app ?? "", tab.cwd ?? ""].filter(Boolean)}
        accessories={
          tab.updated_at && tab.state ? [{ date: new Date(tab.updated_at), tooltip: `${status} since` }] : []
        }
        actions={
          <ActionPanel title={where}>
            <Action
              title="Go to Tab"
              icon={Icon.AppWindow}
              onAction={() => reveal(tabName(tab), () => goToTab(session, tab))}
            />
            <Action
              title={run ? `New Tab with ${run}` : "New Tab in Session"}
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={() => reveal(where, () => newTabIn(session, tab.cwd, run), revalidate)}
            />
            <Action
              title="Close Tab"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "x" }}
              onAction={async () => {
                const ok = await confirmAlert({
                  title: `Close “${tabName(tab)}”?`,
                  message: "Every program running in it stops.",
                  primaryAction: { title: "Close Tab", style: Alert.ActionStyle.Destructive },
                });
                if (!ok) return;
                try {
                  await closeTab(session, tab);
                  revalidate();
                } catch (error) {
                  await showFailureToast(error, { title: "Couldn't close the tab" });
                }
              }}
            />
            {tab.cwd && <Action.CopyToClipboard title="Copy Folder" content={tab.cwd} />}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
    );
  };

  if (error && !data) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't list sessions"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search tabs and sessions"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Tabs" value="all" icon={Icon.List} />
          <List.Dropdown.Section title="Status">
            <List.Dropdown.Item
              title={waiting > 0 ? `Needs Attention (${waiting})` : "Needs Attention"}
              value="attention"
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            />
            {(Object.keys(STATES) as State[]).map((s) => (
              <List.Dropdown.Item
                key={s}
                title={STATES[s].title}
                value={`state:${s}`}
                icon={{ source: STATES[s].icon, tintColor: STATES[s].color }}
              />
            ))}
          </List.Dropdown.Section>
          {hosts.length > 0 && (
            <List.Dropdown.Section title="Machine">
              <List.Dropdown.Item title="This Mac" value="host:" icon={Icon.Monitor} />
              {hosts.map((h) => (
                <List.Dropdown.Item key={h} title={h} value={`host:${h}`} icon={Icon.Network} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={filter === "all" ? "No sessions" : "Nothing matches this filter"}
        icon={filter === "attention" ? Icon.CheckCircle : Icon.Terminal}
      />
      {sessions.map((session) => {
        const tabs = session.tabs.filter((t) => matches(filter, session, t));
        if (tabs.length === 0) return null;
        return (
          <List.Section
            key={`${session.host ?? ""}:${session.session_id}`}
            title={session.label}
            subtitle={session.host}
          >
            {tabs.map((t) => item(session, t))}
          </List.Section>
        );
      })}
    </List>
  );
}
