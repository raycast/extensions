import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { completeTask, getProjects, getTasks, isOpenTask, projectTitle, Task, taskUrl } from "./api";

const completeShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "e" },
  Windows: { modifiers: ["ctrl"], key: "e" },
};

export default function SearchTasks() {
  const [projectId, setProjectId] = useState<string>("");
  const { data: projects, isLoading: isLoadingProjects } = useCachedPromise(getProjects, [1]);
  const {
    data: tasks,
    isLoading: isLoadingTasks,
    pagination,
    mutate,
  } = useCachedPromise(
    (projectId: string) =>
      async ({ cursor }: { cursor?: string }) => {
        const page = await getTasks(projectId, cursor);
        return { data: page.items.filter(isOpenTask), hasMore: page.hasMore, cursor: page.nextCursor ?? undefined };
      },
    [projectId],
    { execute: projectId !== "" },
  );

  // The dropdown sets the project right after the projects load. Keep loading until then.
  const isLoading = isLoadingProjects || isLoadingTasks || (projectId === "" && Boolean(projects?.length));

  async function complete(task: Task) {
    try {
      await mutate(completeTask(projectId, task.id), {
        optimisticUpdate: (data) => data?.filter((item) => item.id !== task.id),
      });
      await showToast({ style: Toast.Style.Success, title: "Completed task" });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to complete task" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter tasks"
      searchBarAccessory={
        <List.Dropdown tooltip="Select Project" storeValue onChange={setProjectId}>
          {projects?.map((project) => (
            <List.Dropdown.Item
              key={project.id}
              title={projectTitle(project)}
              value={project.id}
              icon={project.icon?.value ?? Icon.List}
            />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={projectId ? "No open tasks" : "No project"}
        description={projectId ? "This project has no open tasks." : "Open a project in Taskade, then try again."}
      />
      {tasks?.map((task) => {
        const url = taskUrl(projectId, task.id);
        return (
          <List.Item
            key={task.id}
            icon={Icon.Circle}
            title={task.text ?? ""}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in Taskade" url={url} />
                <Action
                  title="Complete Task"
                  icon={Icon.CheckCircle}
                  shortcut={completeShortcut}
                  onAction={() => complete(task)}
                />
                <Action.CopyToClipboard title="Copy Link" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
