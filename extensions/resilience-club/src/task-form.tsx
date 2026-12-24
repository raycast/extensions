import { Action, ActionPanel, Form, Icon, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { FormValidation, showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useEffect } from "react";
import { createTask, fetchTaskLists, updateTask } from "./api";
import { getDeadlineFields, getTaskDeadline } from "./deadlines";
import { refreshMenuBar } from "./menu-bar-refresh";
import SignOutAction from "./sign-out-action";
import { getLastTaskListId, getPreferredTaskList, rememberTaskList } from "./task-lists";

export default function TaskForm(props: {
  draftValues?: TaskFormValues;
  enableDrafts?: boolean;
  initialName?: string;
  isShared?: boolean;
  onSave?: (task: Task, toast: Toast) => void;
  task?: Task;
}) {
  const { data: taskLists, isLoading } = useCachedPromise(fetchTaskLists);
  const initialDeadline = getTaskDeadline(props.task);
  const initialNotes = props.task?.notesActive ? props.task.notes : "";

  const { handleSubmit, itemProps, setValue, values } = useForm<TaskFormValues>({
    initialValues: {
      deadline: props.draftValues?.deadline ?? initialDeadline,
      name: props.task?.name ?? (props.initialName || props.draftValues?.name) ?? "",
      notes: props.task ? initialNotes : (props.draftValues?.notes ?? ""),
      taskListId: props.task ? String(props.task.taskListId) : (props.draftValues?.taskListId ?? getLastTaskListId()),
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
            ...(notes !== initialNotes.trim() && { notes, notesActive: notes !== "" }),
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

          rememberTaskList(taskListId);
        }

        await refreshMenuBar();

        if (props.onSave) {
          toast.style = Toast.Style.Success;
          toast.title = props.task ? "Task saved" : "Task created";
          toast.message = task.name;

          props.onSave(task, toast);
        } else {
          const taskList = taskLists?.find((currentTaskList) => currentTaskList.id === taskListId);

          await toast.hide();
          await showHUD(taskList ? `Task created in ${taskList.name}` : "Task created");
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
    const preferredTaskList = getPreferredTaskList(taskLists ?? []);
    const isTaskListKnown = taskLists?.some((taskList) => String(taskList.id) === values.taskListId);

    if (!props.task && preferredTaskList && !isTaskListKnown) {
      setValue("taskListId", String(preferredTaskList.id));
    }
  }, [taskLists]);

  return (
    <Form
      enableDrafts={props.enableDrafts}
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
          {(values.taskListId ? (taskLists ?? []) : []).map((taskList) => (
            <Form.Dropdown.Item
              key={taskList.id}
              title={taskList.name.toLocaleUpperCase()}
              value={String(taskList.id)}
            />
          ))}
        </Form.Dropdown>
      )}
      <Form.DatePicker title="Deadline" {...itemProps.deadline} />
      <Form.TextArea placeholder="Optional" title="Notes" {...itemProps.notes} />
    </Form>
  );
}
