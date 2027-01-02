import { getPreferenceValues } from "@raycast/api";
import { ExtensionPreferences } from "./api/client";
import { TaskForm } from "./views/TaskForm";

export default function Command() {
  const { defaultBoardId } = getPreferenceValues<ExtensionPreferences>();
  return (
    <TaskForm
      defaultBoardId={defaultBoardId ? Number(defaultBoardId) : undefined}
    />
  );
}
