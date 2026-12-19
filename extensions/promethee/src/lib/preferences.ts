import { getPreferenceValues } from "@raycast/api";

import { parseTaskFilter, type TaskFilter } from "./tasks";

export interface ExtensionPreferences {
  defaultTaskFilter?: string;
  showCompletedTasks?: boolean;
  oauthClientId?: string;
}

export function taskPreferences(): { filter: TaskFilter; showCompleted: boolean } {
  const values = getPreferenceValues<ExtensionPreferences>();
  return {
    filter: parseTaskFilter(values.defaultTaskFilter),
    showCompleted: Boolean(values.showCompletedTasks),
  };
}
