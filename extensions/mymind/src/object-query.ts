import { getObjectDisplayTitle } from "./display-title";
import { getQuotation } from "./text-card";
import type { MyMindObject } from "./types";

export type TypeFilter = "all" | "image" | "article" | "note" | "video" | "pdf";

export function buildObjectQuery(searchText: string, typeFilter: TypeFilter, prefix?: string): string | undefined {
  const parts = [
    prefix?.trim() || undefined,
    typeFilter !== "all" ? `type:${typeFilter}` : undefined,
    searchText.trim() || undefined,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(" && ") : undefined;
}

export function matchesLocalFilter(item: MyMindObject, filter: string): boolean {
  const quote = getQuotation(item);
  return [
    getObjectDisplayTitle(item),
    item.url,
    item.summary,
    quote?.name,
    quote?.body,
    typeof item.content?.body === "string" ? item.content.body : "",
    ...item.tags.map((tag) => tag.name),
  ].some((value) => value?.toLowerCase().includes(filter));
}
