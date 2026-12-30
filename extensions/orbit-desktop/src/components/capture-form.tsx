import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  getSelectedText,
  open,
  popToRoot,
  showToast,
} from "@raycast/api";
import { connection, useProject, useWorkspace } from "../hooks/use-orbit.ts";
import { projectDeepLink } from "../lib/orbit.ts";
import { appendScratchpad, createTask } from "../lib/projects.ts";
import { ConnectionActions, projectIcon } from "./common.tsx";

export interface CaptureValues {
  projectId: string;
  columnId?: string;
  title?: string;
  description?: string;
  text?: string;
}

export function CaptureForm({
  mode,
  initialProjectId,
  draftValues,
}: {
  mode: "task" | "scratchpad";
  initialProjectId?: string;
  draftValues?: CaptureValues;
}) {
  const workspace = useWorkspace();
  const [projectId, setProjectId] = useState(
    draftValues?.projectId ?? initialProjectId ?? "",
  );
  const [columnId, setColumnId] = useState(draftValues?.columnId ?? "");
  const [selectedText, setSelectedText] = useState<string | undefined>(
    mode === "task" || draftValues ? (draftValues?.text ?? "") : undefined,
  );
  const [fieldError, setFieldError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const project = useProject(projectId);
  const activeProjects = workspace.projects.filter(
    (project) => project.status !== "Archived",
  );

  useEffect(() => {
    if (!projectId && workspace.projects.length)
      setProjectId(
        workspace.projects.find((project) => project.status !== "Archived")
          ?.id ?? "",
      );
  }, [projectId, workspace.projects]);
  useEffect(() => {
    if (!project.details) return;
    if (!project.details?.board.some((column) => column.id === columnId))
      setColumnId(project.details?.board[0]?.id ?? "");
  }, [project.details, columnId]);
  useEffect(() => {
    if (mode !== "scratchpad" || draftValues) return;
    let active = true;
    void getSelectedText()
      .catch(() => "")
      .then((text) => {
        if (active) setSelectedText(text);
      });
    return () => {
      active = false;
    };
  }, [mode, draftValues]);

  async function submit(values: CaptureValues): Promise<boolean> {
    if (submitting.current) return false;
    const text = mode === "task" ? (values.title ?? "") : (values.text ?? "");
    if (!text.trim()) {
      setFieldError(
        mode === "task" ? "Enter a task title." : "Enter some text to append.",
      );
      return false;
    }
    if (!activeProjects.some((project) => project.id === values.projectId)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Choose a project",
      });
      return false;
    }
    if (
      mode === "task" &&
      (!values.columnId || project.details?.id !== values.projectId)
    ) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Choose a task column after the project loads",
      });
      return false;
    }
    submitting.current = true;
    setSaving(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: mode === "task" ? "Adding task" : "Appending to scratchpad",
    });
    try {
      if (mode === "task")
        await createTask(
          await connection(),
          values.projectId,
          values.columnId!,
          text,
          values.description ?? "",
        );
      else await appendScratchpad(await connection(), values.projectId, text);
      toast.style = Toast.Style.Success;
      toast.title = mode === "task" ? "Task added" : "Added to scratchpad";
      toast.primaryAction = {
        title: "Open in Orbit",
        onAction: () =>
          open(
            mode === "task"
              ? `${projectDeepLink(values.projectId)}?tab=board`
              : projectDeepLink(values.projectId, { kind: "scratchpad" }),
          ),
      };
      await popToRoot();
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could Not Save";
      toast.message =
        error instanceof Error
          ? error.message
          : "Check Orbit before trying again.";
      return false;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <Form
      enableDrafts
      isLoading={
        workspace.loading ||
        project.loading ||
        saving ||
        selectedText === undefined
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "task" ? "Add Task" : "Append to Scratchpad"}
            icon={mode === "task" ? Icon.Plus : Icon.Pencil}
            onSubmit={submit}
          />
          {projectId && (
            <Action.Open
              title="Open Project in Orbit"
              target={projectDeepLink(projectId)}
            />
          )}
          <ConnectionActions
            refresh={() => {
              workspace.refresh();
              project.refresh();
            }}
          />
        </ActionPanel>
      }
    >
      {(workspace.error || project.error) && (
        <Form.Description
          title="Connection"
          text={workspace.error ?? project.error!}
        />
      )}
      {!workspace.loading && !activeProjects.length && (
        <Form.Description text="Create a project in Orbit to use this command." />
      )}
      <Form.Dropdown
        id="projectId"
        title="Project"
        value={projectId}
        onChange={(value) => {
          setProjectId(value);
          setColumnId("");
        }}
      >
        {activeProjects.map((project) => (
          <Form.Dropdown.Item
            key={project.id}
            value={project.id}
            title={project.name}
            icon={projectIcon(project)}
          />
        ))}
      </Form.Dropdown>
      {mode === "task" ? (
        <>
          <Form.Dropdown
            id="columnId"
            title="Column"
            value={columnId}
            onChange={setColumnId}
          >
            {project.details?.board.map((column) => (
              <Form.Dropdown.Item
                key={column.id}
                value={column.id}
                title={column.name}
              />
            ))}
          </Form.Dropdown>
          {!project.loading &&
            project.details &&
            !project.details.board.length && (
              <Form.Description text="This project has no task columns. Create one in Orbit first." />
            )}
          <Form.TextField
            id="title"
            title="Title"
            placeholder="Task title"
            defaultValue={draftValues?.title}
            error={fieldError}
            onChange={() => setFieldError(undefined)}
          />
          <Form.TextArea
            id="description"
            title="Description"
            placeholder="Optional description"
            defaultValue={draftValues?.description}
          />
        </>
      ) : (
        selectedText !== undefined && (
          <Form.TextArea
            id="text"
            title="Text"
            placeholder="Text to append to the project's scratchpad"
            defaultValue={selectedText}
            error={fieldError}
            onChange={() => setFieldError(undefined)}
          />
        )
      )}
    </Form>
  );
}
