import { LaunchType, environment, launchCommand } from "@raycast/api";

async function refreshCommand(name: string): Promise<void> {
  if (environment.entryPointName === name) return;
  await launchCommand({ name, type: LaunchType.Background }).catch(() => undefined);
}

export const refreshMealPlanningStatus = () => refreshCommand("plan-my-meals");

export async function refreshMealsStatus(): Promise<void> {
  await Promise.all([
    refreshMealPlanningStatus(),
    process.platform === "darwin" ? refreshCommand("meals-status") : undefined,
  ]);
}
