import {
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  LaunchProps,
  open,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { formatErrorMessage } from "./api/errors";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import { getStoredWorkspaceId } from "./hooks/useWorkspace";
import { fetchWorkspaceMetadata } from "./hooks/useWorkspaceMetadata";
import { patchCachedSnapshot, readCachedMetadata } from "./lib/cache";
import { executeQuickAdd } from "./lib/quick-add";
import { getTaskWebUrl } from "./lib/urls";
import {
  ALL_WORKSPACES_ID,
  WorkspacePartitioner,
  findWorkspaceByNameOrId,
  resolveDefaultWorkspace,
} from "./lib/workspaces";

const METADATA_STALE_MS = 5 * 60_000;

export default async function QuickAddCommand(
  props: LaunchProps<{ arguments: Arguments.QuickAdd }>,
) {
  const cmdPrefs = getPreferenceValues<Preferences.QuickAdd>();
  const extPrefs = getExtensionPreferences();
  const line = (props.arguments.text || props.fallbackText || "").trim();

  if (!line) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Enter a task description",
    });
    return;
  }

  if (cmdPrefs.closeMainWindow) {
    await closeMainWindow();
    await popToRoot({ clearSearchBar: true });
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Adding task…",
  });

  try {
    const client = getOpenTodoClient();
    // Use synchronous cached metadata when warm — zero wasted round-trips!
    const cachedMeta = readCachedMetadata();
    const [meta, storedWsId] = await Promise.all([
      cachedMeta && cachedMeta.workspaces.length > 0
        ? Promise.resolve(cachedMeta)
        : fetchWorkspaceMetadata(),
      getStoredWorkspaceId(),
    ]);

    const requestedWs = props.arguments.workspace?.trim();
    const argWs = requestedWs
      ? findWorkspaceByNameOrId(meta.workspaces, requestedWs)
      : undefined;
    if (requestedWs && !argWs) {
      throw new Error(
        `Workspace "${requestedWs}" not found. Available: ${meta.workspaces.map((w) => w.name).join(", ")}.`,
      );
    }
    const storedWs =
      storedWsId && storedWsId !== ALL_WORKSPACES_ID
        ? meta.workspaces.find((w) => w.id === storedWsId)
        : undefined;
    const prefWs = findWorkspaceByNameOrId(
      meta.workspaces,
      extPrefs.defaultWorkspace,
    );
    const targetWorkspace =
      argWs ?? storedWs ?? prefWs ?? resolveDefaultWorkspace(meta.workspaces);

    const partitioner = new WorkspacePartitioner(
      meta.workspaces,
      meta.projects,
      [],
    );
    const wsId = targetWorkspace?.id ?? partitioner.defaultWorkspaceId;
    const wsProjects = partitioner
      .filterProjects(meta.projects, wsId)
      .filter((p) => !p.deleted_at);
    const wsLabels = partitioner
      .filterLabels(meta.labels, wsId)
      .filter((l) => !l.deleted_at);

    const result = await executeQuickAdd(client, {
      line,
      description: props.arguments.description,
      workspace: targetWorkspace,
      workspaceProjects: wsProjects,
      workspaceLabels: wsLabels,
      dayPartsEnabled: Boolean(meta.me?.day_parts),
      defaultReminder: true,
    });

    // Update local snapshot cache immediately so opening My Tasks shows the new task on frame 0
    patchCachedSnapshot((prev) => ({
      ...prev,
      tasks: prev.tasks
        .filter((t) => t.id !== result.task.id)
        .concat(result.task),
    }));

    // Refresh metadata cache silently in background if stale
    if (cachedMeta && Date.now() - cachedMeta.updatedAt > METADATA_STALE_MS) {
      void fetchWorkspaceMetadata().catch(() => {});
    }

    const details: string[] = [];
    if (targetWorkspace) details.push(targetWorkspace.name);
    if (result.task.reused === "reopened")
      details.push("reopened on reusable list");
    if (result.task.reused === "open")
      details.push("already open on reusable list");
    if (result.createdLabels.length > 0)
      details.push(`+${result.createdLabels.length} label(s)`);
    if (result.createdReminders > 0)
      details.push(`+${result.createdReminders} reminder(s)`);
    if (result.loggedMinutes) details.push(`${result.loggedMinutes}m logged`);

    const taskUrl = getTaskWebUrl(extPrefs.serverUrl, result.task.id);
    toast.style = Toast.Style.Success;
    toast.title = result.task.reused
      ? `Reusable list: ${result.task.title}`
      : `Added: ${result.task.title}`;
    toast.message = details.join(" · ") || undefined;
    toast.primaryAction = {
      title: "Open in OpenTodo",
      shortcut: { modifiers: ["cmd", "shift"], key: "o" },
      onAction: () => open(taskUrl),
    };
    toast.secondaryAction = {
      title: "Copy Task URL",
      shortcut: { modifiers: ["cmd", "shift"], key: "c" },
      onAction: () => Clipboard.copy(taskUrl),
    };
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to add task";
    toast.message = formatErrorMessage(err);
  }
}
