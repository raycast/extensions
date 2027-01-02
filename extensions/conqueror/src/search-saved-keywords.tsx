import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listSavedKeywords } from "./lib/api";
import { formatNumber, toCsv } from "./lib/format";
import { ProjectDropdown, useProjects } from "./lib/projects";
import { ErrorEmptyView, metricAccessories, NoProjectsEmptyView } from "./lib/views";
import { SerpList } from "./components/serp-list";

export default function Command() {
  const { projects, project, isLoading: projectsLoading, error: projectsError, setSelectedId } = useProjects();
  const { data, isLoading, error } = useCachedPromise(
    (projectId: string) => listSavedKeywords(projectId, { limit: 250 }),
    [project?.id ?? ""],
    { execute: Boolean(project) },
  );

  const loadError = projectsError ?? error;
  const rows = data?.rows ?? [];
  const csvRows = rows.map((row) => ({ ...row, tags: row.tags.map((tag) => tag.name).join(" ") }));

  return (
    <List
      isLoading={projectsLoading || isLoading}
      searchBarPlaceholder="Filter saved keywords"
      searchBarAccessory={<ProjectDropdown projects={projects} project={project} onChange={setSelectedId} />}
    >
      {loadError ? (
        <ErrorEmptyView error={loadError} />
      ) : !projectsLoading && projects.length === 0 ? (
        <NoProjectsEmptyView />
      ) : (
        <>
          <List.EmptyView
            icon={Icon.Bookmark}
            title="No saved keywords"
            description="Save keywords from Research Keywords or in Conqueror and they show up here."
          />
          <List.Section
            title={project?.name ?? "Saved Keywords"}
            subtitle={data ? `${rows.length} of ${formatNumber(data.totalCount)}` : undefined}
          >
            {rows.map((row) => (
              <List.Item
                key={row.keyword}
                title={row.keyword}
                keywords={row.tags.map((tag) => tag.name)}
                accessories={[
                  ...row.tags.slice(0, 2).map((tag) => ({ tag: tag.name })),
                  ...metricAccessories({ volume: row.searchVolume, difficulty: row.keywordDifficulty, cpc: row.cpc }),
                ]}
                actions={
                  <ActionPanel>
                    {project && (
                      <Action.Push
                        title="Show Google Results"
                        icon={Icon.List}
                        target={<SerpList projectId={project.id} keyword={row.keyword} />}
                      />
                    )}
                    <Action.CopyToClipboard title="Copy Keyword" content={row.keyword} />
                    <Action.CopyToClipboard
                      title="Copy All as CSV"
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      content={toCsv(csvRows, ["keyword", "searchVolume", "keywordDifficulty", "cpc", "tags"])}
                    />
                    {project && (
                      <Action.OpenInBrowser
                        title="Open Saved Keywords in Conqueror"
                        url={`${project.url.replace(/\/+$/, "")}/saved`}
                      />
                    )}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
