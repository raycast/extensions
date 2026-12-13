import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useRef, useState } from "react";
import { type Task, updateTask } from "./client";
import { describe, useDownloads } from "./downloads-api";
import { control, percentage, speed, transferSize } from "./display";
import { showCommand } from "./launch";

function TaskActions({
  task,
  refresh,
  configure,
  change,
}: {
  task?: Task;
  refresh: () => void;
  configure?: boolean;
  change?: (task: Task) => Promise<void>;
}) {
  const operation = task && control(task);
  const title =
    operation === "pause"
      ? "Pause Download"
      : task?.status === "error"
        ? "Retry Download"
        : task?.status === "ready"
          ? "Start Download"
          : "Resume Download";
  const config = (
    <Action
      title="Configure Gopeed"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );
  return (
    <ActionPanel>
      {configure && config}
      {task && operation && change && (
        <Action
          title={title}
          icon={operation === "pause" ? Icon.Pause : Icon.Play}
          onAction={() => change(task)}
        />
      )}
      {task?.file && <Action.ShowInFinder path={task.file} />}
      <Action
        title="Add Download"
        icon={Icon.Plus}
        onAction={() => showCommand("add-download")}
        shortcut={Keyboard.Shortcut.Common.New}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {!configure && config}
    </ActionPanel>
  );
}

export default function Downloads({
  launchContext,
}: LaunchProps<{ launchContext: { taskId?: string } }>) {
  const { data, error, isLoading, revalidate } = useDownloads();
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(launchContext?.taskId);
  const pending = useRef(new Set<string>());

  async function change(task: Task) {
    const op = control(task);
    if (!op || pending.current.has(task.id)) return;
    pending.current.add(task.id);
    try {
      await updateTask(getPreferenceValues<Preferences>(), task.id, op);
      await showToast({
        style: Toast.Style.Success,
        title: op === "pause" ? "Download Paused" : "Download Resumed",
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Update Download",
        message: error instanceof Error ? error.message : "Check Gopeed.",
      });
    } finally {
      pending.current.delete(task.id);
      revalidate();
    }
  }

  const tasks = error
    ? []
    : data?.filter(
        (t) =>
          filter === "all" ||
          (filter === "done" ? t.status === "done" : t.status !== "done"),
      );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search downloads by filename…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Show Downloads"
          value={filter}
          onChange={setFilter}
        >
          <List.Dropdown.Item
            title="All Downloads"
            value="all"
            icon={Icon.List}
          />
          <List.Dropdown.Item
            title="In Progress"
            value="active"
            icon={Icon.Download}
          />
          <List.Dropdown.Item
            title="Completed"
            value="done"
            icon={Icon.CheckCircle}
          />
        </List.Dropdown>
      }
      selectedItemId={selected}
      onSelectionChange={(id) => {
        if (id) setSelected(id);
      }}
    >
      {tasks?.length
        ? tasks.map((task) => {
            const stage = describe(task.status);
            const currentSpeed = speed(task);
            const percent = percentage(task);
            const tag =
              task.status === "running"
                ? (percent ?? stage.title)
                : stage.title;
            return (
              <List.Item
                key={task.id}
                id={task.id}
                title={task.name}
                keywords={[stage.title]}
                icon={{ source: stage.icon, tintColor: stage.color }}
                subtitle={transferSize(task)}
                accessories={[
                  ...(currentSpeed ? [{ text: currentSpeed }] : []),
                  {
                    tag: { value: tag, color: stage.color },
                    tooltip: stage.title + (percent ? " · " + percent : ""),
                  },
                ]}
                actions={
                  <TaskActions
                    task={task}
                    change={change}
                    refresh={revalidate}
                  />
                }
              />
            );
          })
        : !isLoading && (
            <List.EmptyView
              icon={error ? Icon.ExclamationMark : Icon.Download}
              title={
                error
                  ? "Gopeed Unavailable"
                  : filter === "done"
                    ? "No Completed Downloads"
                    : filter === "active"
                      ? "No Active Downloads"
                      : "No Downloads"
              }
              description={
                error?.message ?? "Add a link to start a download in Gopeed."
              }
              actions={<TaskActions refresh={revalidate} configure={!!error} />}
            />
          )}
    </List>
  );
}
