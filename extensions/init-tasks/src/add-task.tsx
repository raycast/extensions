import { LaunchProps, PopToRootType, showHUD, showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useRef } from "react";
import { request, Todo } from "./api";
import TaskForm, { TaskValues, whenOf } from "./components/TaskForm";
import { isoDay } from "./data";

export default function Command(props: LaunchProps<{ arguments: Arguments.AddTask }>) {
  // One key per form, so pressing Save twice makes one task.
  const idempotencyKey = useRef(randomUUID());

  async function create(values: TaskValues) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Adding task…" });
    const { whenDate, someday } = whenOf(values);
    try {
      await request<Todo>("POST", "/todos", {
        idempotencyKey: idempotencyKey.current,
        body: {
          title: values.title,
          ...(values.notes.trim() ? { description: values.notes } : {}),
          ...(whenDate ? { whenDate } : {}),
          ...(someday ? { status: "someday" } : {}),
          ...(values.deadline ? { deadline: isoDay(values.deadline) } : {}),
          ...(values.parentId ? { parentId: values.parentId } : {}),
          ...(values.tags.length ? { tags: values.tags } : {}),
          ...(values.priority ? { priority: values.priority } : {}),
        },
      });
      await toast.hide();
      await showHUD(`Added “${values.title}”`, { popToRootType: PopToRootType.Immediate });
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't add the task";
      toast.message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  return (
    <TaskForm
      navigationTitle="Add Task"
      submitTitle="Add Task"
      initial={{ title: props.arguments.title ?? props.fallbackText ?? "" }}
      onSubmit={create}
    />
  );
}
