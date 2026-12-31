import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function openMealsCommand(
  name: "my-meals" | "plan-my-meals",
  context?: { planner: boolean; review?: boolean },
): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(context && { context }) });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${name === "my-meals" ? "My Meals" : "Plan My Meals"}` });
  }
}
