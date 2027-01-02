import type { ActionOrGroup } from "./types";

const GROUP_NAVIGATION_GUARD = "•";

export function getChildPath(currentPath: string[], childId: string): string[] {
  return [...currentPath, childId];
}

export function getParentPath(path: string[]): string[] {
  return path.slice(0, -1);
}

export function getSearchSelectionPath(
  resultPath: string[],
  isGroup: boolean,
): string[] {
  return isGroup ? resultPath : getParentPath(resultPath);
}

export function getIdleSearchText(path: string[]): string {
  return path.length > 0 ? GROUP_NAVIGATION_GUARD : "";
}

export function getVisibleSearchText(text: string): string {
  return text.replaceAll(GROUP_NAVIGATION_GUARD, "");
}

export function isClearingGroupNavigationGuard(
  text: string,
  path: string[],
): boolean {
  return path.length > 0 && text === "";
}

// Raycast may deliver a whole sequence in one search change. Resolve it
// before navigating so a partial match never launches the wrong action.
export function resolveSequence(
  actions: ActionOrGroup[],
  path: string[],
  text: string,
) {
  const nextPath = [...path];
  let item: ActionOrGroup | undefined;
  for (const key of text) {
    const match = actions.find((candidate) => candidate.key === key);
    if (!match) return;
    nextPath.push(match.id);
    item = match;
    actions = match.type === "group" ? match.actions : [];
  }
  return item && { item, path: nextPath };
}
