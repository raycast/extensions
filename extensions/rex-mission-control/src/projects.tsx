import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  openCommandPreferences,
  openExtensionPreferences,
} from "@raycast/api";
import { useFrecencySorting } from "@raycast/utils";
import { Project, projectSession, tilde } from "./lib/model";
import { reveal } from "./lib/open";
import { searchedFolders, useProjects } from "./lib/projects";
import { useSessions } from "./lib/sessions";

const key = (project: Project) => `${project.host}:${project.path}`;

export default function Command() {
  const { command } = getPreferenceValues<Preferences>();
  const run = command?.trim() || undefined;
  const { hosts } = useSessions();
  const reachable = hosts.filter((h) => h.host && !h.error);
  // A host from last time may be turned off or down by now, so only those heard from are asked
  const live = reachable.filter((h) => h.live).map((h) => h.host);
  const shown = reachable.map((h) => h.host);
  const { projects: found, isLoading, refresh } = useProjects(shown, live);
  const { data: sorted, visitItem } = useFrecencySorting(found, { key });

  const projects = sorted.map((project) => {
    const sessions = hosts.find((h) => h.host === project.host)?.sessions ?? [];
    return { project, session: projectSession(project, sorted, sessions) };
  });

  const item = ({ project, session }: (typeof projects)[number]) => {
    const name = project.host ? `${project.name} on ${project.host}` : project.name;
    const open = (target: { command?: string; tab?: boolean }) =>
      reveal(name, project.host, { ...target, session_id: session?.id, path: project.path, label: project.name }, () =>
        visitItem(project),
      );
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
              icon={Icon.Plus}
              onAction={() => open({ command: run })}
            />
            <Action
              title={session ? "Go to Session" : "Create Session"}
              icon={Icon.AppWindow}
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
              onAction={refresh}
            />
            <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  };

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
    </List>
  );
}
