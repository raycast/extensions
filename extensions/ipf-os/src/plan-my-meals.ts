import { LaunchType, environment, updateCommandMetadata, type LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getMealsDashboard } from "./lib/api/meals";
import { getAuthProvider } from "./lib/auth";
import { mealsAccountKey } from "./lib/meals/drafts";
import { openMealsCommand } from "./lib/meals/navigation";
import { MEALS_TIME_ZONE, nextOpeningForWeek } from "./lib/meals/planning";
import { showMealReminder, type MealReminder } from "./lib/meals/reminder-alert";
import { loadMealPlanningState } from "./lib/meals/service";

async function loadSubtitle(): Promise<string | null> {
  const session = await getAuthProvider().getCachedSession();
  if (!session) return null;

  const dashboard = await getMealsDashboard();
  const state = await loadMealPlanningState(dashboard, mealsAccountKey(session.subject));
  if (state === "waiting") return "Waiting for menu";
  if (state === "submitted") return "Submitted";
  if (state === "draft") return "Draft saved";

  const window = dashboard.windowStatus;
  if (!window.userAvailable) return "Unavailable";
  if (window.canSubmit) return "Ready to plan";

  const opensAt = nextOpeningForWeek(window, dashboard.nextWeekPlan?.week_start);
  if (!opensAt) return "Selection closed";

  const opening = new Intl.DateTimeFormat("en-GB", {
    timeZone: MEALS_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(opensAt);
  return `Menu ready · Opens ${opening} EAT`;
}

export default async function PlanMyMealsCommand({
  launchContext,
}: LaunchProps<{ launchContext: { review?: boolean; reminder?: MealReminder } }>) {
  if (environment.launchType === LaunchType.Background) {
    await updateCommandMetadata({ subtitle: await loadSubtitle().catch(() => "Status unavailable") });
    return;
  }

  const { reminder, review } = launchContext ?? {};
  if (reminder) {
    try {
      if (!(await showMealReminder(reminder))) return;
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Show Meal Reminder" });
      return;
    }
  }
  await openMealsCommand("my-meals", { planner: true, review });
}
