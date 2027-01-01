import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Toast,
  clearSearchBar,
  launchCommand,
  LaunchType,
  showToast,
  useNavigation,
  confirmAlert,
  closeMainWindow,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import { useCachedState, useLocalStorage, showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";

import { Client, Project, Task, TimeEntry, TimeEntryMetaData, createTimeEntry, createTask } from "@/api";
import { showClientsInForm, showProjectsInForm, showTasksInForm, showTagsInForm } from "@/helpers/preferences";
import { useClients, useMe, useProjects, useTags, useTasks, useWorkspaces } from "@/hooks";

interface EntryDefaults {
  description: string;
  clientId?: number;
  projectId?: number;
  taskId?: number;
  tags: string[];
  billable: boolean;
}

interface CreateTimeEntryFormParams {
  revalidateRunningTimeEntry: () => void;
  revalidateTimeEntries: () => void;
  initialValues?: TimeEntry & TimeEntryMetaData;
  /**
   * When true, close the Raycast window outright after a successful submit
   * (used by the standalone "Quickstart New Timer" command). When false — the
   * default for the time-entries list — pop back to the list instead.
   */
  closeWindowOnSubmit?: boolean;
}

/** Upper bound for the custom back-date offset: one day, in minutes. */
const MAX_START_OFFSET_MINUTES = 24 * 60;

function CreateTimeEntryForm({
  revalidateRunningTimeEntry,
  revalidateTimeEntries,
  initialValues,
  closeWindowOnSubmit = false,
}: CreateTimeEntryFormParams) {
  const navigation = useNavigation();
  const { me, isLoadingMe } = useMe();
  const { workspaces, isLoadingWorkspaces } = useWorkspaces();
  const { clients, isLoadingClients } = showClientsInForm ? useClients() : { clients: [], isLoadingClients: false };
  const { projects, isLoadingProjects } = showProjectsInForm
    ? useProjects()
    : { projects: [], isLoadingProjects: false };
  const { tasks, isLoadingTasks, revalidateTasks } = showTasksInForm
    ? useTasks()
    : { tasks: [], isLoadingTasks: false, revalidateTasks: () => {} };
  const { tags, isLoadingTags } = showTagsInForm ? useTags() : { tags: [], isLoadingTags: false };

  const [preferredWorkspace, setSelectedWorkspace] = useCachedState<number>("defaultWorkspace");
  const [changedWorkspace, setChangedWorkspace] = useState(false);
  const requestedWorkspace = (!changedWorkspace && initialValues?.workspace_id) || preferredWorkspace;
  const selectedWorkspace =
    workspaces.find((w) => w.id === requestedWorkspace)?.id ?? me?.default_workspace_id ?? workspaces.at(0)?.id;
  const {
    value: defaults,
    setValue: setDefaults,
    isLoading: loadingDefaults,
  } = useLocalStorage<Record<string, EntryDefaults>>("time-entry-defaults", {});
  const defaultsKey = me && selectedWorkspace ? `${me.id}:${selectedWorkspace}` : undefined;
  const [loadedKey, setLoadedKey] = useState<string>();
  const [description, setDescription] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client>();
  const [selectedProject, setSelectedProject] = useState<Project>();
  const [selectedTask, setSelectedTask] = useState<Task>();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [billable, setBillable] = useState(false);
  const isLoading =
    isLoadingMe ||
    isLoadingWorkspaces ||
    isLoadingClients ||
    isLoadingProjects ||
    isLoadingTasks ||
    isLoadingTags ||
    loadingDefaults;

  // Hydrate once per workspace. Background refreshes must not overwrite edits.
  useEffect(() => {
    if (isLoading || !defaultsKey || loadedKey === defaultsKey) return;
    const entry = changedWorkspace ? undefined : initialValues;
    const saved = entry ? undefined : defaults?.[defaultsKey];
    const project = projects.find(
      (p) =>
        p.workspace_id === selectedWorkspace &&
        p.status !== "archived" &&
        p.id === (entry?.project_id ?? saved?.projectId),
    );
    const client = clients.find(
      (c) =>
        c.wid === selectedWorkspace &&
        !c.archived &&
        (project ? c.id === project.client_id : entry ? c.name === entry.client_name : c.id === saved?.clientId),
    );
    const task =
      project && tasks.find((t) => t.project_id === project.id && t.id === (entry?.task_id ?? saved?.taskId));
    const names = entry?.tags ?? saved?.tags ?? [];
    setDescription(entry?.description ?? saved?.description ?? "");
    setSelectedClient(client);
    setSelectedProject(project);
    setSelectedTask(task);
    setSelectedTags(
      tags.filter((tag) => tag.workspace_id === selectedWorkspace && names.includes(tag.name)).map((tag) => tag.name),
    );
    setBillable(entry?.billable ?? saved?.billable ?? false);
    setLoadedKey(defaultsKey);
  }, [
    isLoading,
    defaultsKey,
    loadedKey,
    changedWorkspace,
    initialValues,
    defaults,
    selectedWorkspace,
    projects,
    clients,
    tasks,
    tags,
  ]);

  async function updateDefaults(clear: boolean) {
    if (!defaultsKey) return;
    if (defaults?.[defaultsKey]) {
      const confirmed = await confirmAlert({
        title: clear ? "Clear Defaults?" : "Replace Defaults?",
        message: "This will " + (clear ? "remove" : "replace") + " the saved time entry defaults for this workspace.",
        primaryAction: { title: clear ? "Clear Defaults" : "Replace Defaults", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
    }
    const next = { ...defaults };
    if (clear) delete next[defaultsKey];
    else
      next[defaultsKey] = {
        description,
        clientId: selectedClient?.id,
        projectId: selectedProject?.id,
        taskId: selectedTask?.id,
        tags: selectedTags,
        billable: ((isWorkspacePremium || selectedProject?.billable) && billable) || false,
      };
    // useLocalStorage reports write failures itself and resolves even on failure.
    await setDefaults(next);
  }

  const [startTimeOffset, setStartTimeOffset] = useState("0");
  const [customOffset, setCustomOffset] = useState("");
  const [customOffsetError, setCustomOffsetError] = useState<string | undefined>();

  const [taskSearch, setTaskSearch] = useState("");

  // The custom offset is free text, so it has to be validated: a negative value would
  // start the timer in the future, and an oversized one makes the Date invalid and
  // toISOString() throw.
  function resolveStartOffset() {
    if (startTimeOffset !== "custom") return parseInt(startTimeOffset, 10);
    const minutes = Number(customOffset);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_START_OFFSET_MINUTES) {
      setCustomOffsetError(`Enter a whole number of minutes between 0 and ${MAX_START_OFFSET_MINUTES}`);
      return null;
    }
    setCustomOffsetError(undefined);
    return minutes;
  }

  async function handleSubmit(values: { description: string; billable?: boolean }) {
    const startTimeOffset = resolveStartOffset();
    if (startTimeOffset === null) return;

    const workspaceId = selectedProject?.workspace_id ?? selectedWorkspace;

    if (!workspaceId) {
      await showToast(Toast.Style.Failure, "Failed to start time entry");
      return;
    }

    try {
      await showToast(Toast.Style.Animated, "Starting time entry...");

      await createTimeEntry({
        ...values,
        projectId: showProjectsInForm ? selectedProject?.id : undefined,
        workspaceId,
        tags: showTagsInForm ? selectedTags : [],
        taskId: showTasksInForm ? selectedTask?.id : undefined,
        startTimeOffset,
      });
    } catch {
      await showToast(Toast.Style.Failure, "Failed to start time entry");
      return;
    }

    // The entry is created; post-success UI lives outside the try so a window/HUD
    // hiccup can't surface a misleading "Failed to start time entry" toast.
    revalidateRunningTimeEntry();
    revalidateTimeEntries();
    launchCommand({ name: "menuBar", type: LaunchType.Background }).catch(() => {});

    if (closeWindowOnSubmit) {
      // Quickstart command: the form is the root view, so close the window outright.
      await closeMainWindow({ popToRootType: PopToRootType.Immediate });
      await showHUD("Started time entry");
    } else {
      // Launched from the time-entries list: return to it instead of closing.
      // clearSearchBar only applies to that list view, not the standalone form.
      navigation.pop();
      await clearSearchBar();
      await showToast(Toast.Style.Success, "Started time entry");
    }
  }

  const isWorkspacePremium = useMemo(() => {
    return workspaces.find((workspace) => workspace.id === selectedWorkspace)?.premium;
  }, [workspaces, selectedWorkspace]);

  const filteredClients = useMemo(() => {
    if (!showClientsInForm) return [];
    if (selectedProject) return clients.filter((client) => !client.archived && client.id === selectedProject.client_id);
    else
      return clients.filter((client) => !client.archived && (client.wid === selectedWorkspace || !selectedWorkspace));
  }, [projects, selectedWorkspace, selectedProject, showClientsInForm, clients]);

  const filteredProjects = useMemo(() => {
    if (!showProjectsInForm) return [];
    if (selectedClient)
      return projects.filter((project) => project.client_id === selectedClient.id && project.status != "archived");
    else
      return projects.filter(
        (project) => (project.workspace_id === selectedWorkspace || !selectedWorkspace) && project.status != "archived",
      );
  }, [projects, selectedWorkspace, selectedClient, showProjectsInForm]);

  const filteredTasks = useMemo(() => {
    if (!showTasksInForm) return [];
    if (selectedProject) return tasks.filter((task) => task.project_id === selectedProject.id);
    else if (selectedClient)
      return tasks.filter(
        (task) => task.project_id === projects.find((project) => project.client_id === selectedClient.id)?.id,
      );
    else return tasks.filter((task) => task.workspace_id === selectedWorkspace || !selectedWorkspace);
  }, [tasks, selectedWorkspace, selectedClient, selectedProject, showTasksInForm]);

  const onWorkspaceChange = (workspaceId: string) => {
    const workspace = workspaces.find((workspace) => workspace.id === parseInt(workspaceId));
    if (!workspace || workspace.id === selectedWorkspace) return;
    setChangedWorkspace(true);
    setSelectedWorkspace(workspace.id);
  };

  const onProjectChange = (projectId: string) => {
    const project = projects.find((project) => project.id === parseInt(projectId));
    if (project?.id === selectedProject?.id) return;
    setSelectedProject(project);
    setSelectedTask(undefined);
  };

  const onTaskChange = async (taskId: string) => {
    if (taskId == "new_task") {
      const newTaskName = taskSearch;
      setTaskSearch("");
      if (await confirmAlert({ title: "Create new task?", message: "Task name: " + newTaskName })) {
        const toast = await showToast(Toast.Style.Animated, "Creating task...");
        try {
          if (!selectedWorkspace) throw Error("Workspace ID is undefined.");
          if (!selectedProject) throw Error("Workspace ID is undefined.");
          const newTask = await createTask(selectedWorkspace, selectedProject.id, newTaskName);
          revalidateTasks();
          setSelectedTask(newTask);
          toast.style = Toast.Style.Success;
          toast.title = "Created task";
        } catch (error) {
          await toast.hide();
          await showFailureToast(error);
        }
      } else {
        setSelectedTask(undefined);
      }
    } else {
      const task = tasks.find((task) => task.id === parseInt(taskId));
      setSelectedTask(task);
    }
  };

  if (loadedKey !== defaultsKey || !defaultsKey || selectedWorkspace === undefined) {
    return (
      <Form isLoading={isLoading || !!defaultsKey}>
        {!isLoading && !defaultsKey && (
          <Form.Description text="No workspace available. Check your Toggl account and try again." />
        )}
      </Form>
    );
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Time Entry" onSubmit={handleSubmit} />
          <ActionPanel.Submenu title="Time Entry Defaults" icon={Icon.Gear}>
            <Action
              title="Save as Defaults"
              style={defaults?.[defaultsKey] ? Action.Style.Destructive : Action.Style.Regular}
              icon={Icon.SaveDocument}
              onAction={() => updateDefaults(false)}
            />
            {defaults?.[defaultsKey] && (
              <Action
                title="Clear Defaults"
                style={Action.Style.Destructive}
                icon={Icon.Trash}
                onAction={() => updateDefaults(true)}
              />
            )}
          </ActionPanel.Submenu>
        </ActionPanel>
      }
    >
      {workspaces.length > 1 && (
        <Form.Dropdown
          id="workspace"
          title="Workspace"
          value={selectedWorkspace.toString()}
          onChange={onWorkspaceChange}
        >
          {workspaces.map((workspace) => (
            <Form.Dropdown.Item key={workspace.id} value={workspace.id.toString()} title={workspace.name} />
          ))}
        </Form.Dropdown>
      )}

      <Form.TextField id="description" title="Description" autoFocus value={description} onChange={setDescription} />

      {showClientsInForm && (
        <Form.Dropdown
          id="client"
          title="Client"
          value={selectedClient?.id.toString() ?? "-1"}
          onChange={(clientId) =>
            setSelectedClient(
              clientId === "-1" ? undefined : clients.find((client) => client.id === parseInt(clientId)),
            )
          }
        >
          {!isLoadingClients && (
            <>
              <Form.Dropdown.Item key="-1" value="-1" title={"No Client"} />
              {filteredClients.map((client) => (
                <Form.Dropdown.Item key={client.id} value={client.id.toString()} title={client.name} />
              ))}
            </>
          )}
        </Form.Dropdown>
      )}

      {showProjectsInForm && (
        <>
          <Form.Dropdown
            id="project"
            title="Project"
            value={selectedProject?.id.toString() ?? "-1"}
            onChange={onProjectChange}
          >
            {!isLoadingProjects && (
              <>
                <Form.Dropdown.Item key="-1" value="-1" title={"No Project"} icon={Icon.Circle} />
                {filteredProjects.map((project) => (
                  <Form.Dropdown.Item
                    key={project.id}
                    value={project.id.toString()}
                    title={project.name}
                    icon={{ source: Icon.Circle, tintColor: project.color }}
                  />
                ))}
              </>
            )}
          </Form.Dropdown>

          {selectedProject && showTasksInForm && (
            <Form.Dropdown
              id="task"
              title="Task"
              onChange={onTaskChange}
              value={filteredTasks.length > 0 ? (selectedTask?.id.toString() ?? "-1") : undefined}
              onSearchTextChange={setTaskSearch}
              onBlur={() => setTaskSearch("")}
            >
              {!isLoadingTasks && (
                <>
                  <Form.Dropdown.Item value="-1" title={"No task"} icon={Icon.Circle} />
                  {filteredTasks.map((task) => (
                    <Form.Dropdown.Item key={task.id} value={task.id.toString()} title={task.name} icon={Icon.Circle} />
                  ))}
                  {taskSearch !== "" && (
                    <Form.Dropdown.Item value="new_task" title={taskSearch} icon={Icon.PlusCircle} />
                  )}
                </>
              )}
            </Form.Dropdown>
          )}
        </>
      )}

      {showTagsInForm && (
        <Form.TagPicker id="tags" title="Tags" onChange={setSelectedTags} value={selectedTags}>
          {tags
            .filter((tag) => tag.workspace_id === selectedWorkspace)
            .map((tag) => (
              <Form.TagPicker.Item key={tag.id} value={tag.name.toString()} title={tag.name} />
            ))}
        </Form.TagPicker>
      )}

      <Form.Dropdown id="startTimeOffset" title="Start Time" value={startTimeOffset} onChange={setStartTimeOffset}>
        <Form.Dropdown.Item value="0" title="Now" icon={Icon.Clock} />
        <Form.Dropdown.Item value="5" title="5 minutes ago" icon={Icon.Clock} />
        <Form.Dropdown.Item value="10" title="10 minutes ago" icon={Icon.Clock} />
        <Form.Dropdown.Item value="15" title="15 minutes ago" icon={Icon.Clock} />
        <Form.Dropdown.Item value="custom" title="Custom..." icon={Icon.Clock} />
      </Form.Dropdown>

      {startTimeOffset === "custom" && (
        <Form.TextField
          id="customOffset"
          title="Custom Offset (minutes)"
          placeholder="e.g. 20"
          value={customOffset}
          error={customOffsetError}
          onChange={(value) => {
            setCustomOffset(value);
            if (customOffsetError) setCustomOffsetError(undefined);
          }}
        />
      )}

      {(isWorkspacePremium || selectedProject?.billable) && (
        <Form.Checkbox id="billable" label="Billable" value={billable} onChange={setBillable} />
      )}
    </Form>
  );
}

export default CreateTimeEntryForm;
