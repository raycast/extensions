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
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedState, usePromise } from "@raycast/utils";
import { Fragment, useState } from "react";
import { commands, shortcuts } from "./lib/commands";
import { LOOKS, programIcon, REX_ICON, SESSION_ICON, TAB_ICON } from "./lib/icons";
import { Session, State, STATES, Status, statusTitle, Tab, tilde } from "./lib/model";
import { reveal } from "./lib/open";
import { call, capture, openRexApp, pressKey } from "./lib/rex";
import { useSessions } from "./lib/sessions";
import { RunRexDoctorAction, showError } from "./lib/setup";
import { SendReplyForm } from "./send-reply-form";
import { SessionForm } from "./session-form";
import { TabForm } from "./tab-form";

const order = Object.keys(STATES);

// A program that was active and has gone quiet; a tab that never reported shows nothing
const IDLE = "state:idle";
const IDLE_LOOK = {
  icon: Icon.MugSteam,
  color: Color.SecondaryText,
  title: "Idle",
};
type Look = typeof IDLE_LOOK;

// How much of a pane's output Show Details shows
const OUTPUT_LINES = 40;

const KEYS = [
  { key: "enter", title: "Press Return", done: "Pressed Return", icon: Icon.Keyboard },
  { key: "escape", title: "Press Escape", done: "Pressed Escape", icon: Icon.XMarkCircle },
  { key: "ctrl+c", title: "Press Control-C", done: "Pressed Control-C", icon: Icon.Stop },
];

const itemId = (session: Session, tab: Tab) => `${session.host}:${session.id}:${tab.id}`;

// The pane a reply or key goes to: the one the status is about, or else the focused one
const paneOf = (tab: Tab) => tab.status?.block ?? tab.focused;

// A fence longer than any run of backticks in the output, so the output can't end it early
function fenced(output: string) {
  const longest = Math.max(0, ...(output.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}text\n${output}\n${fence}`;
}

// The status's look, with the title it has earned from its kind and progress
const look = (status: Status) => ({
  ...LOOKS[status.state],
  title: statusTitle(status),
});

// A state's look without any one status's kind or progress
const stateLook = (state: State) => look({ state, block: "" });

type Capture = { pane: string; label?: string; text: string; error?: string };

/** A tab's captured output as markdown when it belongs to the tab's pane */
function outputMarkdown(session: Session, tab: Tab, output?: Capture, loading?: boolean) {
  const pane = `${session.host}:${paneOf(tab)}`;
  if (output?.pane === pane) {
    if (output.error) return `_Couldn't capture the output: ${output.error}_`;
    if (output.text.trim()) return fenced(output.text);
  }
  return loading ? "_Loading output…_" : "_No output._";
}

