import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useState } from "react";
import { listCloudTasks, taskStatus } from "./drive";
import { usePromise } from "@raycast/utils";
import { displayError, reportFailure, webSession } from "./session";

export default function DownloadTasks() {
  const [page, setPage] = useState(1);
  const {
    data,
    error: failure,
    isLoading: busy,
    revalidate,
  } = usePromise(async (target: number) => listCloudTasks(await webSession(), target), [page], {
    onError: reportFailure,
  });
  const error = failure && displayError(failure);
  const items = busy ? [] : (data?.items ?? []);
  const hasNext = !busy && data?.hasNext;
  const actions = (
    <ActionPanel>
      <Action
        title="Refresh Tasks"
        icon={Icon.ArrowClockwise}
        onAction={() => void revalidate()}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {hasNext && (
        <Action
          icon={Icon.ArrowRight}
          title="Next Page"
          onAction={() => setPage(page + 1)}
          shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
        />
      )}
      {page > 1 && (
        <Action
          icon={Icon.ArrowLeft}
          title="Previous Page"
          onAction={() => setPage(page - 1)}
          shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
        />
      )}
    </ActionPanel>
  );

  return (
    <List isLoading={busy} searchBarPlaceholder={`Filter downloads on page ${page}…`} actions={actions}>
      <List.EmptyView
        title={
          busy
            ? "Loading Downloads…"
            : error
              ? "Could Not Load Downloads"
              : items.length
                ? "No Matching Tasks"
                : "No Downloads on This Page"
        }
        description={error ?? "Press ⌘R to refresh."}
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
