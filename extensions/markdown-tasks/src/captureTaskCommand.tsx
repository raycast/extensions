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
import { captureTask, cleanProjectName, createProject, ensureNote, Project } from "./api/captureTask.service";
import { loadObsidianGlobalFilter } from "./api/obsidianGlobalFilter";
import { getTaskSettings, getTaskRoot, loadProjects } from "./api/taskSettings";

const INBOX = "__inbox__";
const NEW_PROJECT = "__new_project__";
const cache = new Cache();
const LAST_PROJECT_KEY = "capture-task-last-project";

interface FormValues {
  title: string;
  notes: string;
  project: string;
  newProject?: string;
  when: Date | null;
  due: Date | null;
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

  const { data, isLoading: loading } = usePromise(
    async () => {
      const root = await getTaskRoot(settings);
      return { root, projects: await loadProjects(root, settings) };
    },
    [],
    { failureToastOptions: { title: "Couldn't load projects" } }
  );
  const root = data?.root;
  const projects = [...created, ...(data?.projects ?? [])];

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
    let target = values.project === INBOX ? settings.inboxNotePath : values.project;
    let label = projects.find((p) => p.relativePath === target)?.title ?? "Inbox";
    try {
      // Check before creating a destination note; captureTask checks before writing the task.
      if (values.project === INBOX || values.project === NEW_PROJECT) await loadObsidianGlobalFilter(root.path);
      if (values.project === INBOX) await ensureNote(root.path, target);
      if (values.project === NEW_PROJECT) {
        const project = await createProject(
          root.path,
          values.newProject ?? "",
          settings.query,
          settings.heading,
          settings.projectsFolder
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
        },
        settings.heading,
        settings.position
      );
      if (prefs.rememberProject) cache.set(LAST_PROJECT_KEY, values.project === NEW_PROJECT ? target : values.project);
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
        title="Project"
        placeholder="Type to search projects"
        value={project}
        onChange={setProject}
      >
        <Form.Dropdown.Item value={INBOX} title="Inbox" icon={Icon.Tray} />
        {projects.map((p) => (
          <Form.Dropdown.Item
            key={p.relativePath}
            value={p.relativePath}
            title={p.title}
            icon={Icon.List}
            keywords={p.aliases}
          />
        ))}
        <Form.Dropdown.Section>
          <Form.Dropdown.Item value={NEW_PROJECT} title="New Project…" icon={Icon.PlusCircle} />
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
      <Form.DatePicker
        id="when"
        title="When"
        type={Form.DatePicker.Type.Date}
        defaultValue={draft?.when ? new Date(draft.when) : undefined}
        info="The day you plan to do it (scheduled). Leave empty for Anytime."
      />
      <Form.DatePicker
        id="due"
        title="Deadline"
        type={Form.DatePicker.Type.Date}
        defaultValue={draft?.due ? new Date(draft.due) : undefined}
        info="Due date. Leave empty for none."
      />
    </Form>
  );
}
