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
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { join } from "node:path";
import { useRef, useState } from "react";
import { findProjectSession, findRexProject, type RexProject } from "./lib/rex";
import { openRexProject, rexClient } from "./lib/rex-open";

const CONFIG_FILE = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "rex", "init.lua");

async function loadRex(rexPath?: string) {
  const rex = rexClient(rexPath);
  const [projects, sessions] = await Promise.all([rex.projects(), rex.sessions()]);
  return { projects, sessions };
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Projects }>) {
  const prefs = getPreferenceValues<Preferences.Projects>();
  const initialQuery = props.arguments?.project?.trim() ?? "";
  const [searchText, setSearchText] = useState(initialQuery);
  const launched = useRef(false);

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
      await showFailureToast(error, { title: `Could not open ${project.displayName}` });
    }
  };

  const { data, isLoading, error, revalidate } = usePromise(loadRex, [prefs.rexPath], {
    // The empty view shows the error, with a retry; no toast on top of it.
    onError: () => undefined,
    onData: (loaded) => {
      // Launched as `rex <name>`: a unique match needs no list, act on it straight away. Only once.
      if (launched.current) return;
      launched.current = true;
      const direct = initialQuery ? findRexProject(loaded.projects, initialQuery) : undefined;
      if (direct) void open(direct, "auto");
    },
  });
  const projects = data?.projects ?? [];
  const sessions = data?.sessions ?? [];

  const sessionOf = (p: RexProject) => findProjectSession(p, sessions);
  const running = projects.filter((p) => sessionOf(p));
  const stopped = projects.filter((p) => !sessionOf(p));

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
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Rex projects…"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load Rex projects"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.Open title="Open Config File" icon={Icon.Document} target={CONFIG_FILE} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="Running" subtitle={`${running.length}`}>
            {running.map(item)}
          </List.Section>
          <List.Section title="Not Running" subtitle={`${stopped.length}`}>
            {stopped.map(item)}
          </List.Section>
        </>
      )}
    </List>
  );
}
