import { LocalStorage } from "@raycast/api";
import { Feature, PERIODS, ProjectSelection } from "./types";
export async function readSelection(feature: Feature): Promise<ProjectSelection | undefined> {
  const raw = await LocalStorage.getItem<string>(`project-insights:${feature}`);
  if (!raw) return undefined;
  const value = JSON.parse(raw) as ProjectSelection;
  if (
    !value ||
    typeof value.projectId !== "string" ||
    typeof value.projectName !== "string" ||
    typeof value.ownerId !== "string"
  )
    throw new Error("Choose a project again from the command");
  return { ...value, period: PERIODS.some((period) => period.value === value.period) ? value.period : "7d" };
}
export async function saveSelection(feature: Feature, selection: ProjectSelection) {
  await LocalStorage.setItem(`project-insights:${feature}`, JSON.stringify(selection));
}
