import type { LaunchProps } from "@raycast/api";
import { TaskForm } from "./lib/task-form";

export default function Command({ draftValues, fallbackText }: LaunchProps<{ draftValues: { goal: string } }>) {
  return <TaskForm initialGoal={draftValues?.goal ?? fallbackText} enableDrafts />;
}
