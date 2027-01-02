import {
  Clipboard,
  List,
  getPreferenceValues,
  getSelectedText,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ServerUpdateRequiredError } from "./api/errors";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import { TaskForm } from "./components/TaskForm";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { useWorkspaceMetadata } from "./hooks/useWorkspaceMetadata";

async function readInitialTitle(
  source: Preferences.CreateTask["defaultTitle"],
): Promise<string> {
  if (!source || source === "none") return "";
  try {
    const text =
      source === "selection"
        ? await getSelectedText()
        : await Clipboard.readText();
    return (text ?? "").trim().split("\n")[0]?.slice(0, 200) ?? "";
  } catch {
    return "";
  }
}

export default function CreateTaskCommand() {
  const cmdPrefs = getPreferenceValues<Preferences.CreateTask>();
  // Hydrates workspaces, projects, sections & labels synchronously from Raycast Cache
  // and refreshes lightweight metadata asynchronously in the background — zero blocking screen!
  const {
    me,
    workspaces,
    projects,
    sections,
    labels,
    partitioner,
    hasCache,
    error,
    revalidate,
    isRefreshing,
  } = useWorkspaceMetadata();
  const wsState = useActiveWorkspace(workspaces, { allowAll: false });
  const { data: initialTitle = "" } = usePromise(
    readInitialTitle,
    [cmdPrefs.defaultTitle],
    {
      execute: Boolean(
        cmdPrefs.defaultTitle && cmdPrefs.defaultTitle !== "none",
      ),
    },
  );

  if (error instanceof ServerUpdateRequiredError) {
    return (
      <List
        isLoading={isRefreshing}
        searchBarPlaceholder="Update OpenTodo to create tasks…"
      >
        <OpenTodoErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  return (
    <TaskForm
      mode="create"
      initialTitle={initialTitle}
      me={me}
      workspaces={workspaces}
      requireWorkspaceChoice={wsState.ambiguousPreference}
      activeWorkspaceId={
        wsState.activeWorkspace?.id ?? partitioner.defaultWorkspaceId
      }
      projects={projects}
      sections={sections}
      labels={labels}
      partitioner={partitioner}
      isLoadingMetadata={!wsState.isLoaded || (!hasCache && isRefreshing)}
      metadataError={error}
      onRetryMetadata={revalidate}
      isRootCommand
      shouldCloseMainWindow={Boolean(cmdPrefs.shouldCloseMainWindow)}
    />
  );
}
