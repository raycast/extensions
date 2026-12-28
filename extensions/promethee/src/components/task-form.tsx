import { Action, ActionPanel, Form, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";

import { PROJECT_NAME_MAX, TASK_TEXT_MAX } from "../api/config";
import { needsSignIn } from "../api/errors";
import { createProject, createTask, fetchProjects, updateTask } from "../api/promethee";
import type { Project, Task, UpdateTaskInput } from "../api/types";
import { AttemptId } from "../lib/attempt";
import { dateToIso, isoToLocalNoon } from "../lib/dates";
import { useAsyncData } from "../lib/use-async";
import { ErrorList, showError } from "./feedback";

const NONE = "none";
const NEW = "new";

export function TaskForm({
  initialText,
  task,
  onDone,
  embedded = false,
}: {
  initialText?: string;
  task?: Task;
  onDone?: () => void;
  embedded?: boolean;
}) {
  const navigation = useNavigation();
  const taskIds = useRef(new AttemptId());
  const projectIds = useRef(new AttemptId());
  const [nonce, setNonce] = useState(0);
  const projects = useAsyncData(`projects:${nonce}`, () => fetchProjects());
  const [project, setProject] = useState(task?.projectId ?? NONE);
  const [text, setText] = useState(task?.text ?? initialText ?? "");
  const [newProject, setNewProject] = useState("");
  const [priority, setPriority] = useState(task?.priority ? String(task.priority) : "");
  const [scheduled, setScheduled] = useState<Date | null>(
    task?.scheduledDate ? isoToLocalNoon(task.scheduledDate) : null
  );
  const [due, setDue] = useState<Date | null>(task?.dueDate ? isoToLocalNoon(task.dueDate) : null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a task" });
      return;
    }
    if (trimmed.length > TASK_TEXT_MAX) {
      await showToast({ style: Toast.Style.Failure, title: "Keep the task to 500 characters or fewer" });
      return;
    }
    if (project === NEW && !newProject.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a project name" });
      return;
    }
    if (project === NEW && newProject.trim().length > PROJECT_NAME_MAX) {
      await showToast({ style: Toast.Style.Failure, title: "Keep the project name to 80 characters or fewer" });
      return;
    }

    const scheduledDate = dateToIso(scheduled);
    const dueDate = dateToIso(due);
    const priorityValue =
      priority === "1" || priority === "2" || priority === "3" ? (Number(priority) as 1 | 2 | 3) : undefined;
    setBusy(true);
    try {
      if (task) {
        const patch: UpdateTaskInput = { taskId: task.id };
        if (trimmed !== task.text) patch.text = trimmed;
        if (project === NEW) {
          const createdProject = await createProject(
            newProject.trim(),
            projectIds.current.next({ name: newProject.trim() })
          );
          patch.projectId = createdProject.id;
        } else if (project === NONE && task.projectId) patch.clearProject = true;
        else if (project !== NONE && project !== task.projectId) patch.projectId = project;
        if (scheduledDate && scheduledDate !== task.scheduledDate) patch.scheduledDate = scheduledDate;
        if (!scheduledDate && task.scheduledDate) patch.clearScheduledDate = true;
        if (dueDate && dueDate !== task.dueDate) patch.dueDate = dueDate;
        if (!dueDate && task.dueDate) patch.clearDueDate = true;
        if (priorityValue && priorityValue !== task.priority) patch.priority = priorityValue;
        if (!priorityValue && task.priority) patch.clearPriority = true;
        if (Object.keys(patch).length === 1) {
          await showToast({ style: Toast.Style.Success, title: "No changes to save" });
          return;
        }
        await updateTask(patch);
        await showToast({ style: Toast.Style.Success, title: "Task updated" });
      } else {
        const payload = {
          text: trimmed,
          project: project === NEW ? newProject.trim() : project,
          scheduledDate,
          dueDate,
          priority: priorityValue,
        };
        await createTask({
          text: trimmed,
          projectId: project !== NONE && project !== NEW ? project : undefined,
          newProjectName: project === NEW ? newProject.trim() : undefined,
          scheduledDate,
          dueDate,
          priority: priorityValue,
          clientRequestId: taskIds.current.next(payload),
          projectClientRequestId: project === NEW ? projectIds.current.next({ name: newProject.trim() }) : undefined,
        });
        await showToast({ style: Toast.Style.Success, title: "Task created" });
      }
      onDone?.();
      if (embedded) navigation.pop();
      else await popToRoot();
    } catch (error) {
      await showError(error);
    } finally {
      setBusy(false);
    }
  }

  if (projects.error && needsSignIn(projects.error)) {
    return <ErrorList error={projects.error} onRetry={() => setNonce((value) => value + 1)} />;
  }

  return (
    <Form
      isLoading={projects.isLoading || busy}
      navigationTitle={embedded ? (task ? "Edit Task" : "Create Task") : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={task ? "Save Task" : "Create Task"} onSubmit={() => submit()} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="text"
        title="Task"
        placeholder="What do you want to get done?"
        value={text}
        onChange={setText}
        autoFocus
        info={`1–${TASK_TEXT_MAX} characters`}
      />
      <Form.Dropdown id="project" title="Project" value={project} onChange={setProject}>
        <Form.Dropdown.Item value={NONE} title="No Project" />
        {(projects.data ?? []).map((item: Project) => (
          <Form.Dropdown.Item key={item.id} value={item.id} title={item.name} />
        ))}
        <Form.Dropdown.Item value={NEW} title="New Project" />
      </Form.Dropdown>
      {project === NEW ? (
        <Form.TextField
          id="newProject"
          title="New Project"
          placeholder="Project name"
          value={newProject}
          onChange={setNewProject}
          info={`1–${PROJECT_NAME_MAX} characters`}
        />
      ) : null}
      <Form.DatePicker
        id="scheduled"
        title="Scheduled Date"
        type={Form.DatePicker.Type.Date}
        value={scheduled}
        onChange={setScheduled}
      />
      <Form.DatePicker id="due" title="Deadline" type={Form.DatePicker.Type.Date} value={due} onChange={setDue} />
      <Form.Dropdown id="priority" title="Priority" value={priority} onChange={setPriority}>
        <Form.Dropdown.Item value="" title="No Priority" />
        <Form.Dropdown.Item value="1" title="Low" />
        <Form.Dropdown.Item value="2" title="Medium" />
        <Form.Dropdown.Item value="3" title="High" />
      </Form.Dropdown>
    </Form>
  );
}
