import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { programIcon } from "./lib/icons";
import { Session, State, STATES, Status, statusTitle, Tab, tilde } from "./lib/model";
import { reveal } from "./lib/open";
import { call, openRexApp } from "./lib/rex";
import { useSessions } from "./lib/sessions";
import { SessionForm } from "./session-form";

const order = Object.keys(STATES);

const LOOKS: Record<State, { icon: Icon; color: Color }> = {
  blocked: { icon: Icon.ExclamationMark, color: Color.Orange },
  error: { icon: Icon.XMarkCircle, color: Color.Red },
  working: { icon: Icon.CircleProgress50, color: Color.Blue },
  done: { icon: Icon.CheckCircle, color: Color.Green },
};

// A program that was active and has gone quiet; a tab that never reported shows nothing
const IDLE = "state:idle";
const SESSION_ICON = "rex-session.svg";
const IDLE_LOOK = {
  icon: Icon.MugSteam,
  color: Color.SecondaryText,
  title: "Idle",
};
type Look = typeof IDLE_LOOK;

function matches(filter: string, session: Session, tab?: Tab) {
  if (filter === IDLE) return !!tab?.idle;
  if (filter.startsWith("state:")) return tab?.status?.state === filter.slice(6);
  if (filter.startsWith("host:")) return session.host === filter.slice(5);
  return true;
}

