import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getProjects, PROJECTS_PAGE_SIZE, projectTitle, projectUrl } from "./api";

export default function SearchProjects() {
  const { data, isLoading, pagination } = useCachedPromise(
    () =>
      async ({ page }: { page: number }) => {
        const projects = await getProjects(page + 1);
        return { data: projects, hasMore: projects.length === PROJECTS_PAGE_SIZE };
      },
    [],
  );

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Filter projects">
      <List.EmptyView icon={Icon.List} title="No projects" description="Open a project in Taskade, then try again." />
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
