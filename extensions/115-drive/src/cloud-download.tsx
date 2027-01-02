import { Action, ActionPanel, Clipboard, Form, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { clipboardMagnet, DriveError, getMagnet, submitCloudTask, taskStatus, webAccount } from "./drive";
import { FolderPicker } from "./folder-picker";
import type { Destination } from "./session-store";
import { displayError, reportFailure, sessionStore, webSession } from "./session";
import DownloadTasks from "./download-tasks";

async function restoreDestination() {
  const uid = webAccount(await webSession());
  try {
    return { uid, folder: await sessionStore.getDestination(uid) };
  } catch {
    return { uid, warning: "Could not load the saved destination. Choose a folder again." };
  }
}

export default function CloudDownload() {
  const [input, setInput] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ hash: string; message: string }>();
  const lock = useRef(false);
  const {
    data: saved,
    error: restoreError,
    isLoading,
  } = usePromise(restoreDestination, [], { onError: reportFailure });
  const { data: prefill } = usePromise(async () => clipboardMagnet(await Clipboard.readText().catch(() => undefined)));
  const [selection, setSelection] = useState<{ folder?: Destination }>();
  const uid = saved?.uid;
  const folder = selection ? selection.folder : saved?.folder;
  const warning = restoreError ? displayError(restoreError) : selection ? undefined : saved?.warning;
  const ready = !!uid && !warning;
  const value = input ?? prefill ?? "";

  let submitted = false;
  if (result) {
    try {
      submitted = getMagnet(value).hash === result.hash;
    } catch {
      /* Validate edited input on submit. */
    }
  }

  async function submit({ magnet }: { magnet: string }) {
    if (lock.current || !ready || !uid) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const { hash } = getMagnet(magnet);
      if (hash === result?.hash) return;
      const { receipt, task } = await submitCloudTask(await webSession(uid), magnet, folder?.id);
      const message =
        receipt === "unknown"
          ? "Submission not confirmed. Check your tasks before trying again."
          : receipt === "existing"
            ? "This task already exists."
            : "115 accepted your download.";
      setResult({ hash, message: task ? message + " " + taskStatus(task) : message });
    } catch (err) {
      setError(err instanceof DriveError ? err.message : "Could not submit the link. Check View Download Tasks.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy || isLoading}
      enableDrafts={false}
      actions={
        <ActionPanel>
          {ready && !submitted && (
            <Action.SubmitForm icon={Icon.Cloud} title="Submit Cloud Download" onSubmit={submit} />
          )}
          {ready && <Action.Push title="View Download Tasks" icon={Icon.List} target={<DownloadTasks />} />}
          {uid && !busy && (ready || warning) && (
            <Action.Push
              title="Choose Destination"
              icon={Icon.Folder}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              target={
                <FolderPicker
                  uid={uid}
                  initial={folder}
                  onSelect={(selected) => {
                    setSelection({ folder: selected });
                    setError(undefined);
                  }}
                />
              }
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="magnet"
        title="Magnet Link"
        placeholder="magnet:?xt=urn:btih:…"
        value={value}
        onChange={(value) => {
          setInput(value);
          setError(undefined);
        }}
        error={error}
        autoFocus
      />
      <Form.Description
        title="Save To"
        text={warning ?? (ready ? (folder?.path ?? "Default download folder") : "Loading destination…")}
      />
      {ready && (
        <Form.Description
          text={submitted ? result!.message : "Press ⌘D to choose a folder or Return to submit the link to 115."}
        />
      )}
    </Form>
  );
}
