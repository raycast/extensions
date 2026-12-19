import { Icon, confirmAlert } from "@raycast/api";
import { eatTime, weekLabel } from "./planning";

export interface MealReminder {
  weekStart: string;
  deadline: string;
  hasDraft: boolean;
  snoozeUntil?: string;
}

export function showMealReminder({ weekStart, deadline, hasDraft, snoozeUntil }: MealReminder) {
  return confirmAlert({
    title: hasDraft ? "Finish your meal plan" : "Plan next week’s meals",
    message: `Meals for ${weekLabel(weekStart)} are due ${eatTime(deadline)}.${hasDraft ? " Your draft is saved on this device." : ""}`,
    icon: Icon.Calendar,
    primaryAction: { title: hasDraft ? "Resume Draft" : "Plan My Meals" },
    dismissAction: { title: snoozeUntil ? `Remind Me at ${snoozeUntil}` : "Dismiss" },
  });
}
