import { Action, ActionPanel, Form, Icon, LaunchProps, open } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { ApiKeyRequired } from "./components/api-key-required";
import type { CreateTaskLaunchContext } from "./components/launch-command";
import { runWithToast } from "./components/run";
import { useTasks } from "./components/use-tasks";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { PerspecTaskApiError, taskUrl, unwrap } from "./lib/api";
import { PICK_OPTIONS, pickedPeriodLabel, pickPeriod, resolveDeadline } from "./lib/deadline";
import {
  buildCreateTaskRequest,
  compareTasks,
  DEADLINE_OPTIONS,
  isDone,
  PRIORITY_LABELS,
  TaskFormValues,
  taskTitle,
  validateTaskForm,
} from "./lib/tasks";

const EMPTY: TaskFormValues = {
  title: "",
  description: "",
  deadline: "today",
  deadlineDate: null,
  priority: "0",
  parentId: "",
};

function CreateTask({ client, draftValues }: ClientProps & { draftValues?: Partial<TaskFormValues> }) {
  const { tasks, isLoading, error } = useTasks(client);
  const parents = tasks.filter((task) => !task.encrypted && !isDone(task)).sort(compareTasks);

  const { handleSubmit, itemProps, reset, values, setValidationError } = useForm<TaskFormValues>({
    initialValues: { ...EMPTY, ...draftValues },
    validation: { title: (value) => validateTaskForm({ title: value ?? "" }).title },
    async onSubmit(formValues) {
      if (pickPeriod(formValues.deadline) && !formValues.deadlineDate) {
        setValidationError("deadlineDate", "Pick a date");
        return false;
      }
      const request = buildCreateTaskRequest({
        ...formValues,
        deadline: resolveDeadline(formValues.deadline, formValues.deadlineDate ?? null) ?? "",
      });
      let createdId = "";
      const ok = await runWithToast("Creating task…", "Task created", "Could not create the task", async () => {
        const task = await unwrap(client.tasks.create(request));
        createdId = task.id ?? "";
      });
      if (!ok) return false;
      if (createdId) await open(taskUrl(createdId));
      reset({
        ...EMPTY,
        deadline: formValues.deadline,
        deadlineDate: formValues.deadlineDate,
        priority: formValues.priority,
        parentId: formValues.parentId,
      });
      return true;
    },
  });

  if (error instanceof PerspecTaskApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  return (
    <Form
      isLoading={isLoading}
      enableDrafts
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Task" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="What needs doing?" {...itemProps.title} />
      <Form.TextArea title="Description" placeholder="Details, links, notes (optional)" {...itemProps.description} />
      <Form.Dropdown title="Deadline" {...itemProps.deadline}>
        <Form.Dropdown.Section>
          {DEADLINE_OPTIONS.map((option) => (
            <Form.Dropdown.Item key={option.value || "none"} value={option.value} title={option.title} />
          ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Specific Period">
          {PICK_OPTIONS.map((option) => (
            <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} icon={Icon.Calendar} />
          ))}
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {pickPeriod(values.deadline) && (
        <>
          <Form.DatePicker
            title={PICK_OPTIONS.find((option) => option.value === values.deadline)?.dateTitle ?? "Date"}
            type={Form.DatePicker.Type.Date}
            {...itemProps.deadlineDate}
          />
          <Form.Description
            text={
              pickedPeriodLabel(values.deadline, values.deadlineDate ?? null)
                ? `Due: ${pickedPeriodLabel(values.deadline, values.deadlineDate ?? null)}`
                : "Pick a date to set the period"
            }
          />
        </>
      )}
      <Form.Dropdown title="Priority" {...itemProps.priority}>
        {(["0", "1", "2", "3"] as const).map((value) => (
          <Form.Dropdown.Item key={value} value={value} title={PRIORITY_LABELS[Number(value) as 0 | 1 | 2 | 3]} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Parent Task" info="Optional. The new task becomes its subtask." {...itemProps.parentId}>
        <Form.Dropdown.Item value="" title="No Parent" />
        {values.parentId && !parents.some((task) => task.id === values.parentId) && (
          <Form.Dropdown.Item value={values.parentId} title={`Task ${values.parentId}`} />
        )}
        {parents.map((task) => (
          <Form.Dropdown.Item key={task.id} value={task.id as string} title={taskTitle(task)} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

const CreateTaskCommand = withApiKey(CreateTask);

export default function Command(
  props: LaunchProps<{ draftValues: Partial<TaskFormValues>; launchContext: CreateTaskLaunchContext }>,
) {
  const parentId = props.launchContext?.parentId;
  const draft = props.draftValues;
  const draftValues: Partial<TaskFormValues> | undefined =
    draft || parentId
      ? {
          ...draft,
          deadlineDate: draft?.deadlineDate ? new Date(draft.deadlineDate) : null,
          ...(parentId ? { parentId } : {}),
        }
      : undefined;
  return <CreateTaskCommand draftValues={draftValues} />;
}
