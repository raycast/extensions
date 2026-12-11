import { showToast, Toast, List, popToRoot, Action, ActionPanel, Icon, Color } from "@raycast/api";
import { useState, useEffect } from "react";
import { deleteTask, getActiveTasks, getAllProjects, getTasksForProject, markTaskAsDone, updateTask } from "./api";
import ProjectsDropdown from "./components/ProjectsDropdown";
import { Task } from "./types/types";
import Details from "./components/Details";
import AddTaskAdvanced from "./addTaskAdvanced";

const ListActiveTasks = () => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Set<string>>(new Set([]));

  useEffect(() => {
    let stop = false;
    (async () => {
      if (stop) {
        return;
      }
      await getTasks();
      if (stop) {
        return;
      }
      await getProjects();
    })();

    return () => {
      stop = true;
    };
  }, []);

  const showCustomToast = async (title: string, style: Toast.Style, message: string) => {
    await showToast({
      title: title,
      style: style,
      message: message,
    });
  };

  const getTasks = async () => {
    try {
      const data = await getActiveTasks();
      setTasks(data);
    } catch (error) {
      showCustomToast("Error", Toast.Style.Failure, `${error}`);
      popToRoot();
    }
  };

  const getProjects = async () => {
    try {
      const data = await getAllProjects();
      setProjects(data);
    } catch (error) {
      showCustomToast("Error", Toast.Style.Failure, `${error}`);
    }
  };

  const filterByProject = async (project: string) => {
    if (project === "All") {
      return getTasks();
    } else {
      try {
        console.log(`project changed to ${project}`);
        const data = await getTasksForProject(project);
        console.log(data);
        setTasks(data);
      } catch (error) {
        showCustomToast("Error", Toast.Style.Failure, `${error}`);
      }
    }
  };

  const markTaskAsDoneAndUpdateList = async (taskUuid: string) => {
    await markTaskAsDone(taskUuid);
    await getTasks();
    showCustomToast("Success", Toast.Style.Success, "Task marked as done");
  };

  const onProjectChange = (newValue: string) => {
    filterByProject(newValue);
  };

  const deleteAndUpdateList = async (uuid: string) => {
    await deleteTask(uuid);
    await getTasks();
    showCustomToast("Success", Toast.Style.Success, "Task Deleted");
  };

  const startOrStopTask = async (task: Task) => {
    const action = task.tags && Array.from(task.tags).includes("next") ? "-next" : "+next";
    await updateTask(task.uuid, undefined, undefined, [action]);
    await getTasks();
  };

  const isTaskInProgress = (task: Task): boolean =>
    Boolean(task.start) || Boolean(task.tags && Array.from(task.tags).includes("next"));

  return (
    <List
      navigationTitle="Tasks"
      searchBarAccessory={<ProjectsDropdown projects={projects} onProjectChange={onProjectChange} />}
    >
      {tasks.length === 0 ? (
        <List.EmptyView
          title="No Tasks Found"
          description="make sure you have added at least one task."
          actions={
            <ActionPanel>
              <Action.Push key="newTask" title="Add a New Task" target={<AddTaskAdvanced />} />
            </ActionPanel>
          }
        />
      ) : (
        tasks.map((task) => {
          const inProgress = isTaskInProgress(task);
          return (
            <List.Item
              id={task.uuid}
              keywords={[task.tags ? [...task.tags].join(" ") : "", task.project || ""]}
              icon={inProgress ? { source: Icon.Clock, tintColor: Color.Green } : Icon.Circle}
              title={task.description}
              key={task.uuid}
              accessories={[
                ...(inProgress ? [{ tag: { value: "In Progress", color: Color.Green } }] : []),
                ...(task.project ? [{ text: task.project }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action.Push key="Details" title="Details" target={<Details task={task} />} />
                  <Action title="Mark as Done" onAction={() => markTaskAsDoneAndUpdateList(task.uuid)} />
                  <Action
                    key="start"
                    title={task.tags && Array.from(task.tags).includes("next") ? "Stop" : "Start"}
                    shortcut={{ modifiers: ["ctrl"], key: "s" }}
                    onAction={() => startOrStopTask(task)}
                  />
                  <Action
                    key="delete"
                    title="Delete"
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => deleteAndUpdateList(task.uuid)}
                  />
                  <Action.Push
                    key="new"
                    title="Add New Task"
                    target={<AddTaskAdvanced />}
                    shortcut={{ modifiers: ["cmd"], key: "n" }}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
};

export default ListActiveTasks;
