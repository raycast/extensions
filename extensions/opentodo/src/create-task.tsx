import { Clipboard, getPreferenceValues, getSelectedText } from "@raycast/api";
import { useEffect, useState } from "react";
import { TaskForm } from "./components/TaskForm";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { useWorkspaceMetadata } from "./hooks/useWorkspaceMetadata";

interface CreateTaskPreferences {
  defaultTitle?: "none" | "clipboard" | "selection";
  shouldCloseMainWindow?: boolean;
}

export default function CreateTaskCommand() {
  const cmdPrefs = getPreferenceValues<CreateTaskPreferences>();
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
    isRefreshing,
  } = useWorkspaceMetadata();
  const wsState = useActiveWorkspace(workspaces, { allowAll: false });
  const [initialTitle, setInitialTitle] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    async function loadInitialTitle() {
      if (!cmdPrefs.defaultTitle || cmdPrefs.defaultTitle === "none") return;
      try {
        const text =
          cmdPrefs.defaultTitle === "selection"
            ? await getSelectedText()
            : await Clipboard.readText();
        if (!cancelled) {
          setInitialTitle(
            (text ?? "").trim().split("\n")[0]?.slice(0, 200) ?? "",
          );
        }
      } catch {
        // Ignore if selection/clipboard unavailable
      }
    }
    loadInitialTitle();
    return () => {
      cancelled = true;
    };
  }, [cmdPrefs.defaultTitle]);

  return (
    <TaskForm
      mode="create"
      initialTitle={initialTitle}
      me={me}
      workspaces={workspaces}
      activeWorkspaceId={
        wsState.activeWorkspace?.id ?? partitioner.defaultWorkspaceId
      }
      projects={projects}
      sections={sections}
      labels={labels}
      partitioner={partitioner}
      isLoadingMetadata={!hasCache && isRefreshing}
      isRootCommand
      shouldCloseMainWindow={Boolean(cmdPrefs.shouldCloseMainWindow)}
    />
  );
}
