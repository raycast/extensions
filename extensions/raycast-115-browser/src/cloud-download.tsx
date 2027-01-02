import { Action, ActionPanel, Clipboard, Form, Icon } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { clipboardMagnet, DriveError, getMagnet, submitCloudTask, taskStatus, webAccount } from "./drive";
import { FolderPicker } from "./folder-picker";
import type { Destination } from "./session-store";
import { sessionStore, webSession } from "./session";
import DownloadTasks from "./download-tasks";

export default function CloudDownload() {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ hash: string; message: string }>();
  const [uid, setUID] = useState<string>();
  const [folder, setFolder] = useState<Destination>();
  const [ready, setReady] = useState(false);
  const [warning, setWarning] = useState<string>();
  const edited = useRef(false);
  const lock = useRef(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const account = webAccount(await webSession());
        if (!active) return;
        setUID(account);
        const saved = await sessionStore.getDestination(account);
        if (active) {
          setFolder(saved);
          setReady(true);
        }
      } catch (err) {
        if (active) setWarning(err instanceof DriveError ? err.message : "无法读取保存目录，请重新选择。");
      }
    }
    void restore();
    Clipboard.readText()
      .then((text) => {
        if (active && !edited.current) setInput(clipboardMagnet(text));
      })
      .catch(() => {
        /* Manual entry is still available. */
      });
    return () => {
      active = false;
    };
  }, []);

  let submitted = false;
  if (result) {
    try {
      submitted = getMagnet(input).hash === result.hash;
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
          ? "提交结果待确认，请查看下载任务，避免重复提交。"
          : receipt === "existing"
            ? "任务已存在，未重复提交。"
            : "115 已接收云下载任务。";
      setResult({ hash, message: task ? message + " " + taskStatus(task) : message });
    } catch (err) {
      setError(err instanceof DriveError ? err.message : "无法提交，请查看 115 下载任务。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Form
      navigationTitle="115 云下载"
      isLoading={busy || (!ready && !warning)}
      enableDrafts={false}
      actions={
        <ActionPanel>
          {ready && !submitted && <Action.SubmitForm title="提交到 115 云端" onSubmit={submit} />}
          {ready && <Action.Push title="查看下载任务" icon={Icon.List} target={<DownloadTasks />} />}
          {uid && !busy && (ready || warning) && (
            <Action.Push
              title="选择保存目录"
              icon={Icon.Folder}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              target={
                <FolderPicker
                  uid={uid}
                  initial={folder}
                  onSelect={(selected) => {
                    setFolder(selected);
                    setWarning(undefined);
                    setError(undefined);
                    setReady(true);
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
        title="磁力链接"
        placeholder="magnet:?xt=urn:btih:…"
        value={input}
        onChange={(value) => {
          edited.current = true;
          setInput(value);
          setError(undefined);
        }}
        error={error}
        autoFocus
      />
      <Form.Description
        title="保存到"
        text={warning ?? (ready ? (folder?.path ?? "115 默认云下载目录") : "正在读取目录…")}
      />
      {ready && <Form.Description text={submitted ? result!.message : "⌘D 选择保存目录，回车提交到 115 云端。"} />}
    </Form>
  );
}
