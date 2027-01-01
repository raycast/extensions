import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useWorkspace } from "./hooks/use-orbit.ts";
import { projectDeepLink } from "./lib/orbit.ts";
import { ConnectionActions, projectIcon } from "./components/common.tsx";
import {
  CaptureActions,
  ProjectResources,
} from "./components/project-resources.tsx";

export default function SearchProjects() {
  const { projects, loading, error, refresh } = useWorkspace();
  const connectionActions = <ConnectionActions refresh={refresh} />;
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search projects by name, status, or description"
    >
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.MagnifyingGlass}
        title={
          error
            ? "Could Not Load Projects"
            : loading
              ? "Loading Projects"
              : "No Projects Found"
        }
        description={error}
        actions={<ActionPanel>{connectionActions}</ActionPanel>}
      />
      {projects.map((project) => {
        const url = projectDeepLink(project.id);
        return (
          <List.Item
            key={project.id}
            id={project.id}
            title={project.name}
            subtitle={project.description ?? undefined}
            icon={projectIcon(project)}
            keywords={[project.status, project.description ?? ""]}
            accessories={[
              ...(project.has_local_copy
                ? [
                    {
                      icon: Icon.Folder,
                      tooltip: "Has a local folder",
                    },
                  ]
                : []),
              { text: project.status },
            ]}
            actions={
              <ActionPanel>
                <Action.Open
                  title="Open in Orbit"
                  icon={Icon.AppWindow}
                  target={url}
                />
                <Action.Push
                  title="Project Actions"
                  icon={Icon.Folder}
                  target={<ProjectResources project={project} />}
                />
                <CaptureActions projectId={project.id} />
                <Action.CopyToClipboard
                  title="Copy Project Link"
                  content={url}
                />
                {connectionActions}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
