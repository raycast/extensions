import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { basename } from "node:path";
import { useRef, useState } from "react";
import { moveDownload } from "./move";

export function MoveForm({ paths, onMoved }: { paths: string[]; onMoved?: (paths: string[]) => void }) {
  const { pop } = useNavigation();
  const [pending, setPending] = useState(paths);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function move({ folder }: { folder: string[] }) {
    if (running.current || !pending.length) return;
    if (!folder?.length) {
      await showToast(Toast.Style.Failure, "Choose a Destination Folder");
      return;
    }
    running.current = true;
    setBusy(true);
    const moved: string[] = [];
    const failed: string[] = [];
    let firstError: unknown;
    try {
      for (const path of pending) {
        try {
          await moveDownload(path, folder[0]);
          moved.push(path);
        } catch (error) {
          failed.push(path);
          if (failed.length === 1) firstError = error;
        }
      }
      setPending(failed);
      if (moved.length) onMoved?.(moved);
      if (failed.length) {
        await showFailureToast(firstError, {
          title: failed.length === 1 ? "Could Not Move Item" : "Could Not Move " + failed.length + " Items",
          message: basename(failed[0]) + ": " + (firstError instanceof Error ? firstError.message : String(firstError)),
        });
      } else {
        if (onMoved) pop();
        await showToast(Toast.Style.Success, "Moved to " + basename(folder[0]));
      }
    } finally {
      setBusy(false);
      running.current = false;
    }
  }
  return (
    <Form
      isLoading={busy}
      actions={
        pending.length ? (
          <ActionPanel>
            <Action.SubmitForm title="Paste in Selected Folder" onSubmit={move} />
          </ActionPanel>
        ) : undefined
      }
    >
      {pending.length ? (
        <>
          <Form.Description title="Move" text={pending.map((path) => basename(path)).join("\n")} />
          <Form.FilePicker
            id="folder"
            title="Destination"
            canChooseDirectories
            canChooseFiles={false}
            allowMultipleSelection={false}
          />
          <Form.Description text="Choose a folder and paste to move. Existing files are never replaced. Go back to cancel." />
        </>
      ) : (
        <Form.Description text="Move complete." />
      )}
    </Form>
  );
}
