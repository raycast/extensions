import {
  Clipboard,
  launchCommand,
  LaunchProps,
  LaunchType,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { formatErrorMessage } from "./api/errors";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import { getStoredWorkspaceId } from "./hooks/useWorkspace";
import { fetchWorkspaceMetadata } from "./hooks/useWorkspaceMetadata";
import { cacheCreatedNote } from "./lib/cache";
import { getLocalToday } from "./lib/dates";
import { safeText } from "./lib/e2ee";
import { appendToPin, captureNote } from "./lib/notes";
import { confirmDailyCreation } from "./lib/ui";
import { getNoteWebUrl } from "./lib/urls";
import { ALL_WORKSPACES_ID, resolveCommandWorkspace } from "./lib/workspaces";

export default async function QuickNoteCommand(
  props: LaunchProps<{ arguments: Arguments.QuickNote }>,
) {
  const titleArg = (props.arguments.title || "").trim();
  const bodyArg = (props.arguments.body || "").trim();
  if (!titleArg) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Enter a note title, 'daily' or 'pin:'",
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
    const [meta, storedWsId] = await Promise.all([
      fetchWorkspaceMetadata(client.scope),
      getStoredWorkspaceId(),
    ]);

    const selection = {
      id: storedWsId === ALL_WORKSPACES_ID ? undefined : storedWsId,
      preferred: extPrefs.defaultWorkspace,
    };
    const targetWs = resolveCommandWorkspace(
      meta.workspaces,
      selection,
      props.arguments.workspace,
    );
    const day =
      titleArg.toLowerCase() === "daily" ? getLocalToday() : undefined;
    const pin = /^pin:/i.test(titleArg) ? titleArg.slice(4).trim() : undefined;
    if (pin === "") {
      if (client.isWorkspaceScopedToken)
        throw new Error("Appending requires an account-wide Full token.");
      await client.requireFeature("pins");
      await launchCommand({
        name: "notes",
        type: LaunchType.UserInitiated,
        context: {
          capture: {
            scope: client.scope,
            workspaceId: targetWs.id,
            body: bodyArg,
          },
        },
      });
      await toast.hide();
      return;
    }
    const result = pin
      ? await appendToPin(client, meta, targetWs.id, pin, bodyArg)
      : await captureNote(client, meta, targetWs, {
          title: titleArg,
          body: bodyArg,
          day,
          confirmDailyCreation,
        });
    if (!result) {
      await toast.hide();
      return;
    }
    const { note, outcome } = result;
    if (outcome === "created" || outcome === "ready")
      cacheCreatedNote(note, client.scope, selection);
    const url = getNoteWebUrl(extPrefs.serverUrl, note.id);
    toast.style = Toast.Style.Success;
    toast.title = pin
      ? `Appended to ${safeText(note.title, "pinned note")}`
      : !day
        ? `Saved note: ${safeText(note.title)}`
        : outcome === "appended"
          ? `Appended to Daily Note (${day})`
          : outcome === "exists"
            ? `Daily Note (${day}) exists`
            : `Daily Note ready (${day})`;
    toast.message = safeText(targetWs.name);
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