// Asks first, as closing ends every program running inside
async function close(what: string, name: string, session: Session, method: string, args?: object) {
  const confirmed = await confirmAlert({
    title: `Close “${name}”?`,
    message: "Every program running in it stops.",
    primaryAction: {
      title: `Close ${what}`,
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return;
  try {
    await call(session.host, session.id, method, args);
  } catch (error) {
    await showFailureToast(error, { title: `Couldn't Close the ${what}` });
  }
}

export default function Command() {
  const { command, showTabsByDefault, showStatusIcon, showStatusText } = getPreferenceValues<Preferences.Sessions>();
  const run = command?.trim() || undefined;
  const [showTabs, setShowTabs] = useState(showTabsByDefault);
  const { hosts, isLoading, retry } = useSessions();
  const [chosen, setFilter] = useCachedState("filter", "all");
  const [showDetail, setShowDetail] = useCachedState("detail", false);
  const [searchText, setSearchText] = useState("");
  // With tabs hidden, a search is for the text in a session's name, not Raycast's fuzzy match
  const query = showTabs ? "" : searchText.trim().toLowerCase();

  const sessions = hosts.flatMap((h) => h.sessions);
  const remote = hosts.filter((h) => h.host && !h.error).map((h) => h.host);
  // What went wrong last time isn't news until the host says so again
  const down = hosts.filter((h) => h.error && h.live);
  // A host that was filtered on last time may be gone
  const filter = chosen.startsWith("host:") && ![...remote, ""].includes(chosen.slice(5)) ? "all" : chosen;
  const count = (state: State) => sessions.flatMap((s) => s.tabs).filter((t) => t.status?.state === state).length;
  const idle = sessions.flatMap((s) => s.tabs).filter((t) => t.idle).length;

  const look = (status: Status) => ({
    ...LOOKS[status.state],
    title: statusTitle(status),
  });
  // With the details showing there is only room for the icon
  const badge = ({ icon, color, title }: Look, compact: boolean): List.Item.Accessory[] => {
    const tinted = showStatusIcon ? { source: icon, tintColor: color } : undefined;
    if (compact || !showStatusText) return tinted ? [{ icon: tinted, tooltip: title }] : [];
    return [{ tag: { value: title, color }, icon: showStatusIcon ? icon : undefined }];
  };

  const actions = (session?: Session, tab?: Tab) => {
    const where = session?.host ? `${session.label} on ${session.host}` : session?.label;
    // Opens beside the selected tab, in its folder
    const newTab = (title: string, typed?: string, shell = false) =>
      session && (
        <Action
          title={title}
          icon={shell ? Icon.Terminal : Icon.Plus}
          shortcut={shell ? { modifiers: ["cmd"], key: "t" } : Keyboard.Shortcut.Common.New}
          onAction={() => {
            const before = session.tabs[session.tabs.findIndex((t) => t.id === tab?.id) + 1]?.id;
            reveal(`a tab in ${where}`, session.host, {
              session_id: session.id,
              path: tab?.cwd,
              command: typed,
              before: tab && before,
            });
          }}
        />
      );
    return (
      <ActionPanel title={where}>
        {session && tab && (
          <Action
            title="Go to Tab"
            icon={Icon.AppWindow}
            onAction={() =>
              reveal(tab.name, session.host, {
                session_id: session.id,
                window_id: tab.id,
                // In a split tab, the pane the status is about
                block_id: tab.panes > 1 ? tab.status?.block : undefined,
              })
            }
          />
        )}
        {session && !tab && (
          <Action
            title="Go to Session"
            icon={Icon.AppWindow}
            onAction={() =>
              reveal(session.label, session.host, {
                session_id: session.id,
                tab: false,
              })
            }
          />
        )}
        {newTab(run ? `New Tab with ${run}` : "New Tab", run)}
        {run && newTab("New Shell Tab", undefined, true)}
        {session && tab && (
          <Action
            title="Close Tab"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() =>
              close("Tab", tab.name, session, "session.close_window", {
                window_id: tab.id,
              })
            }
          />
        )}
        <ActionPanel.Section title="Session">
          {session && (
            <Action.Push
              title="Rename Session"
              icon={Icon.Pencil}
              shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
              target={<SessionForm session={session} hosts={remote} />}
            />
          )}
          <Action.Push
            title="New Session"
            icon={Icon.PlusTopRightSquare}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            target={<SessionForm host={session?.host} hosts={remote} />}
          />
          {session && (
            <Action
              title="Close Session"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={() => close("Session", session.label, session, "session.destroy")}
            />
          )}
        </ActionPanel.Section>
        {session && (
          <ActionPanel.Section title="Copy">
            {tab && (
              <Action.CopyToClipboard
                title="Copy Tab Name"
                content={tab.name}
                shortcut={Keyboard.Shortcut.Common.CopyName}
              />
            )}
            {tab?.cwd && (
              <Action.CopyToClipboard
                title="Copy Folder"
                content={tab.cwd}
                shortcut={Keyboard.Shortcut.Common.CopyPath}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Session Name"
              content={session.label}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
        )}
        <ActionPanel.Section>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={retry}
          />
          <Action
            title={showTabs ? "Hide Tabs" : "Show Tabs"}
            icon={Icon.AppWindowList}
            shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
            onAction={() => setShowTabs(!showTabs)}
          />
          <Action
            title={showDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
            onAction={() => setShowDetail(!showDetail)}
          />
          <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel.Section>
      </ActionPanel>
    );
  };

  const item = (session: Session, tab: Tab) => {
    const status = tab.status && { ...look(tab.status), ...tab.status };
    // For an idle tab, the time is when its program was last active
    const shown = status ?? (tab.idle && { ...IDLE_LOOK, ...tab.idle });
    const folder = tab.cwd && tilde(tab.cwd, tab.home);
    const updated = shown?.updated ? new Date(shown.updated) : undefined;
    const when = status ? "Reported" : "Last active";
    return (
      <List.Item
        key={`${session.host}:${tab.id}`}
        title={tab.name}
        subtitle={showDetail ? undefined : (status?.msg ?? folder)}
        icon={{
          value: programIcon(tab, !session.host),
          tooltip: tab.program ?? "No program",
        }}
        keywords={[session.label, session.host, tab.program, status?.app, status?.title, tab.cwd]
          .flatMap((words) => words?.split(/\s+/) ?? [])
          .filter(Boolean)}
        accessories={
          shown && [
            ...(updated && !showDetail
              ? [
                  {
                    date: updated,
                    tooltip: `${when} ${updated.toLocaleString()}`,
                  },
                ]
              : []),
            ...badge(shown, showDetail),
          ]
        }
        detail={
          <List.Item.Detail
            metadata={
              <List.Item.Detail.Metadata>
                {shown && (
                  <List.Item.Detail.Metadata.TagList title="Status">
                    <List.Item.Detail.Metadata.TagList.Item text={shown.title} color={shown.color} />
                  </List.Item.Detail.Metadata.TagList>
                )}
                {status?.msg && <List.Item.Detail.Metadata.Label title="Message" text={status.msg} />}
                {updated && <List.Item.Detail.Metadata.Label title={when} text={updated.toLocaleString()} />}
                <List.Item.Detail.Metadata.Label title="Session" text={session.label} />
                <List.Item.Detail.Metadata.Label title="Host" text={session.host || "This Mac"} />
                {tab.program && <List.Item.Detail.Metadata.Label title="Program" text={tab.program} />}
                {tab.exit !== undefined && (
                  <List.Item.Detail.Metadata.TagList title="Exit Code">
                    <List.Item.Detail.Metadata.TagList.Item
                      text={String(tab.exit)}
                      color={tab.exit === 0 ? undefined : Color.Red}
                    />
                  </List.Item.Detail.Metadata.TagList>
                )}
                {folder && <List.Item.Detail.Metadata.Label title="Folder" text={folder} />}
                {tab.panes > 1 && <List.Item.Detail.Metadata.Label title="Panes" text={String(tab.panes)} />}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={actions(session, tab)}
      />
    );
  };

  // With nothing to show, a failure is the whole story; otherwise it is a row among the sessions
  const failed = sessions.length === 0 && down.find((h) => !h.host);
  if (failed) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't List Sessions"
          description={failed.error}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
              <Action
                title="Open Rex"
                icon={Icon.AppWindow}
                onAction={() => openRexApp().catch((error) => showFailureToast(error, { title: "Couldn't Open Rex" }))}
              />
              <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      searchBarPlaceholder={showTabs ? "Search sessions, tabs or file paths…" : "Search sessions…"}
      filtering={showTabs}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter"
          value={filter}
          onChange={(value) => (value.startsWith("view:") ? setShowTabs(value === "view:tabs") : setFilter(value))}
        >
          <List.Dropdown.Item
            title={showTabs ? "All Sessions & Tabs" : "All Sessions"}
            value="all"
            icon={{ source: SESSION_ICON, tintColor: Color.PrimaryText }}
          />
          <List.Dropdown.Section title="Status">
            {(Object.keys(STATES) as State[]).map((state) => (
              <List.Dropdown.Item
                key={state}
                title={count(state) > 0 ? `${STATES[state]} (${count(state)})` : STATES[state]}
                value={`state:${state}`}
                icon={{
                  source: LOOKS[state].icon,
                  tintColor: LOOKS[state].color,
                }}
              />
            ))}
            <List.Dropdown.Item
              title={idle > 0 ? `Idle (${idle})` : "Idle"}
              value={IDLE}
              icon={{ source: IDLE_LOOK.icon, tintColor: IDLE_LOOK.color }}
            />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="View">
            <List.Dropdown.Item
              title="Sessions and Tabs"
              value="view:tabs"
              icon={showTabs ? Icon.CheckCircle : Icon.Circle}
            />
            <List.Dropdown.Item
              title="Sessions Only"
              value="view:sessions"
              icon={showTabs ? Icon.Circle : Icon.CheckCircle}
            />
          </List.Dropdown.Section>
          {remote.length > 0 && (
            <List.Dropdown.Section title="Host">
              <List.Dropdown.Item title="This Mac" value="host:" icon={Icon.Monitor} />
              {remote.map((host) => (
                <List.Dropdown.Item key={host} title={host} value={`host:${host}`} icon={Icon.Network} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {/* A search that finds nothing gets Raycast's own No Results */}
      {!searchText.trim() && (
        <List.EmptyView
          icon={filter === "all" ? Icon.Terminal : Icon.ExclamationMark}
          title={isLoading ? "Looking for Sessions…" : filter === "all" ? "No Sessions" : "Nothing Matches This Filter"}
          actions={actions()}
        />
      )}
      {!showTabs &&
        sessions.map((session) => {
          const tabs = session.tabs.filter((tab) => matches(filter, session, tab));
          if (tabs.length === 0 && !(session.tabs.length === 0 && matches(filter, session))) return null;
          if (!session.label.toLowerCase().includes(query)) return null;
          // The tab that most needs you speaks for the session
          const pressing = tabs
            .flatMap((tab) => tab.status ?? [])
            .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))[0];
          const shown = pressing ? look(pressing) : tabs.some((tab) => tab.idle) ? IDLE_LOOK : undefined;
          const host = session.host || (remote.length > 0 ? "This Mac" : undefined);
          const tabCount = `${session.tabs.length} ${session.tabs.length === 1 ? "tab" : "tabs"}`;
          return (
            <List.Item
              key={`${session.host}:${session.id}`}
              title={session.label}
              subtitle={showDetail ? undefined : host}
              icon={{ source: SESSION_ICON, tintColor: Color.PrimaryText }}
              accessories={[...(shown ? badge(shown, showDetail) : []), ...(showDetail ? [] : [{ text: tabCount }])]}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      {shown && (
                        <List.Item.Detail.Metadata.TagList title="Status">
                          <List.Item.Detail.Metadata.TagList.Item text={shown.title} color={shown.color} />
                        </List.Item.Detail.Metadata.TagList>
                      )}
                      <List.Item.Detail.Metadata.Label title="Host" text={session.host || "This Mac"} />
                      <List.Item.Detail.Metadata.Label title="Tabs" text={String(session.tabs.length)} />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={actions(session)}
            />
          );
        })}
      {showTabs &&
        sessions.map((session) => {
          const tabs = session.tabs.filter((tab) => matches(filter, session, tab));
          // A session whose last tab was moved away still has to be reachable
          const empty = session.tabs.length === 0 && matches(filter, session);
          return (
            (tabs.length > 0 || empty) && (
              <List.Section
                key={`${session.host}:${session.id}`}
                title={session.label}
                subtitle={session.host || (remote.length > 0 ? "This Mac" : undefined)}
              >
                {tabs.map((tab) => item(session, tab))}
                {empty && (
                  <List.Item
                    title="No Tabs"
                    icon={{
                      source: Icon.Minus,
                      tintColor: Color.SecondaryText,
                    }}
                    keywords={[session.label, session.host]}
                    actions={actions(session)}
                  />
                )}
              </List.Section>
            )
          );
        })}
      {!filter.startsWith("state:") && !query && (
        <List.Section title="Not Connected">
          {down.map(({ host, error }) => (
            <List.Item
              key={host}
              title={host || "This Mac"}
              subtitle={error}
              icon={{ source: Icon.Warning, tintColor: Color.Yellow }}
              actions={
                <ActionPanel>
                  <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
