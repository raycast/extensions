import { Icon } from "@raycast/api";
import { SearchResult } from "./types";

export function getIcon(item: SearchResult, isDict = false): Icon {
  if (item.isHistory) {
    return Icon.Clock;
  }
  if (item.isNavigation) {
    return Icon.Link;
  }
  if (isDict) {
    return Icon.Book;
  }
  return Icon.MagnifyingGlass;
}

export function getCopyableMeaning(item: SearchResult): string | undefined {
  if (item.meaning && item.meaning.trim()) {
    return item.meaning.trim();
  }
  if (item.description && item.description.trim() && !item.description.startsWith("Search ")) {
    return item.description.trim();
  }
  return undefined;
}

export function formatWordAndMeaning(item: SearchResult): string {
  const meaning = getCopyableMeaning(item);
  const headword = item.reading ? `${item.query} (${item.reading})` : item.query;

  if (meaning) {
    return `${headword} - ${meaning}`;
  }
  return headword;
}

export function buildDictionaryDetailMarkdown(item: SearchResult): string {
  const meaning = getCopyableMeaning(item);
  const lines: string[] = [`# ${item.query}`];

  if (item.reading) {
    lines.push("", `**Reading:** ${item.reading}`);
  }

  lines.push("", "### Meaning");

  if (meaning) {
    lines.push("", meaning);
  } else {
    lines.push(
      "",
      "_No inline meaning is provided by Naver's autocomplete API for this entry. Use Open in Browser to view full definitions on Naver Dictionary._",
    );
  }

  return lines.join("\n");
}
