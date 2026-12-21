export type SearchScope = "current" | "all";

export function shouldSearchAllReminders(searchText?: string, searchScope?: SearchScope): boolean {
  return searchScope === "all" && (searchText?.trim().length ?? 0) > 0;
}

export function resolveSearchListId(selectedListId: string, searchText?: string, searchScope?: SearchScope): string {
  return shouldSearchAllReminders(searchText, searchScope) ? "all" : selectedListId;
}
