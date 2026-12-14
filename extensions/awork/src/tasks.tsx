import { Action, ActionPanel, Icon, launchCommand, LaunchProps, LaunchType, List, LocalStorage } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { getProjects, getTasks, task } from "./composables/FetchData";
import { getTokens, onTokenChange } from "./composables/WebClient";
import EditTask from "./editTask";

const Actions = (props: {
  taskId: string;
  taskKey: string | undefined;
  isBillable: boolean | undefined;
  projectId?: string;
  typeOfWorkId: string | undefined;
  parentId: string | undefined;
  onUpdated: () => void | Promise<void>;
}) => {
  const { data: BaseUrl } = useCachedPromise(() => LocalStorage.getItem<string>("URL"));

  return (
    <ActionPanel>
      <Action.OpenInBrowser url={`${BaseUrl}/tasks/${props.taskKey ?? props.taskId}`} />
      <Action.CopyToClipboard
        title={"Copy URL to Clipboard"}
        content={`${BaseUrl}/tasks/${props.taskKey ?? props.taskId}`}
      />
      <Action.Push
        icon={Icon.Pencil}
        title="Edit Task"
        shortcut={{
          macOS: { modifiers: ["ctrl"], key: "e" },
          Windows: { modifiers: ["ctrl"], key: "e" },
        }}
        target={<EditTask taskId={props.taskId} onUpdated={props.onUpdated} />}
      />
      {props.projectId && !props.parentId && (
        <Action
          icon={Icon.Plus}
          title="Create Subtask"
          shortcut={{
            macOS: { modifiers: ["ctrl"], key: "c" },
            Windows: { modifiers: ["ctrl"], key: "c" },
          }}
          onAction={async () => {
            try {
              await launchCommand({
                name: "createTask",
                type: LaunchType.UserInitiated,
                context: {
                  projectId: props.projectId,
                  parentTaskId: props.taskId,
                },
              });
            } catch (error) {
              showFailureToast("Failed to launch task creation", error as Error);
            }
          }}
        />
      )}
      <Action.CopyToClipboard
        title={"Copy Task ID"}
        content={props.taskKey ?? props.taskId}
        shortcut={{
          macOS: { modifiers: ["ctrl"], key: "i" },
          Windows: { modifiers: ["ctrl"], key: "i" },
        }}
      />
      <Action
        icon={Icon.Clock}
        title="Log Time"
        shortcut={{
          macOS: { modifiers: ["ctrl", "cmd"], key: "enter" },
          Windows: { modifiers: ["ctrl", "alt"], key: "enter" },
        }}
        onAction={async () => {
          try {
            await launchCommand({
              name: "logTime",
              type: LaunchType.UserInitiated,
              context: {
                taskId: props.taskId,
                projectId: props.projectId,
                typeOfWorkId: props.typeOfWorkId,
                isBillable: props.isBillable,
              },
            });
          } catch (error) {
            showFailureToast(error, { title: "Failed to launch time logging" });
          }
        }}
      />
    </ActionPanel>
  );
};

const TaskItem = (props: { task: task; onUpdated: () => void | Promise<void> }) => {
  const subtitle = props.task.projectId ? props.task.project?.name : "Private task";
  let icon;
  switch (props.task.taskStatus.type) {
    case "todo":
      icon = "icon_todo.png";
      break;
    case "progress":
      icon = "icon_progress.png";
      break;
    case "stuck":
      icon = "icon_stuck.png";
      break;
    case "review":
      icon = "icon_review.png";
      break;
    case "done":
      icon = "icon_done.png";
      break;
    default:
      icon = Icon.Document;
  }
  if (props.task.taskStatus.icon === "circle_without_color") {
    icon = "icon_blank.png";
  }
  return (
    <List.Item
      icon={{ source: icon }}
      title={props.task.name}
      subtitle={subtitle}
      keywords={[subtitle ?? "", props.task.id]}
      // Tasks without a key (private tasks) intentionally show no identifier; their UUID
      // stays searchable through keywords and copyable through "Copy Task ID".
      accessories={props.task.taskIdentifier ? [{ text: props.task.taskIdentifier }] : undefined}
      actions={
        <Actions
          taskId={props.task.id}
          projectId={props.task.projectId}
          typeOfWorkId={props.task.typeOfWorkId}
          taskKey={props.task.taskIdentifier}
          // Private tasks are never billable. For project tasks without embedded project
          // data the default stays open, so Log Time resolves it from the project.
          isBillable={props.task.projectId ? props.task.project?.isBillableByDefault : false}
          parentId={props.task.parentId}
          onUpdated={props.onUpdated}
        />
      }
    />
  );
};

export default function Command(props: LaunchProps) {
  const { data: token, revalidate: revalidateToken } = usePromise(getTokens);

  useEffect(() => {
    return onTokenChange(revalidateToken);
  }, [revalidateToken]);
  const [searchText, setSearchText] = useState<string>("");
  const [projectId, setProjectId] = useState<string>("");
  const {
    data: tasks,
    pagination,
    isLoading: isLoadingTasks,
    revalidate: revalidateTasks,
  } = useCachedPromise(getTasks, [token?.accessToken as string, searchText, 100, projectId], {
    execute: !!token?.accessToken && !token.isExpired(),
  });
  const { data: projects, isLoading: isLoadingProjects } = useCachedPromise(
    getProjects,
    [token?.accessToken as string, "", 1000],
    {
      execute: !!token?.accessToken && !token.isExpired(),
      onData: () => {
        if (props.launchContext?.projectId) {
          setProjectId(props.launchContext.projectId);
        }
      },
    },
  );

  return (
    <List
      isLoading={isLoadingTasks}
      throttle
      pagination={pagination}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown
          isLoading={isLoadingProjects}
          tooltip={"Filter by project"}
          value={projectId}
          onChange={(newValue) => setProjectId(newValue)}
        >
          <List.Dropdown.Item title="All" value="" key="all" />
          <List.Dropdown.Item title="Private Tasks" value="private" />
          {projects &&
            Array.isArray(projects) &&
            projects.map((project) => <List.Dropdown.Item title={project.name} value={project.id} key={project.id} />)}
        </List.Dropdown>
      }
    >
      {tasks &&
        Array.isArray(tasks) &&
        tasks
          .filter((task) => !projectId || (projectId === "private" ? !task.projectId : task.projectId === projectId))
          .map((task) => <TaskItem key={task.id} task={task} onUpdated={revalidateTasks} />)}
    </List>
  );
}
