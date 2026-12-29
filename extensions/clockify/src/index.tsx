import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  LocalStorage,
  LaunchProps,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import isEmpty from "lodash.isempty";
import useConfig from "./useConfig";
import {
  isInProgress,
  fetchActiveTimeEntry,
  getElapsedTime,
  getTimeEntries,
  stopCurrentTimer,
  addNewTimeEntry,
  getAllTimeEntriesFromLocalStorage,
  fetcher,
  dateDiffToString,
  resolveConfig,
  isProjectBillable,
} from "./utils";
import { TimeEntry, Project, Task, Tag } from "./types";
import { FormValidation, showFailureToast, useCachedState, useForm } from "@raycast/utils";

function OpenWebPage() {
  return <Action.OpenInBrowser title="Open Website" url="https://app.clockify.me" />;
}

function ToggleTags() {
  const [, setIsShowingTags] = useCachedState<boolean>("show-tags");
  return (
    <Action
      icon={Icon.Tag}
      title="Toggle Tags"
      onAction={() => setIsShowingTags((show) => !show)}
      shortcut={{ modifiers: ["cmd"], key: "t" }}
    />
  );
}

function useClock(entry: TimeEntry) {
  const [time, setTime] = useState(getElapsedTime(entry));

  useEffect(() => {
    const interval = setInterval(() => setTime(getElapsedTime(entry)), 1000);
    return () => clearInterval(interval);
  }, []);

  return time;
}

function ItemInProgress({ entry, updateTimeEntries }: { entry: TimeEntry; updateTimeEntries: () => void }) {
  const [isShowingTags] = useCachedState<boolean>("show-tags");
  const time = useClock(entry);
  const scheduled = Date.parse(entry.timeInterval.start) >= Date.now();

  return (
    <List.Item
      id={entry.id}
      title={entry.project?.clientName || "No Client"}
      subtitle={`${[entry.description || "No Description", entry.task?.name].filter(Boolean).join(" • ")}`}
      accessories={[
        { text: `${time}  -  ${entry.project?.name}`, icon: { source: Icon.Dot, tintColor: entry.project?.color } },
        ...(isShowingTags ? entry.tags.map((tag) => ({ tag: tag.name })) : []),
      ]}
      icon={{ source: Icon.Clock, tintColor: entry.project?.color }}
      keywords={[...(entry.description?.split(" ") ?? []), ...(entry.project?.name.split(" ") ?? [])]}
      actions={
        <ActionPanel>
          {!scheduled && (
            <Action icon={Icon.Stop} title="Stop Timer" onAction={() => stopCurrentTimer(updateTimeEntries)} />
          )}
          <Action.Push
            icon={Icon.Clock}
            title="Stop Timer at…"
            shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
            target={<StopTimerAtForm entry={entry} updateTimeEntries={updateTimeEntries} />}
          />
          <OpenWebPage />
          <ToggleTags />
        </ActionPanel>
      }
    />
  );
}

