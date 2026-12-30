import {
  Action,
  ActionPanel,
  Cache,
  closeMainWindow,
  Form,
  getPreferenceValues,
  Icon,
  LaunchProps,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  captureTask,
  cleanProjectName,
  createProject,
  ensureArea,
  ensureNote,
  Project,
} from "./api/captureTask.service";
import { areaFor, areaFromValue, areaValue, groupByArea } from "./api/areas";
import { getTaskSettings, getTaskRoot, loadPlaces } from "./api/taskSettings";
import { isPriority } from "./api/priority";
import { PriorityDropdown } from "./components/tasks/EditTaskForm";
import { areaIcon } from "./components/tasks/taskUi";

const INBOX = "__inbox__";
const NEW_PROJECT = "__new_project__";
const NEW_AREA = "__new_area__";
const NO_AREA = "";
const cache = new Cache();
const LAST_PROJECT_KEY = "capture-task-last-project";

interface FormValues {
  title: string;
  notes: string;
  project: string;
  newProject?: string;
  /** Area value for a new project */
  projectArea?: string;
  newArea?: string;
  when: Date | null;
  due: Date | null;
  priority?: string;
}

export default function CaptureTaskCommand(
  props: LaunchProps<{
    arguments: Arguments.CaptureTaskCommand;
    draftValues: FormValues;
    launchContext: { project?: string };
  }>
) {
  const prefs = getPreferenceValues<Preferences.CaptureTaskCommand>();
  const [settings] = useState(getTaskSettings);
  const draft = props.draftValues;
  // Controlled so a preselected project survives the async project load.
  const [project, setProject] = useState<string>(() => {
    const fromContext = props.launchContext?.project;
    const initial =
      draft?.project ??
      (fromContext && fromContext !== settings.inboxNotePath ? fromContext : undefined) ??
      (prefs.rememberProject ? cache.get(LAST_PROJECT_KEY) : undefined);
    return initial || INBOX;
  });
  // Projects created from this form, shown before the loaded ones.
  const [created, setCreated] = useState<Project[]>([]);
  const [newProjectError, setNewProjectError] = useState<string>();
  const [newAreaError, setNewAreaError] = useState<string>();
  // Starts as the area the form was opened from, if any.
  const [projectArea, setProjectArea] = useState<string>(
    () => draft?.projectArea ?? (areaFromValue(project) !== undefined ? project : NO_AREA)
  );
  const namesArea = project === NEW_AREA || (project === NEW_PROJECT && projectArea === NEW_AREA);

  const { data, isLoading: loading } = usePromise(
    async () => {
      const root = await getTaskRoot(settings);
      return { root, ...(await loadPlaces(root, settings)) };
    },
    [],
    { failureToastOptions: { title: "Couldn't load projects" } }
  );
  const root = data?.root;
  const projects = [...created, ...(data?.projects ?? [])];
  const areas = data?.areas ?? [];
  /** The area a dropdown value stands for: a listed one, or the name typed for a new one. */
  const pickedArea = (value: string | undefined, newName: string | undefined) =>
    value === NEW_AREA
      ? areaFor(newName ?? "", areas, settings.areasFolder)
      : areas.find((a) => a.key === areaFromValue(value));

  async function submit(values: FormValues) {
    if (!root) {
      await showToast({ style: Toast.Style.Failure, title: "Tasks still loading" });
      return;
    }
    if (values.project === NEW_PROJECT) {
      try {
        cleanProjectName(values.newProject ?? "");
      } catch (error) {
        setNewProjectError(error instanceof Error ? error.message : String(error));
        return;
      }
    }
    if (namesArea && !values.newArea?.trim()) {
      setNewAreaError("Enter an area name.");
      return;
    }
    let target = values.project === INBOX ? settings.inboxNotePath : values.project;
    let label = projects.find((p) => p.relativePath === target)?.title ?? "Inbox";
    try {
      if (values.project === INBOX) await ensureNote(root.path, target);
      const area = pickedArea(values.project, values.newArea);
      if (area) {
        await ensureArea(root.path, area, settings.query, settings.heading);
        target = area.relativePath;
        label = area.name;
      } else if (areaFromValue(values.project) !== undefined) {
        throw new Error("That area no longer exists. Pick another.");
      }
      if (values.project === NEW_PROJECT) {
        const project = await createProject(
          root.path,
          values.newProject ?? "",
          settings.query,
          settings.heading,
          settings.projectsFolder,
          pickedArea(values.projectArea, values.newArea)?.name
        );
        // Keep it selectable if adding the task below fails.
        setCreated((current) => [project, ...current]);
        setProject(project.relativePath);
        target = project.relativePath;
        label = project.title;
      }
      await captureTask(
        root.path,
        target,
        {
          title: values.title,
          notes: values.notes,
          when: values.when,
          due: values.due,
          created: settings.creationDate ? new Date() : null,
          priority: isPriority(values.priority) ? values.priority : null,
        },
        settings.heading,
        settings.position
      );
      if (prefs.rememberProject) {
        cache.set(
          LAST_PROJECT_KEY,
          area ? areaValue(area.key) : values.project === NEW_PROJECT ? target : values.project
        );
      }
      await showToast({ style: Toast.Style.Success, title: `Added to ${label}` });
      await popToRoot();
      await closeMainWindow();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't add task" });
    }
  }

  return (
    <Form
      isLoading={loading}
      enableDrafts
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Task" icon={Icon.Checkmark} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Task"
        placeholder="New To-Do"
        defaultValue={props.arguments.text || draft?.title}
        autoFocus
      />
      <Form.TextArea
        id="notes"
        title="Notes"
        placeholder="Optional"
        info="Each line becomes a child bullet under the task."
        defaultValue={draft?.notes}
      />
      <Form.Dropdown
        id="project"
        title="List"
        placeholder="Type to search projects and areas"
        value={project}
        onChange={setProject}
      >
        <Form.Dropdown.Item value={INBOX} title="Inbox" icon={Icon.Tray} />
        {groupByArea(projects, areas).map(({ area, items }) => (
          <Form.Dropdown.Section key={area?.key ?? ""}>
            {area ? <Form.Dropdown.Item value={areaValue(area.key)} title={area.name} icon={areaIcon} /> : null}
            {items.map((p) => (
              <Form.Dropdown.Item
                key={p.relativePath}
                value={p.relativePath}
                title={p.title}
                icon={Icon.List}
                keywords={area ? [...p.aliases, area.name] : p.aliases}
              />
            ))}
          </Form.Dropdown.Section>
        ))}
        <Form.Dropdown.Section>
          <Form.Dropdown.Item value={NEW_PROJECT} title="New Project…" icon={Icon.PlusCircle} />
          <Form.Dropdown.Item value={NEW_AREA} title="New Area…" icon={Icon.PlusCircle} />
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {project === NEW_PROJECT && (
        <Form.TextField
          id="newProject"
          title="Project Name"
          placeholder="Kitchen Renovation"
          defaultValue={draft?.newProject}
          error={newProjectError}
          onChange={() => setNewProjectError(undefined)}
          info={`Creates ${
            settings.projectsFolder ? `${settings.projectsFolder}/` : ""
          }<name>.md, marked as a project.`}
        />
      )}
      {project === NEW_PROJECT && (
        <Form.Dropdown id="projectArea" title="Area" value={projectArea} onChange={setProjectArea}>
          <Form.Dropdown.Item value={NO_AREA} title="None" icon={Icon.Minus} />
          {areas.map((a) => (
            <Form.Dropdown.Item key={a.key} value={areaValue(a.key)} title={a.name} icon={areaIcon} />
          ))}
          <Form.Dropdown.Item value={NEW_AREA} title="New Area…" icon={Icon.PlusCircle} />
        </Form.Dropdown>
      )}
      {namesArea && (
        <Form.TextField
          id="newArea"
          title="Area Name"
          placeholder="Personal"
          defaultValue={draft?.newArea}
          error={newAreaError}
          onChange={() => setNewAreaError(undefined)}
        />
      )}
      <Form.DatePicker
        id="when"
        title="When"
        type={Form.DatePicker.Type.Date}
        defaultValue={draft?.when ? new Date(draft.when) : undefined}
        info="The day you plan to do it (scheduled). Leave empty for no date."
      />
      <Form.DatePicker
        id="due"
        title="Deadline"
        type={Form.DatePicker.Type.Date}
        defaultValue={draft?.due ? new Date(draft.due) : undefined}
        info="Due date. Leave empty for none."
      />
      <PriorityDropdown defaultValue={draft?.priority} />
    </Form>
  );
}
