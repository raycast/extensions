import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { CloudTask, DriveError, listCloudTasks, taskStatus } from "./drive";
import { webSession } from "./session";

export default function DownloadTasks() {
  const [items, setItems] = useState<CloudTask[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string>();
  const lock = useRef(false);

  async function load(target: number) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await listCloudTasks(await webSession(), target);
      setItems(result.items);
      setHasNext(result.hasNext);
      setPage(target);
    } catch (err) {
      setItems([]);
      setHasNext(false);
      setError(err instanceof DriveError ? err.message : "无法读取下载任务，请重试。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    void load(1);
  }, []);

  const actions = (
    <ActionPanel>
      <Action
        title="刷新任务"
        icon={Icon.ArrowClockwise}
        onAction={() => load(page)}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {hasNext && (
        <Action title="下一页" onAction={() => load(page + 1)} shortcut={{ modifiers: ["cmd"], key: "arrowRight" }} />
      )}
      {page > 1 && (
        <Action title="上一页" onAction={() => load(page - 1)} shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }} />
      )}
    </ActionPanel>
  );

  return (
    <List
      navigationTitle={`115 下载任务 · 第 ${page} 页`}
      isLoading={busy}
      searchBarPlaceholder="筛选本页下载任务…"
      actions={actions}
    >
      <List.EmptyView
        title={busy ? "正在读取任务…" : error ? "读取失败" : items.length ? "没有匹配的任务" : "本页暂无下载任务"}
        description={error ?? "按 ⌘R 刷新任务"}
      />
      {items.map((task, index) => (
        <List.Item
          key={task.hash || index}
          title={task.name}
          icon={task.status === 2 ? Icon.CheckCircle : task.status === -1 ? Icon.ExclamationMark : Icon.Cloud}
          accessories={[{ text: taskStatus(task) }]}
          actions={actions}
        />
      ))}
    </List>
  );
}
