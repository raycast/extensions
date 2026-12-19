// Raycast passes the root search text as `fallbackText`, also when the user
// typed the command's own name to find it ("search pap" + Enter). That text is
// not a query: ignore it when it is (a prefix of) the command title.
export function launchText(fallbackText: string | undefined, commandTitle: string): string {
  const text = (fallbackText ?? "").trim();
  if (!text) return "";
  const typed = text.toLowerCase().replace(/\s+/g, " ");
  const title = commandTitle.toLowerCase();
  if (title.startsWith(typed) || typed === title) return "";
  return text;
}
