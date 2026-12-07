import { Clipboard, LaunchProps, open, showToast, Toast } from "@raycast/api";
import { formatErrorMessage } from "./api/errors";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import { getStoredWorkspaceId } from "./hooks/useWorkspace";
import { fetchWorkspaceMetadata } from "./hooks/useWorkspaceMetadata";
import { patchCachedSnapshot, readCachedMetadata } from "./lib/cache";
import { getLocalToday } from "./lib/dates";
import { getNoteWebUrl } from "./lib/urls";
import {
  ALL_WORKSPACES_ID,
  WorkspacePartitioner,
  findWorkspaceByNameOrId,
  getWriteWorkspaceId,
  resolveDefaultWorkspace,
} from "./lib/workspaces";

export default async function QuickNoteCommand(
  props: LaunchProps<{ arguments: Arguments.QuickNote }>,
) {
  const titleArg = (props.arguments.title || "").trim();
  const bodyArg = (props.arguments.body || "").trim();
  if (!titleArg) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Enter a note title or 'daily'",
    });
    return;
  }

  const extPrefs = getExtensionPreferences();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Saving note…",
  });

  try {
    const client = getOpenTodoClient();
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
    const targetWs =
      argWs ?? storedWs ?? prefWs ?? resolveDefaultWorkspace(meta.workspaces);
    const writeWsId = getWriteWorkspaceId(targetWs, {
      isScopedToken: client.isWorkspaceScopedToken,
    });

    if (titleArg.toLowerCase() === "daily") {
      const today = getLocalToday();
      const notes = await client.listNotes();
      const partitioner = new WorkspacePartitioner(
        meta.workspaces,
        meta.projects,
        [],
      );
      const wsId = targetWs?.id ?? partitioner.defaultWorkspaceId;
      const existingDaily = partitioner
        .filterNotes(notes, wsId)
        .find((n) => !n.deleted_at && n.day === today);

      let noteId: string;
      if (existingDaily) {
        if (bodyArg) {
          await client.appendNote(existingDaily.id, bodyArg);
        }
        noteId = existingDaily.id;
        toast.title = bodyArg
          ? `Appended to Daily Note (${today})`
          : `Daily Note (${today}) exists`;
      } else {
        const created = await client.createNote({
          title: `Daily Note · ${today}`,
          day: today,
          ...(bodyArg ? { description: bodyArg } : {}),
          ...(writeWsId ? { workspace_id: writeWsId } : {}),
        });
        patchCachedSnapshot((prev) => ({
          ...prev,
          notes: [created, ...prev.notes],
        }));
        noteId = created.id;
        toast.title = `Created Daily Note (${today})`;
      }

      const url = getNoteWebUrl(extPrefs.serverUrl, noteId);
      toast.style = Toast.Style.Success;
      toast.message = targetWs?.name;
      toast.primaryAction = {
        title: "Open in OpenTodo",
        onAction: () => open(url),
      };
      toast.secondaryAction = {
        title: "Copy Note URL",
        onAction: () => Clipboard.copy(url),
      };
      return;
    }

    const created = await client.createNote({
      title: titleArg,
      ...(bodyArg ? { description: bodyArg } : {}),
      ...(writeWsId ? { workspace_id: writeWsId } : {}),
    });
    patchCachedSnapshot((prev) => ({
      ...prev,
      notes: [created, ...prev.notes],
    }));

    const url = getNoteWebUrl(extPrefs.serverUrl, created.id);
    toast.style = Toast.Style.Success;
    toast.title = `Saved note: ${created.title}`;
    toast.message = targetWs?.name;
    toast.primaryAction = {
      title: "Open in OpenTodo",
      onAction: () => open(url),
    };
    toast.secondaryAction = {
      title: "Copy Note URL",
      onAction: () => Clipboard.copy(url),
    };
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to save note";
    toast.message = formatErrorMessage(err);
  }
}
