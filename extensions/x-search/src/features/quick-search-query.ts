export function resolveQuickSearchQuery(rootSearchText: string | undefined, searchQueryArgument: string): string {
  if (rootSearchText !== undefined) return rootSearchText.trim();
  return searchQueryArgument.trim();
}
