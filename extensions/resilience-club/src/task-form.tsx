import { Action, ActionPanel, Form, Icon, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { FormValidation, showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useEffect } from "react";
import { createTask, fetchTaskLists, updateTask } from "./api";
import { getLocalDayKey, getLocalTime } from "./dates";
import { withEmoji } from "./emojis";
import SignOutAction from "./sign-out-action";

function getTaskDeadline(task?: Task) {
  if (!task?.deadlineActive || !task.deadline) {
    return null;
  }

  const [year, month, day] = task.deadline.split("-").map(Number);
  const [hours, minutes] = (task.deadlineTime || "00:00").split(":").map(Number);

  return new Date(year, month - 1, day, hours, minutes);
}

function getDeadlineFields(deadline: Date | null) {
  if (!deadline) {
    return { deadline: "", deadlineActive: false, deadlineTime: "" };
  }

  return {
    deadline: getLocalDayKey(deadline),
    deadlineActive: true,
    deadlineTime: Form.DatePicker.isFullDay(deadline) ? "" : getLocalTime(deadline),
  };
}

export default function TaskForm(props: {
  initialName?: string;
  isShared?: boolean;
  onSave?: (task: Task) => void;
  task?: Task;
}) {
  const { data: taskLists, isLoading } = useCachedPromise(fetchTaskLists);
  const initialDeadline = getTaskDeadline(props.task);

  const { handleSubmit, itemProps, setValue, values } = useForm<TaskFormValues>({
    initialValues: {
      deadline: initialDeadline,
      name: props.task?.name ?? props.initialName ?? "",
      notes: props.task?.notes ?? "",
      taskListId: props.task ? String(props.task.taskListId) : "",
    },
    onSubmit: async (formValues) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: props.task ? "Saving task" : "Creating task",
      });

      const name = formValues.name.trim();
      const notes = formValues.notes.trim();
      const taskListId = Number(formValues.taskListId);

      try {
        let task: Task;

        if (props.task) {
          const isDeadlineUntouched = formValues.deadline?.getTime() === initialDeadline?.getTime();

          task = await updateTask(props.task.id, {
            ...(!isDeadlineUntouched && getDeadlineFields(formValues.deadline)),
            name,
            notes,
            notesActive: notes !== "",
            ...(taskListId !== props.task.taskListId && { taskListId }),
          });
        } else {
          const { deadline, deadlineTime } = getDeadlineFields(formValues.deadline);

          task = await createTask({
            ...(deadline && { deadline, deadlineTime }),
            name,
            notes,
            taskListId,
          });
        }

        if (props.onSave) {
          toast.style = Toast.Style.Success;
          toast.title = props.task ? "Task saved" : "Task created";
          toast.message = task.name;

          props.onSave(task);
        } else {
          await toast.hide();
          await showHUD("Task created");
          await popToRoot();
        }
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: props.task ? "Could not save the task" : "Could not create the task" });
      }
    },
    validation: {
      name: FormValidation.Required,
      taskListId: FormValidation.Required,
    },
  });

  useEffect(() => {
    if (taskLists?.length && !values.taskListId) {
      setValue("taskListId", String((taskLists.find((taskList) => taskList.isDefault) ?? taskLists[0]).id));
    }
  }, [taskLists]);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={props.task ? Icon.Check : Icon.Plus}
            onSubmit={handleSubmit}
            title={props.task ? "Save Task" : "Create Task"}
          />
          {!props.onSave && (
            <ActionPanel.Section>
              <SignOutAction />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
      isLoading={isLoading}
      navigationTitle={props.onSave && (props.task ? "Edit Task" : "Create Task")}
    >
      <Form.TextField placeholder="Call the bank" title="Title" {...itemProps.name} />
      {props.isShared ? (
        <Form.Description text="This task is shared with you: its owner chooses its list." title="List" />
      ) : (
        <Form.Dropdown title="List" {...itemProps.taskListId}>
          {(taskLists ?? []).map((taskList) => (
            <Form.Dropdown.Item key={taskList.id} title={withEmoji(taskList)} value={String(taskList.id)} />
          ))}
        </Form.Dropdown>
      )}
      <Form.DatePicker title="Deadline" {...itemProps.deadline} />
      <Form.TextArea placeholder="Optional" title="Notes" {...itemProps.notes} />
    </Form>
  );
}
