import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { DateTime } from "luxon";
import { lineFormat } from "../../api/dateMarkers";
import { TaskRoot } from "../../api/taskRoot";
import {
  applyLineEdit,
  canSaveTaskTitle,
  childNotes,
  editTaskBlock,
  lineEdits,
  notesToChildren,
  MarkdownTask,
  taskTitle,
  whenOf,
} from "../../api/tasks.service";
import { taskKey } from "./taskUi";
import { runUndoable } from "./undoUi";

interface Values {
  title: string;
  notes: string;
  start: Date | null;
  due: Date | null;
}

const fromIso = (iso?: string) => (iso ? DateTime.fromISO(iso).toJSDate() : undefined);

export function EditTaskForm(props: {
  task: MarkdownTask;
  root: TaskRoot;
  onSaved: () => Promise<void>;
  /** Optimistic list update, so the list shows the edit as soon as the form closes */
  patch?: (update: (tasks: MarkdownTask[]) => MarkdownTask[]) => void;
}) {
  const { task, root, onSaved, patch } = props;
  const { pop } = useNavigation();
  const title = taskTitle(task);

  async function submit(values: Values) {
    if (!canSaveTaskTitle(task, values.title)) {
      await showToast({ style: Toast.Style.Failure, title: "Title can't be empty" });
      return;
    }
    const editLine = (line: string) =>
      lineEdits.setDate(
        lineEdits.setWhen(lineEdits.setTitle(line, values.title, task.globalFilter), values.start),
        "due",
        values.due,
        lineFormat(line)
      );
    // Close only after the write succeeds, so a failed save keeps the form and its input.
    const saved = await runUndoable({
      work: () =>
        editTaskBlock(root.path, task, (block) => {
          const line = editLine(block[0]);
          return [line, ...notesToChildren(values.notes, line)];
        }),
      success: "Updated task",
      message: values.title.trim(),
      reload: onSaved,
    });
    if (!saved) return;
    if (patch) {
      const edited = applyLineEdit(task, editLine);
      const updated = { ...edited, children: notesToChildren(values.notes, edited.raw) };
      patch((all) => all.map((t) => (taskKey(t) === taskKey(task) ? updated : t)));
    }
    pop();
    await onSaved();
  }

  return (
    <Form
      navigationTitle="Edit Task"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" icon={Icon.Checkmark} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" placeholder="Task title" defaultValue={title} />
      <Form.TextArea
        id="notes"
        title="Notes"
        placeholder="Optional"
        defaultValue={childNotes(task).join("\n")}
        info="Each line is a sub-item. Indent with spaces to nest."
      />
      <Form.DatePicker id="start" title="When" type={Form.DatePicker.Type.Date} defaultValue={fromIso(whenOf(task))} />
      <Form.DatePicker id="due" title="Deadline" type={Form.DatePicker.Type.Date} defaultValue={fromIso(task.due)} />
    </Form>
  );
}