/** A session's details, shared by the sessions-only and sessions-and-tabs views */
const sessionDetail = (session: Session, tabs: Tab[], shown?: Look) => {
  const counts = (Object.keys(STATES) as State[])
    .map((state) => ({ state, count: tabs.filter((tab) => tab.status?.state === state).length }))
    .filter(({ count }) => count > 0);
  const idle = tabs.filter((tab) => tab.idle).length;
  const statuses = [
    ...counts.map(({ state, count }) => {
      const { title, color } = stateLook(state);
      return { text: `${title} ${count}`, color };
    }),
    ...(idle ? [{ text: `Idle ${idle}`, color: IDLE_LOOK.color }] : []),
  ];
  const panes = tabs.reduce((sum, tab) => sum + tab.panes, 0);
  const programs = [...new Set(tabs.flatMap((tab) => (tab.program ? [tab.program] : [])))];
  const folders = [...new Set(tabs.flatMap((tab) => (tab.cwd ? [tilde(tab.cwd, tab.home)] : [])))];
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          {shown && (
            <List.Item.Detail.Metadata.TagList title="Status">
              <List.Item.Detail.Metadata.TagList.Item text={shown.title} color={shown.color} />
            </List.Item.Detail.Metadata.TagList>
          )}
          <List.Item.Detail.Metadata.Label title="Host" text={session.host || "This Mac"} />
          <List.Item.Detail.Metadata.Label title="Tabs" text={String(tabs.length)} />
          {panes > tabs.length && <List.Item.Detail.Metadata.Label title="Panes" text={String(panes)} />}
          {statuses.length > 0 && (
            <List.Item.Detail.Metadata.TagList title="Statuses">
              {statuses.map(({ text, color }) => (
                <List.Item.Detail.Metadata.TagList.Item key={text} text={text} color={color} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          )}
          {programs.length > 0 && <List.Item.Detail.Metadata.Label title="Programs" text={programs.join(", ")} />}
          {folders.length > 0 && (
            <List.Item.Detail.Metadata.Label
              title="Folders"
              text={folders.length > 3 ? `${folders.length} folders` : folders.join(", ")}
            />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
};

/** The empty view's title, worded for the filter that left the list empty */
function emptyTitle(filter: string): string {
  if (filter === IDLE) return "No Idle Tabs";
  if (filter === "host:") return "No Sessions on This Mac";
  if (filter.startsWith("host:")) return `No Sessions on ${filter.slice(5)}`;
  const titles: Record<string, string> = {
    "state:blocked": "Nothing Needs You Right Now",
    "state:error": "No Errors",
    "state:working": "Nothing Is Working Right Now",
    "state:done": "Nothing Is Done Yet",
  };
  return titles[filter] ?? "No Sessions";
}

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
  const { showTabsByDefault, showStatusIcon, showStatusText } = getPreferenceValues<Preferences.Sessions>();
  const run = commands()[0];
  const keys = shortcuts();
  const [showTabs, setShowTabs] = useState(showTabsByDefault);
  const { hosts, isLoading, retry } = useSessions();
  const [chosen, setFilter] = useCachedState("filter", "all");
  const [showDetail, setShowDetail] = useCachedState("detail", false);
  const [showOutput, setShowOutput] = useCachedState("output", false);
  const showPanel = (view: "none" | "details" | "output") => {
    setShowDetail(view !== "none");
    if (view !== "none") setShowOutput(view === "output");
  };
  const [searchText, setSearchText] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  // With tabs hidden, a search is for the text in a session's name, not Raycast's fuzzy match
  const query = showTabs ? "" : searchText.trim().toLowerCase();

  const sessions = hosts.flatMap((h) => h.sessions);
  const selected = sessions
    .flatMap((session) => session.tabs.map((tab) => ({ session, tab })))
    .find(({ session, tab }) => itemId(session, tab) === selectedId);
  const selectedPane = selected && paneOf(selected.tab);
  // The status's update time is an argument so that each report captures the output again. A
  // failure is kept with its pane, so another pane never shows it while its own capture loads.
  const {
    data: output,
    isLoading: loadingOutput,
    revalidate: recapture,
  } = usePromise(
    async (host: string, session: string, block: string, reported: string) => {
      const pane = `${host}:${block}`;
      try {
        return { pane, reported, ...(await capture(host, session, block, OUTPUT_LINES)) };
      } catch (error) {
        return {
          pane,
          reported,
          text: "",
          label: undefined,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
    [selected?.session.host ?? "", selected?.session.id ?? "", selectedPane ?? "", selected?.tab.status?.updated ?? ""],
    { execute: showDetail && showOutput && !!selectedPane },
  );

  const press = async (session: Session, tab: Tab, block: string, key: (typeof KEYS)[number]) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `${key.title} in ${tab.name}` });
    try {
      await pressKey(session.host, session.id, block, key.key);
      toast.style = Toast.Style.Success;
      toast.title = `${key.done} in ${tab.name}`;
      recapture();
    } catch (error) {
      await toast.hide();
      await showError(error, `Couldn't ${key.title}`);
    }
  };
  const remote = hosts.filter((h) => h.host && !h.error).map((h) => h.host);
  // What went wrong last time isn't news until the host says so again
  const down = hosts.filter((h) => h.error && h.live);
  // Hosts whose panes couldn't all be read just now: their rows show the last statuses read
  const behind = hosts.filter((h) => !h.error && h.live && h.unread);
  // A host that was filtered on last time may be gone
  const filter = chosen.startsWith("host:") && ![...remote, ""].includes(chosen.slice(5)) ? "all" : chosen;
  const count = (state: State) => sessions.flatMap((s) => s.tabs).filter((t) => t.status?.state === state).length;
  const idle = sessions.flatMap((s) => s.tabs).filter((t) => t.idle).length;

  // With the details showing there is only room for the icon
  const badge = ({ icon, color, title }: Look, compact: boolean): List.Item.Accessory[] => {
    const tinted = showStatusIcon ? { source: icon, tintColor: color } : undefined;
    if (compact || !showStatusText) return tinted ? [{ icon: tinted, tooltip: title }] : [];
    return [{ tag: { value: title, color }, icon: showStatusIcon ? icon : undefined }];
  };

  const actions = (session?: Session, tab?: Tab) => {
    // Session rows only have details, so a remembered output view shows their details
    const panel = !showDetail ? "none" : tab && showOutput ? "output" : "details";
    const where = session?.host ? `${session.label} on ${session.host}` : session?.label;
    const pane = tab && paneOf(tab);
    // Opens beside the selected tab, in its folder
    const newTab = (title: string, typed?: string, shell = false) =>
      session && (
        <Action
          title={title}
          icon={shell ? Icon.Terminal : TAB_ICON}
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
            icon={TAB_ICON}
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
            icon={SESSION_ICON}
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
        {session && tab && pane && (
          <Action.Push
            title="Send Reply"
            icon={Icon.Message}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            target={<SendReplyForm session={session} tab={tab} block={pane} onSent={recapture} />}
          />
        )}
        {session && tab && (
          <Action.Push
            title="Rename Tab"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<TabForm session={session} tab={tab} />}
          />
        )}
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
        {session && tab && pane && (
          <ActionPanel.Section title="Send Key">
            {KEYS.map((key) => (
              <Action key={key.key} title={key.title} icon={key.icon} onAction={() => press(session, tab, pane, key)} />
            ))}
          </ActionPanel.Section>
        )}
        <ActionPanel.Section title="Session">
          {session && (
            <Action.Push
              title="Rename Session"
              icon={Icon.Pencil}
              shortcut={keys.rename}
              target={<SessionForm session={session} hosts={remote} />}
            />
          )}
          <Action.Push
            title="New Session"
            icon={SESSION_ICON}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            target={<SessionForm host={session?.host} hosts={remote} />}
          />
          {session && (
            <Action
              title="Close Session"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={keys.closeSession}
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
          {/* The right panel shows nothing, the details or (for a tab) the output. Each action opens
              its own view, from nothing or the other view, and closes the panel when it's showing. */}
          <Action
            title={panel === "details" ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
            onAction={() => showPanel(panel === "details" ? "none" : "details")}
          />
          {tab && (
            <Action
              title={panel === "output" ? "Hide Preview" : "Show Preview"}
              icon={Icon.Terminal}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "p" },
                Windows: { modifiers: ["ctrl", "shift"], key: "p" },
              }}
              onAction={() => showPanel(panel === "output" ? "none" : "output")}
            />
          )}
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
        id={itemId(session, tab)}
        // A non-breaking space, so Raycast keeps the one-space indent under the session row
        title={`\u00a0${tab.name}`}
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
          showOutput ? (
            <List.Item.Detail markdown={outputMarkdown(session, tab, output, loadingOutput)} />
          ) : (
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
                  {status?.app && status.app !== tab.program && (
                    <List.Item.Detail.Metadata.Label title="App" text={status.app} />
                  )}
                  {tab.path && <List.Item.Detail.Metadata.Label title="Path" text={tab.path} />}
                  {tab.exit !== undefined && (
                    <List.Item.Detail.Metadata.TagList title="Exit Code">
                      <List.Item.Detail.Metadata.TagList.Item
                        text={String(tab.exit)}
                        color={tab.exit === 0 ? undefined : Color.Red}
                      />
                    </List.Item.Detail.Metadata.TagList>
                  )}
                  {folder && <List.Item.Detail.Metadata.Label title="Folder" text={folder} />}
                  {tab.panes > 1 && (
                    <List.Item.Detail.Metadata.Label
                      title="Panes"
                      text={
                        output?.pane === `${session.host}:${paneOf(tab)}` && output.label
                          ? `${tab.panes}, showing ${output.label}`
                          : String(tab.panes)
                      }
                    />
                  )}
                </List.Item.Detail.Metadata>
              }
            />
          )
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
              <RunRexDoctorAction />
              <Action
                title="Open Rex"
                icon={REX_ICON}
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
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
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
            icon={SESSION_ICON}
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
          title={isLoading ? "Looking for Sessions…" : emptyTitle(filter)}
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
              icon={SESSION_ICON}
              accessories={[...(shown ? badge(shown, showDetail) : []), ...(showDetail ? [] : [{ text: tabCount }])]}
              detail={sessionDetail(session, tabs, shown)}
              actions={actions(session)}
            />
          );
        })}
      {showTabs &&
        sessions.map((session) => {
          const tabs = session.tabs.filter((tab) => matches(filter, session, tab));
          // A session whose last tab was moved away still has to be reachable
          const empty = session.tabs.length === 0 && matches(filter, session);
          // The tab that most needs you speaks for the session
          const pressing = tabs
            .flatMap((tab) => tab.status ?? [])
            .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))[0];
          const shown = pressing ? look(pressing) : tabs.some((tab) => tab.idle) ? IDLE_LOOK : undefined;
          // Sessions are rows, like with tabs hidden, so they keep the same text size and icon
          return (
            (tabs.length > 0 || empty) && (
              <Fragment key={`${session.host}:${session.id}`}>
                <List.Item
                  title={session.label}
                  subtitle={session.host || (remote.length > 0 ? "This Mac" : undefined)}
                  icon={SESSION_ICON}
                  // Its tabs' words keep the session in sight while a search shows them
                  keywords={tabs
                    .flatMap((tab) => [tab.name, tab.program ?? ""])
                    .flatMap((w) => w.split(/\s+/))
                    .filter(Boolean)}
                  detail={sessionDetail(session, tabs, shown)}
                  actions={actions(session)}
                />
                {tabs.map((tab) => item(session, tab))}
                {empty && (
                  <List.Item
                    title={"\u00a0No Tabs"}
                    icon={{
                      source: Icon.Minus,
                      tintColor: Color.SecondaryText,
                    }}
                    keywords={[session.label, session.host]}
                    actions={actions(session)}
                  />
                )}
              </Fragment>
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
      {!filter.startsWith("state:") && !query && (
        <List.Section title="Out of Date">
          {behind.map(({ host, unread }) => (
            <List.Item
              key={`unread:${host}`}
              title={host || "This Mac"}
              subtitle={`Couldn't read ${unread === 1 ? "1 pane" : `${unread} panes`}; showing the last status read. Trying again.`}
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
