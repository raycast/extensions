import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getAllProjects, projectTitle, projectUrl } from "./api";

export default function SearchProjects() {
  const { data, isLoading, error, revalidate } = useCachedPromise(getAllProjects, []);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter projects">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load projects"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.List} title="No projects" description="Open a project in Taskade, then try again." />
      )}
      {data?.map((project) => {
        const url = projectUrl(project.id);
        return (
          <List.Item
            key={project.id}
            icon={project.icon?.value ?? Icon.List}
            title={projectTitle(project)}
            accessories={project.completed ? [{ tag: "Completed" }] : []}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in Taskade" url={url} />
                <Action.CopyToClipboard title="Copy Link" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
