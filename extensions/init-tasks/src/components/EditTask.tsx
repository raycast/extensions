import { showToast, Toast, useNavigation } from "@raycast/api";
import { request } from "../api";
import { isoDay, Row } from "../data";
import TaskForm, { dayToDate, TaskValues, When, whenOf } from "./TaskForm";

export default function EditTask({ row, onSaved }: { row: Row; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { todo } = row;
  const day = row.occurrenceDate ?? todo.whenDate;
  const when: When = todo.status === "someday" ? "someday" : !day ? "none" : day === isoDay() ? "today" : "date";

  async function save(values: TaskValues) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
    const id = encodeURIComponent(todo.id);
    const which = todo.recurrenceRule
      ? { scope: values.scope ?? "this", ...(row.occurrenceDate ? { occurrenceDate: row.occurrenceDate } : {}) }
      : {};
    try {
      const { whenDate, someday } = whenOf(values);
      await request("PATCH", `/todos/${id}`, {
        body: {
          title: values.title,
          description: values.notes.trim() ? values.notes : null,
          deadline: values.deadline ? isoDay(values.deadline) : null,
          tags: values.tags,
          priority: values.priority || null,
          ...(someday ? {} : { whenDate }),
          ...which,
        },
      });
      if (someday && todo.status !== "someday") await request("POST", `/todos/${id}/someday`, { body: which });
      if ((values.parentId || null) !== todo.parentId) {
        await request("POST", `/todos/${id}/move`, { body: { parentId: values.parentId || null, ...which } });
      }
      toast.style = Toast.Style.Success;
      toast.title = "Saved";
      onSaved();
      pop();
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't save";
      toast.message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  return (
    <TaskForm
      navigationTitle="Edit Task"
      submitTitle="Save"
      repeating={Boolean(todo.recurrenceRule)}
      initial={{
        title: todo.title,
        notes: todo.description ?? "",
        when,
        whenDate: dayToDate(day),
        deadline: dayToDate(todo.deadline),
        parentId: todo.parentId ?? "",
        tags: todo.tags,
        priority: todo.priority ?? "",
      }}
      onSubmit={save}
    />
  );
}
