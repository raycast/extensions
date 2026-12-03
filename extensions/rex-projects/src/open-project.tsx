import { Action, ActionPanel, Icon, List, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise, useFrecencySorting } from "@raycast/utils";
import { reveal } from "./reveal";
import { allProjects, openProject, Project, searchedFolders, tilde } from "./rex";

const key = (p: Project) => `${p.host ?? ""}:${p.path}`;

function open_(project: Project, options: { command?: string; tab: boolean }, done: () => void) {
  const name = project.host ? `${project.name} on ${project.host}` : project.name;
  return reveal(name, () => openProject(project, options), done);
}

export default function Command() {
  const { command } = getPreferenceValues<Preferences>();
  const { data, error, isLoading, revalidate } = useCachedPromise(allProjects, [], {
    failureToastOptions: { title: "Couldn't list projects" },
  });
  const { data: sorted, visitItem } = useFrecencySorting(data, { key });
  const run = command?.trim() || undefined;

  const item = (project: Project) => {
    const done = () => {
      visitItem(project);
      revalidate();
    };
    const newTab = (
      <Action
        title={run ? `New Tab with ${run}` : "New Tab"}
        icon={Icon.Plus}
        onAction={() => open_(project, { command: run, tab: true }, done)}
      />
    );
    const goTo = (
      <Action title="Go to Session" icon={Icon.AppWindow} onAction={() => open_(project, { tab: false }, done)} />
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
          ...(project.session && project.session.label.toLowerCase() !== project.name.toLowerCase()
            ? [{ tag: project.session.label, tooltip: "Rex session" }]
            : []),
          ...(project.host ? [{ text: project.host, icon: Icon.Network, tooltip: "Rex host" }] : []),
        ]}
        actions={
          <ActionPanel>
            {newTab}
            {goTo}
            {run && (
              <Action
                title="New Shell Tab"
                icon={Icon.Terminal}
                shortcut={{ modifiers: ["cmd"], key: "t" }}
                onAction={() => open_(project, { tab: true }, done)}
              />
            )}
            {!project.host && <Action.ShowInFinder path={project.path} />}
            <Action.CopyToClipboard title="Copy Path" content={project.path} />
            <Action
              title="Configure Extension"
              icon={Icon.Gear}
              shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    );
  };

  const withSession = sorted.filter((p) => p.session);
  const rest = sorted.filter((p) => !p.session);

  if (error && !data) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't list projects"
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
    <List isLoading={isLoading} searchBarPlaceholder="Search projects">
      <List.EmptyView
        icon={Icon.Folder}
        title={isLoading ? "Looking for projects…" : "No projects found"}
        description={
          isLoading
            ? undefined
            : `Projects are the git repos directly inside ${searchedFolders().join(", ")}. Choose your own folders in the preferences.`
        }
        actions={
          <ActionPanel>
            <Action title="Choose Projects Folders" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
      <List.Section title="Open in Rex">{withSession.map(item)}</List.Section>
      <List.Section title="Projects">{rest.map(item)}</List.Section>
    </List>
  );
}
