import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
  openCommandPreferences,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { SESSION_ICON, TAB_ICON } from "./lib/icons";
import { useFrecencySorting } from "@raycast/utils";
import { Project, projectSession, tilde } from "./lib/model";
import { reveal } from "./lib/open";
import { searchedFolders, useProjects } from "./lib/projects";
import { useSessions } from "./lib/sessions";

const key = (project: Project) => `${project.host}:${project.path}`;

export default function Command() {
  const { command } = getPreferenceValues<Preferences>();
  const run = command?.trim() || undefined;
  const { hosts, isLoading: loadingSessions, retry } = useSessions();
  const reachable = hosts.filter((h) => h.host && !h.error);
  // A host from last time may be turned off or down by now, so only those heard from are asked
  const live = reachable.filter((h) => h.live).map((h) => h.host);
  const shown = reachable.map((h) => h.host);
  const { projects: found, isLoading: loadingProjects, failed, refresh } = useProjects(shown, live);
  const isLoading = loadingSessions || loadingProjects;
  const down = [
    ...hosts.filter((h) => h.error).map(({ host, error }) => ({ host, error: error ?? "" })),
    ...failed.map(({ host, error }) => ({ host, error: `Couldn't list projects: ${error}` })),
  ];
  const tryAgain = () => {
    retry();
    refresh();
  };
  const { data: sorted, visitItem } = useFrecencySorting(found, { key });

  const projects = sorted.map((project) => {
    const sessions = hosts.find((h) => h.host === project.host)?.sessions ?? [];
    return { project, session: projectSession(project, sorted, sessions) };
  });

  const item = ({ project, session }: (typeof projects)[number]) => {
    const name = project.host ? `${project.name} on ${project.host}` : project.name;
    // Until its host's sessions are in, a session the project already has would look missing and be made again
    const state = hosts.find((h) => h.host === project.host);
    const open = (target: { command?: string; tab?: boolean }) =>
      state?.live && !state.error
        ? reveal(
            name,
            project.host,
            { ...target, session_id: session?.id, path: project.path, label: project.name },
            () => visitItem(project),
          )
        : showToast({
            style: Toast.Style.Failure,
            title: `Couldn't Reach Rex on ${project.host || "This Mac"}`,
            message: state?.error ?? "Its sessions haven't loaded yet. Try again in a moment.",
          });
    return (
      <List.Item
        key={key(project)}
        title={project.name}
        subtitle={tilde(project.path)}
        icon={Icon.Folder}
        keywords={project.host ? [project.host] : []}
        accessories={[
          // The session's name, when it isn't just the project's
          ...(session && session.label.toLowerCase() !== project.name.toLowerCase()
            ? [{ tag: session.label, tooltip: "Rex session" }]
            : []),
          ...(project.host ? [{ text: project.host, icon: Icon.Network, tooltip: "Rex host" }] : []),
        ]}
        actions={
          <ActionPanel>
            <Action
              title={run ? `New Tab with ${run}` : "New Tab"}
              icon={TAB_ICON}
              onAction={() => open({ command: run })}
            />
            <Action
              title={session ? "Go to Session" : "Create Session"}
              icon={SESSION_ICON}
              onAction={() => open({ tab: false })}
            />
            {run && (
              <Action
                title="New Shell Tab"
                icon={Icon.Terminal}
                shortcut={{ modifiers: ["cmd"], key: "t" }}
                onAction={() => open({})}
              />
            )}
            {!project.host && <Action.ShowInFinder path={project.path} />}
            <Action.CopyToClipboard title="Copy Path" content={project.path} />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={tryAgain}
            />
            <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  };

  // With nothing to show, a failure is the whole story; otherwise it is a row below the projects
  if (!isLoading && projects.length === 0 && down.length > 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't List Projects"
          description={down.map(({ host, error }) => `${host || "This Mac"}: ${error}`).join("\n")}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={tryAgain} />
              <Action title="Choose Projects Folders" icon={Icon.Gear} onAction={openCommandPreferences} />
              <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search projects">
      <List.EmptyView
        icon={Icon.Folder}
        title={isLoading ? "Looking for Projects…" : "No Projects Found"}
        description={
          isLoading
            ? undefined
            : `Projects are the git repos directly inside ${searchedFolders().join(", ")}. Choose your own folders in the preferences.`
        }
        actions={
          <ActionPanel>
            <Action title="Choose Projects Folders" icon={Icon.Gear} onAction={openCommandPreferences} />
          </ActionPanel>
        }
      />
      <List.Section title="Open in Rex">{projects.filter((p) => p.session).map(item)}</List.Section>
      <List.Section title="Projects">{projects.filter((p) => !p.session).map(item)}</List.Section>
      <List.Section title="Not Connected">
        {down.map(({ host, error }) => (
          <List.Item
            key={`${host}:${error}`}
            title={host || "This Mac"}
            subtitle={error}
            icon={{ source: Icon.Warning, tintColor: Color.Yellow }}
            actions={
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={tryAgain} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
