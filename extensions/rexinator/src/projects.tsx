import {
  Action,
  ActionPanel,
  Color,
  closeMainWindow,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { findProjectSession, findRexProject, type RexProject, type RexSession } from "./lib/rex";
import { openRexProject, rexClient } from "./lib/rex-open";

interface Preferences {
  rexPath?: string;
  autoStart: boolean;
}

interface State {
  projects: RexProject[];
  sessions: RexSession[];
  loading: boolean;
  error?: string;
}

const CONFIG_FILE = join(
  process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
  "rex",
  "init.lua",
);

async function loadState(prefs: Preferences): Promise<State> {
  try {
    const rex = rexClient(prefs.rexPath);
    const [projects, sessions] = await Promise.all([rex.projects(), rex.sessions()]);
    return { projects, sessions, loading: false };
  } catch (e) {
    return {
      projects: [],
      sessions: [],
      loading: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export default function Command(props: LaunchProps<{ arguments: { project?: string } }>) {
  const prefs = getPreferenceValues<Preferences>();
  const initialQuery = props.arguments?.project?.trim() ?? "";
  const [searchText, setSearchText] = useState(initialQuery);
  const launched = useRef(false);
  const [state, setState] = useState<State>({ projects: [], sessions: [], loading: true });

  const refresh = () => {
    setState((s) => ({ ...s, loading: true }));
    loadState(prefs).then(setState);
  };

  const open = async (project: RexProject, force: "auto" | "start" | "start-another") => {
    try {
      await closeMainWindow({ clearRootSearch: true });
      const outcome = await openRexProject(
        project,
        { ...prefs, autoStart: force === "auto" ? prefs.autoStart : true },
        force === "start-another" ? "start-another" : "auto",
      );
      if (outcome.kind === "focused") await showHUD(`rex: ${project.displayName}`);
      else if (outcome.kind === "started") await showHUD(`rex: started ${project.displayName}`);
      else await showHUD(`rex: ${project.displayName} is not running`);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Could not open ${project.displayName}`,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  useEffect(() => {
    // Effects can run twice under Raycast's dev renderer; only open once.
    if (launched.current) return;
    launched.current = true;
    loadState(prefs).then((loaded) => {
      // Launched as `rex <name>`: a unique match needs no list, act on it straight away.
      const direct = initialQuery ? findRexProject(loaded.projects, initialQuery) : undefined;
      if (direct) void open(direct, "auto");
      else setState(loaded);
    });
  }, []);

  const sessionOf = (p: RexProject) => findProjectSession(p, state.sessions);
  const running = state.projects.filter((p) => sessionOf(p));
  const stopped = state.projects.filter((p) => !sessionOf(p));

  const item = (project: RexProject) => {
    const session = sessionOf(project);
    return (
      <List.Item
        key={project.name}
        title={project.displayName}
        subtitle={project.name === project.displayName ? undefined : project.name}
        keywords={[project.name, project.title]}
        icon={session ? { source: Icon.Terminal, tintColor: Color.Green } : Icon.Terminal}
        accessories={
          session
            ? [{ tag: { value: session.id.slice(-6), color: Color.Green }, tooltip: session.id }]
            : [{ text: "not running" }]
        }
        actions={
          <ActionPanel>
            <Action
              title={session ? "Show Session" : "Start Session"}
              icon={session ? Icon.Window : Icon.Play}
              onAction={() => open(project, session ? "auto" : "start")}
            />
            {session && (
              <Action
                title="Start Another Session"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={() => open(project, "start-another")}
              />
            )}
            <Action.Open
              title="Open Config File"
              icon={Icon.Document}
              target={CONFIG_FILE}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={state.loading}
      searchBarPlaceholder="Search Rex projects…"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
    >
      {state.error && (
        <List.Section title="Error">
          <List.Item title={state.error} icon={{ source: Icon.Warning, tintColor: Color.Red }} />
        </List.Section>
      )}
      <List.Section title="Running" subtitle={`${running.length}`}>
        {running.map(item)}
      </List.Section>
      <List.Section title="Not running" subtitle={`${stopped.length}`}>
        {stopped.map(item)}
      </List.Section>
    </List>
  );
}
