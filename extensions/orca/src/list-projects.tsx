import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";

import { openOrcaAndClose } from "./open-orca.ts";
import { SLOW_CALL, callOrca } from "./orca.ts";
import { shortenHomePath } from "./paths.ts";
import {
  OrcaProject,
  ProjectWorktree,
  parseProjects,
  primaryWorktreeOf,
} from "./projects.ts";

type ProjectsResult = {
  projects: OrcaProject[];
  /** Orca a coupé la liste des worktrees : les comptes par projet sont des minimums. */
  worktreesTruncated: boolean;
};

async function loadProjects(orcaPath: string): Promise<ProjectsResult> {
  const [projects, setups, worktrees] = await Promise.all([
    callOrca<unknown>(orcaPath, ["project", "list", "--json"], SLOW_CALL),
    callOrca<unknown>(orcaPath, ["project", "setups", "--json"], SLOW_CALL),
    callOrca<unknown>(
      orcaPath,
      ["worktree", "list", "--limit", "200", "--json"],
      SLOW_CALL,
    ),
  ]);
  return {
    projects: parseProjects(projects, setups, worktrees),
    worktreesTruncated:
      typeof worktrees === "object" &&
      worktrees !== null &&
      (worktrees as Record<string, unknown>).truncated === true,
  };
}

/** Makes the worktree the one Orca shows, then brings Orca to the front. */
async function focusWorktree(
  orcaPath: string,
  worktree: ProjectWorktree,
): Promise<void> {
  try {
    await callOrca(
      orcaPath,
      ["worktree", "activate", "--worktree", `id:${worktree.id}`, "--json"],
      SLOW_CALL,
    );
  } catch (error) {
    await showFailureToast(error, { title: "Could not focus the project" });
    return;
  }
  await openOrcaAndClose();
}

function WorktreeListView({
  orcaPath,
  project,
}: {
  orcaPath: string;
  project: OrcaProject;
}) {
  return (
    <List
      navigationTitle={`${project.displayName} Worktrees`}
      searchBarPlaceholder="Search worktrees"
    >
      {project.activeWorktrees.map((worktree) => {
        const shortPath = worktree.path ? shortenHomePath(worktree.path) : "";
        const title =
          worktree.displayName || worktree.branch || shortPath || worktree.id;
        const subtitle =
          worktree.branch && worktree.branch !== title
            ? worktree.branch
            : shortPath || undefined;
        const accessories: List.Item.Accessory[] = [
          ...(worktree.isMain
            ? [{ tag: { value: "Main", color: Color.Blue } }]
            : []),
          ...(worktree.isPinned
            ? [{ tag: { value: "Pinned", color: Color.Orange } }]
            : []),
          ...(subtitle !== shortPath && shortPath ? [{ text: shortPath }] : []),
        ];

        return (
          <List.Item
            key={worktree.id}
            id={worktree.id}
            title={title}
            subtitle={subtitle}
            icon={Icon.Code}
            keywords={[
              worktree.branch ?? "",
              worktree.path,
              worktree.comment ?? "",
            ].filter((keyword) => keyword !== "")}
            accessories={accessories}
            actions={
              <ActionPanel>
                <Action
                  title="Focus in Orca"
                  icon={Icon.AppWindow}
                  onAction={() => focusWorktree(orcaPath, worktree)}
                />
                {worktree.path && (
                  <Action.ShowInFinder
                    title="Open in Finder"
                    path={worktree.path}
                  />
                )}
                {worktree.path && (
                  <Action.CopyToClipboard
                    title="Copy Path"
                    content={worktree.path}
                  />
                )}
                {worktree.branch && (
                  <Action.CopyToClipboard
                    title="Copy Branch"
                    content={worktree.branch}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function ProjectItem({
  orcaPath,
  project,
  worktreesTruncated,
  onRefresh,
}: {
  orcaPath: string;
  project: OrcaProject;
  worktreesTruncated: boolean;
  onRefresh: () => void;
}) {
  const { push } = useNavigation();
  const primaryWorktree = primaryWorktreeOf(project);
  const shortPath = project.localPath
    ? shortenHomePath(project.localPath)
    : null;

  const accessories: List.Item.Accessory[] = [];
  if (project.kind === "folder") {
    accessories.push({ tag: "Folder" });
  } else if (project.activeWorktrees.length > 1) {
    accessories.push({
      tag: {
        value: `${project.activeWorktrees.length}${worktreesTruncated ? "+" : ""} worktrees`,
        color: Color.Blue,
      },
    });
  } else if (project.activeWorktrees.length === 0 && !worktreesTruncated) {
    accessories.push({
      tag: { value: "No Worktree", color: Color.SecondaryText },
    });
  }

  return (
    <List.Item
      id={project.id}
      title={project.displayName}
      subtitle={shortPath ?? project.repoSlug ?? undefined}
      icon={project.kind === "folder" ? Icon.Folder : Icon.Code}
      keywords={[
        project.repoSlug ?? "",
        project.localPath ?? "",
        project.id,
        project.kind,
        ...project.activeWorktrees.flatMap((worktree) => [
          worktree.displayName,
          worktree.branch ?? "",
        ]),
      ].filter((keyword) => keyword !== "")}
      accessories={accessories}
      actions={
        <ActionPanel>
          {primaryWorktree !== null ? (
            <>
              <Action
                title="Focus in Orca"
                icon={Icon.AppWindow}
                onAction={() => focusWorktree(orcaPath, primaryWorktree)}
              />
              <Action
                title="Show Worktrees"
                icon={Icon.List}
                onAction={() =>
                  push(
                    <WorktreeListView orcaPath={orcaPath} project={project} />,
                  )
                }
              />
            </>
          ) : (
            <Action
              title="Open Orca"
              icon={Icon.AppWindow}
              onAction={openOrcaAndClose}
            />
          )}
          {project.localPath && (
            <Action.ShowInFinder
              title="Open in Finder"
              path={project.localPath}
            />
          )}
          {project.remoteUrl && (
            <Action.OpenInBrowser
              title="Open in Browser"
              url={project.remoteUrl}
            />
          )}
          {project.localPath && (
            <Action.CopyToClipboard
              title="Copy Path"
              content={project.localPath}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Project ID"
            content={project.id}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { orcaPath } = getPreferenceValues<Preferences.ListProjects>();
  const { data, isLoading, error, revalidate } = useCachedPromise(
    loadProjects,
    [orcaPath],
    {
      failureToastOptions: { title: "Could not list projects" },
    },
  );
  const projects = data?.projects;
  const worktreesTruncated = data?.worktreesTruncated ?? false;

  return (
    <List
      isLoading={isLoading && projects === undefined}
      searchBarPlaceholder="Search projects"
    >
      {error && projects === undefined ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not reach Orca"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : projects !== undefined && projects.length === 0 ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No projects"
          description="Add a project in Orca to see it here."
          actions={
            <ActionPanel>
              <Action
                title="Open Orca"
                icon={Icon.AppWindow}
                onAction={openOrcaAndClose}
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
      ) : null}
      <List.Section
        subtitle={
          worktreesTruncated
            ? "Some worktrees not shown: Orca truncated the list"
            : undefined
        }
      >
        {(projects ?? []).map((project) => (
          <ProjectItem
            key={project.id}
            orcaPath={orcaPath}
            project={project}
            worktreesTruncated={worktreesTruncated}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>
    </List>
  );
}
