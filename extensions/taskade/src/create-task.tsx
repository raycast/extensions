import { Action, ActionPanel, Form, Icon, open, showToast, Toast } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { createTask, getAllProjects, projectTitle, setTaskNote, Task, taskUrl } from "./api";

type Values = {
  projectId: string;
  content: string;
  note: string;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function CreateTask() {
  const { data: projects, isLoading } = useCachedPromise(getAllProjects, []);
  const { handleSubmit, itemProps, reset, focus } = useForm<Values>({
    initialValues: { content: "", note: "" },
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating task" });

      let task: Task;
      try {
        task = await createTask(values.projectId, values.content.trim());
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to create task";
        toast.message = errorMessage(error);
        return;
      }

      const note = values.note.trim();
      if (note) {
        try {
          await setTaskNote(values.projectId, task.id, note);
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = "Created task, but failed to add the note";
          toast.message = errorMessage(error);
          return;
        }
      }

      const url = taskUrl(values.projectId, task.id);
      toast.style = Toast.Style.Success;
      toast.title = "Created task";
      toast.primaryAction = { title: "Open in Taskade", onAction: () => open(url) };
      // Keep the project, so that the next task goes to the same project.
      reset({ projectId: values.projectId, content: "", note: "" });
      focus("content");
    },
    validation: {
      projectId: (value) => (value ? undefined : "Select a project"),
      content: (value) => {
        if (!value?.trim()) {
          return "Enter the task";
        }
        if (value.length > 2000) {
          return "Use 2,000 characters or fewer";
        }
      },
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Task" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Project" storeValue {...itemProps.projectId}>
        {projects?.map((project) => (
          <Form.Dropdown.Item
            key={project.id}
            title={projectTitle(project)}
            value={project.id}
            icon={project.icon?.value ?? Icon.List}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Task" placeholder="What needs to be done?" {...itemProps.content} />
      <Form.TextField title="Note" placeholder="Optional note on one line" {...itemProps.note} />
    </Form>
  );
}
