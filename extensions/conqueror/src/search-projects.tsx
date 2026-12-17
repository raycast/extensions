import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listProjects } from "./lib/api";
import { ErrorEmptyView, NoProjectsEmptyView } from "./lib/views";

export default function Command() {
  const { data: projects = [], isLoading, error } = useCachedPromise(listProjects, []);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search projects">
      {error ? (
        <ErrorEmptyView error={error} />
      ) : projects.length === 0 && !isLoading ? (
        <NoProjectsEmptyView />
      ) : (
        projects.map((project) => (
          <List.Item
            key={project.id}
            icon={
              project.domain
                ? { source: `https://www.google.com/s2/favicons?domain=${project.domain}&sz=64`, fallback: Icon.Folder }
                : Icon.Folder
            }
            title={project.name}
            subtitle={project.domain ?? undefined}
            keywords={project.domain ? [project.domain] : []}
            accessories={[
              {
                tag: `${project.languageCode} · ${project.locationCode}`,
                tooltip: "Market (language and location code)",
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in Conqueror" url={project.url} />
                {project.domain && <Action.OpenInBrowser title="Open Website" url={`https://${project.domain}`} />}
                <Action.CopyToClipboard title="Copy Project ID" content={project.id} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
