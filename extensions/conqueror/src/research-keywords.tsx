import { Action, ActionPanel, Icon, LaunchProps, List, showToast, Toast, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { researchKeyword, ResearchRow, saveKeywords, Project } from "./lib/api";
import { toCsv } from "./lib/format";
import { ProjectDropdown, useProjects } from "./lib/projects";
import { ErrorEmptyView, metricAccessories, NoProjectsEmptyView } from "./lib/views";
import { SerpList } from "./components/serp-list";

export default function Command(props: LaunchProps<{ arguments: Arguments.ResearchKeywords }>) {
  const seed = props.arguments.seed.trim();
  const { projects, project, isLoading: projectsLoading, error: projectsError, setSelectedId } = useProjects();
  const {
    data: rows = [],
    isLoading,
    error,
  } = useCachedPromise(researchKeyword, [project?.id ?? "", seed], { execute: Boolean(project) && seed.length > 0 });

  const loadError = projectsError ?? error;

  return (
    <List
      isLoading={projectsLoading || isLoading}
      navigationTitle={`Keywords for "${seed}"`}
      searchBarPlaceholder="Filter keywords"
      searchBarAccessory={<ProjectDropdown projects={projects} project={project} onChange={setSelectedId} />}
    >
      {loadError ? (
        <ErrorEmptyView error={loadError} />
      ) : !projectsLoading && projects.length === 0 ? (
        <NoProjectsEmptyView />
      ) : (
        <>
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={isLoading || projectsLoading ? `Researching "${seed}"` : "No keywords found"}
            description={
              isLoading || projectsLoading
                ? "Finding related keywords with volume, difficulty and CPC. This can take up to a minute."
                : "Try a broader seed keyword."
            }
          />
          <List.Section title={seed} subtitle={rows.length > 0 ? `${rows.length} keywords` : undefined}>
            {rows.map((row) => (
              <KeywordItem key={row.keyword} row={row} rows={rows} project={project} />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function KeywordItem(props: { row: ResearchRow; rows: ResearchRow[]; project: Project | undefined }) {
  const { row, rows, project } = props;
  return (
    <List.Item
      title={row.keyword}
      subtitle={row.intent ?? undefined}
      accessories={metricAccessories({ volume: row.searchVolume, difficulty: row.keywordDifficulty, cpc: row.cpc })}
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
          {project && (
            <Action
              title="Save to Project"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={() => saveToProject(project, [row.keyword])}
            />
          )}
          <Action.CopyToClipboard
            title="Copy All as CSV"
            shortcut={Keyboard.Shortcut.Common.Copy}
            content={toCsv(rows, ["keyword", "searchVolume", "keywordDifficulty", "cpc", "competition", "intent"])}
          />
          {project && <Action.OpenInBrowser title="Open Project in Conqueror" url={project.url} />}
        </ActionPanel>
      }
    />
  );
}

async function saveToProject(project: Project, keywords: string[]) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving keyword" });
  try {
    await saveKeywords(project.id, keywords);
    toast.style = Toast.Style.Success;
    toast.title = `Saved to ${project.name}`;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not save keyword";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