export default function Main({ launchContext }: LaunchProps<{ launchContext: { stopEntryId?: string } }>) {
  const { push } = useNavigation();
  const { config, isValidToken, setIsValidToken } = useConfig();
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isShowingTags] = useCachedState<boolean>("show-tags");

  useEffect(() => {
    if (isEmpty(config) || !isValidToken) return;

    async function fetchTimeEntries() {
      setIsLoading(true);

      const storedEntries = getAllTimeEntriesFromLocalStorage();
      if (storedEntries.length > 0) {
        setEntries(storedEntries);
      }

      const filteredEntries = await getTimeEntries({ onError: setIsValidToken });

      if (filteredEntries) {
        setEntries(filteredEntries);
      }

      setIsLoading(false);
    }

    fetchTimeEntries();
  }, [config, isValidToken]);

  const updateTimeEntries = useCallback((): void => {
    setIsLoading(true);

    getTimeEntries({ onError: setIsValidToken })
      .then((entries) => {
        if (entries) {
          setEntries(entries);
        }

        setIsLoading(false);
      })
      .catch(() => setIsLoading(false));
  }, [getTimeEntries]);

  const stopEntryId = launchContext?.stopEntryId;
  useEffect(() => {
    if (!stopEntryId) return;
    let cancelled = false;
    async function openScheduledTimer() {
      const active = await fetchActiveTimeEntry();
      if (cancelled) return;
      if (active && active.id === stopEntryId) {
        push(<StopTimerAtForm entry={active} updateTimeEntries={updateTimeEntries} />);
      } else {
        await showToast(Toast.Style.Failure, "Could not confirm the selected timer");
      }
    }
    openScheduledTimer().catch((error) => {
      if (!cancelled) return showFailureToast(error, { title: "Could not load the timer" });
    });
    return () => {
      cancelled = true;
    };
  }, [stopEntryId, push, updateTimeEntries]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search time entries">
      {!isValidToken ? (
        <List.Item
          icon={Icon.ExclamationMark}
          title="Invalid API Key Detected"
          accessories={[{ text: `Go to Extensions → Clockify` }]}
          actions={
            <ActionPanel>
              <Action icon={Icon.Gear} title="Open Extension Preferences" onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="What are you working on?">
            <List.Item
              icon={{ source: Icon.ArrowRight }}
              title="Start New Timer"
              actions={
                <ActionPanel>
                  <Action.Push
                    icon={Icon.ArrowRight}
                    title="Start New Timer"
                    target={<NewEntry updateTimeEntries={updateTimeEntries} />}
                  />
                  <OpenWebPage />
                </ActionPanel>
              }
            />
            <List.Item
              icon={{ source: Icon.Plus }}
              title="Add Time Entry"
              subtitle="Add a completed entry with start and end times"
              actions={
                <ActionPanel>
                  <Action.Push
                    icon={Icon.Plus}
                    title="Add Time Entry"
                    target={<AddTimeEntry updateTimeEntries={updateTimeEntries} />}
                  />
                  <OpenWebPage />
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="Latest entries">
            {entries.map((entry) =>
              isInProgress(entry) ? (
                <ItemInProgress key={entry.id} entry={entry} updateTimeEntries={updateTimeEntries} />
              ) : (
                <List.Item
                  id={entry.id}
                  key={entry.id}
                  title={entry.project?.clientName || "No Client"}
                  subtitle={`${[entry.description || "No Description", entry.task?.name].filter(Boolean).join(" • ")}`}
                  accessories={[
                    { text: entry.project?.name, icon: { source: Icon.Dot, tintColor: entry.project?.color } },
                    ...(isShowingTags ? entry.tags.map((tag) => ({ tag: tag.name })) : []),
                  ]}
                  icon={{ source: Icon.Circle, tintColor: entry.project?.color }}
                  keywords={[...(entry.description?.split(" ") ?? []), ...(entry.project?.name.split(" ") ?? [])]}
                  actions={
                    <ActionPanel>
                      <Action
                        icon={Icon.Play}
                        title="Start Timer"
                        onAction={async () => {
                          const newEntry = await addNewTimeEntry(entry.description, entry.projectId, entry.taskId);
                          if (newEntry) {
                            updateTimeEntries();
                          }
                        }}
                      />
                      <OpenWebPage />
                      <ToggleTags />
                    </ActionPanel>
                  }
                />
              ),
            )}
          </List.Section>
        </>
      )}
    </List>
  );
}

function latestTimerTime() {
  return new Date(Date.now() + 30 * 60 * 1000);
}

function validateTimerTime(value?: Date | null) {
  if (value && value > latestTimerTime()) return "Choose a time no more than 30 minutes in the future";
}

function NewEntry({ updateTimeEntries }: { updateTimeEntries: () => void }) {
  const { config, isValidToken } = useConfig();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const { pop } = useNavigation();

  const { handleSubmit, itemProps, values } = useForm<{
    projectId: string;
    taskId?: string;
    description?: string;
    tagIds?: string[];
    startTime?: Date | null;
  }>({
    validation: {
      projectId: FormValidation.Required,
      startTime: validateTimerTime,
    },
    async onSubmit({ description, projectId, taskId, tagIds, startTime }) {
      const created = await addNewTimeEntry(
        description,
        projectId,
        taskId === "-1" ? null : taskId,
        tagIds || [],
        startTime || undefined,
      );
      if (!created) return;
      updateTimeEntries();
      pop();
    },
  });

  useEffect(() => {
    if (isEmpty(config) || !isValidToken) return;

    async function getAllProjectsAndTagsOnWorkspace(): Promise<void> {
      setIsLoading(true);

      const [storedProjects, storedTags] = await Promise.all([
        LocalStorage.getItem<string>("projects"),
        LocalStorage.getItem<string>("tags"),
      ]);
      if (storedProjects) setProjects(JSON.parse(storedProjects));
      if (storedTags) setTags(JSON.parse(storedTags));

      const [projectsResponse, tagsResponse] = await Promise.all([
        fetcher(`/workspaces/${config.workspaceId}/projects?page-size=1000&archived=false`),
        fetcher(`/workspaces/${config.workspaceId}/tags?page-size=1000&archived=false`),
      ]);

      setProjects(projectsResponse.data || []);
      LocalStorage.setItem("projects", JSON.stringify(projectsResponse.data || []));
      setTags(tagsResponse.data || []);
      LocalStorage.setItem("tags", JSON.stringify(tagsResponse.data || []));
      setIsLoading(false);
    }

    getAllProjectsAndTagsOnWorkspace();
  }, [config, isValidToken]);

  // Driven off the form value rather than the Dropdown's onChange: overriding onChange after
  // spreading itemProps drops useForm's own handler, which leaves projectId unset and the
  // controlled value pinned to null, so the selection snaps back and re-emits onChange forever.
  useEffect(() => {
    if (values.projectId) fetchTasksForProject(values.projectId);
  }, [values.projectId]);

  async function fetchTasksForProject(projectId: string): Promise<void> {
    setIsLoading(true);

    const storedTasks: string | undefined = await LocalStorage.getItem(`project[${projectId}]`);
    if (storedTasks) setTasks(JSON.parse(storedTasks));

    const { data } = await fetcher(`/workspaces/${config.workspaceId}/projects/${projectId}/tasks?page-size=1000`);

    setTasks(data || []);
    LocalStorage.setItem(`project[${projectId}]`, JSON.stringify(data || []));
    setIsLoading(false);
  }

  return (
    <Form
      navigationTitle="Add new time entry"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start" onSubmit={handleSubmit} />
          <Action.SubmitForm title="Discard" onSubmit={pop} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.projectId} title="Project">
        {projects.map((project: Project) => (
          <Form.Dropdown.Item
            key={project.id}
            value={project.id}
            title={`${project.name} - ${project?.clientName || "No Client"}`}
            icon={{ source: Icon.Circle, tintColor: project.color }}
          />
        ))}
      </Form.Dropdown>

      {tasks.length ? (
        <Form.Dropdown {...itemProps.taskId} title="Task">
          <Form.Dropdown.Section>
            <Form.Dropdown.Item key={-1} value={"-1"} title={"Without task"} icon={{ source: Icon.BlankDocument }} />
          </Form.Dropdown.Section>

          <Form.Dropdown.Section title="Project tasks">
            {tasks.map((task: Task) => (
              <Form.Dropdown.Item
                key={task.id}
                value={task.id}
                title={task.name}
                icon={{ source: Icon.BlankDocument }}
              />
            ))}
          </Form.Dropdown.Section>
        </Form.Dropdown>
      ) : null}

      <Form.TextField {...itemProps.description} title="Description" placeholder="What are you working on?" autoFocus />

      <Form.Separator />

      <Form.DatePicker
        {...itemProps.startTime}
        title="Start Time (optional)"
        type={Form.DatePicker.Type.DateTime}
        max={latestTimerTime()}
      />

      <Form.TagPicker {...itemProps.tagIds} title="Tags (optional)" placeholder="Search tags">
        {tags.map((tag) => (
          <Form.TagPicker.Item key={tag.id} title={tag.name} value={tag.id} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

function StopTimerAtForm({ entry, updateTimeEntries }: { entry: TimeEntry; updateTimeEntries: () => void }) {
  const { pop } = useNavigation();
  const startTime = new Date(entry.timeInterval.start);

  const { handleSubmit, itemProps } = useForm<{ endDate: Date | null }>({
    initialValues: {
      endDate: startTime.getTime() >= Date.now() ? null : new Date(),
    },
    validation: {
      endDate: (value) => {
        if (!value) return "End time is required";
        if (value <= startTime) {
          return `End time must be after start time (${startTime.toLocaleTimeString()})`;
        }
        return validateTimerTime(value);
      },
    },
    async onSubmit({ endDate }) {
      if (!endDate) return;
      showToast(Toast.Style.Animated, "Stopping timer...");

      const { workspaceId, userId } = await resolveConfig();

      const { data, error } = await fetcher(`/workspaces/${workspaceId}/user/${userId}/time-entries`, {
        method: "PATCH",
        body: { end: endDate.toISOString() },
      });

      if (!error && data) {
        showToast(Toast.Style.Success, "Timer stopped", `Ended at ${endDate.toLocaleTimeString()}`);
        updateTimeEntries();
        pop();
      } else {
        showToast(Toast.Style.Failure, "Failed to stop timer");
      }
    },
  });

  return (
    <Form
      navigationTitle="Stop Timer at"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Stop Timer" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Current Timer"
        text={`${entry.project?.name || "No Project"} - ${entry.description || "No Description"}`}
      />
      <Form.Description title="Started at" text={startTime.toLocaleString()} />
      <Form.Separator />
      <Form.DatePicker
        {...itemProps.endDate}
        title="Stop at"
        type={Form.DatePicker.Type.DateTime}
        min={startTime}
        max={latestTimerTime()}
      />
    </Form>
  );
}

function AddTimeEntry({ updateTimeEntries }: { updateTimeEntries: () => void }) {
  const { config } = useConfig();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const { pop } = useNavigation();

  const defaultStart = new Date();
  defaultStart.setHours(defaultStart.getHours() - 1);

  const { handleSubmit, itemProps, values } = useForm<{
    projectId: string;
    taskId?: string;
    description?: string;
    tagIds?: string[];
    startDate: Date | null;
    endDate: Date | null;
  }>({
    initialValues: {
      startDate: defaultStart,
      endDate: new Date(),
    },
    validation: {
      projectId: FormValidation.Required,
      startDate: (value) => (value ? validateTimerTime(value) : "Start time is required"),
      endDate: (value) => {
        if (!value) return "End time is required";
        if (values.startDate && value <= values.startDate) {
          return "End time must be after start time";
        }
        return validateTimerTime(value);
      },
    },
    async onSubmit(formValues) {
      const { projectId, taskId, description, tagIds, startDate, endDate } = formValues;
      if (!startDate || !endDate) return;

      showToast(Toast.Style.Animated, "Adding time entry...");

      const { workspaceId } = await resolveConfig();

      // See addNewTimeEntry: an absent billable field means false, not the project's default.
      const billable = await isProjectBillable(projectId);

      const { data, error } = await fetcher(`/workspaces/${workspaceId}/time-entries`, {
        method: "POST",
        body: {
          start: startDate.toISOString(),
          end: endDate.toISOString(),
          description: description || null,
          taskId: taskId === "-1" ? null : taskId || null,
          projectId,
          tagIds: tagIds || [],
          billable,
          customFieldValues: [],
        },
      });

      if (data?.id) {
        const duration = dateDiffToString(startDate, endDate);
        showToast(Toast.Style.Success, "Time entry added", `Duration: ${duration}`);
        updateTimeEntries();
        pop();
      } else {
        showToast(Toast.Style.Failure, "Failed to add time entry", error?.toString());
      }
    },
  });

  useEffect(() => {
    if (isEmpty(config)) return;

    async function getAllProjectsAndTags(): Promise<void> {
      setIsLoading(true);

      const [storedProjects, storedTags] = await Promise.all([
        LocalStorage.getItem<string>("projects"),
        LocalStorage.getItem<string>("tags"),
      ]);
      if (storedProjects) setProjects(JSON.parse(storedProjects));
      if (storedTags) setTags(JSON.parse(storedTags));

      const [projectsResponse, tagsResponse] = await Promise.all([
        fetcher(`/workspaces/${config.workspaceId}/projects?page-size=1000&archived=false`),
        fetcher(`/workspaces/${config.workspaceId}/tags?page-size=1000&archived=false`),
      ]);

      setProjects(projectsResponse.data || []);
      LocalStorage.setItem("projects", JSON.stringify(projectsResponse.data || []));
      setTags(tagsResponse.data || []);
      LocalStorage.setItem("tags", JSON.stringify(tagsResponse.data || []));
      setIsLoading(false);
    }

    getAllProjectsAndTags();
  }, [config]);

  // See NewEntry: overriding the Dropdown's onChange would drop useForm's handler and loop.
  useEffect(() => {
    if (values.projectId) fetchTasksForProject(values.projectId);
  }, [values.projectId]);

  async function fetchTasksForProject(projectId: string): Promise<void> {
    setIsLoading(true);

    const storedTasks: string | undefined = await LocalStorage.getItem(`project[${projectId}]`);
    if (storedTasks) setTasks(JSON.parse(storedTasks));

    const { data } = await fetcher(`/workspaces/${config.workspaceId}/projects/${projectId}/tasks?page-size=1000`);

    setTasks(data || []);
    LocalStorage.setItem(`project[${projectId}]`, JSON.stringify(data || []));
    setIsLoading(false);
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="Add Time Entry"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Entry" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.projectId} title="Project">
        {projects.map((project: Project) => (
          <Form.Dropdown.Item
            key={project.id}
            value={project.id}
            title={`${project.name} - ${project?.clientName || "No Client"}`}
            icon={{ source: Icon.Circle, tintColor: project.color }}
          />
        ))}
      </Form.Dropdown>

      {tasks.length > 0 && (
        <Form.Dropdown {...itemProps.taskId} title="Task">
          <Form.Dropdown.Section>
            <Form.Dropdown.Item key={-1} value={"-1"} title="Without task" icon={{ source: Icon.BlankDocument }} />
          </Form.Dropdown.Section>
          <Form.Dropdown.Section title="Project tasks">
            {tasks.map((task: Task) => (
              <Form.Dropdown.Item
                key={task.id}
                value={task.id}
                title={task.name}
                icon={{ source: Icon.BlankDocument }}
              />
            ))}
          </Form.Dropdown.Section>
        </Form.Dropdown>
      )}

      <Form.TextField {...itemProps.description} title="Description" placeholder="What were you working on?" />

      <Form.Separator />

      <Form.DatePicker
        {...itemProps.startDate}
        title="Start Time"
        type={Form.DatePicker.Type.DateTime}
        max={latestTimerTime()}
      />

      <Form.DatePicker
        {...itemProps.endDate}
        title="End Time"
        type={Form.DatePicker.Type.DateTime}
        max={latestTimerTime()}
      />

      <Form.Separator />

      <Form.TagPicker {...itemProps.tagIds} title="Tags (optional)" placeholder="Search tags">
        {tags.map((tag) => (
          <Form.TagPicker.Item key={tag.id} title={tag.name} value={tag.id} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
