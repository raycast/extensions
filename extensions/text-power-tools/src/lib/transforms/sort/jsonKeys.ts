import { JsonSortIndent, sortJsoncKeys } from "../jsonc";

export type { JsonSortIndent };

export function sortJsonKeys(
  input: string,
  direction: "ascending" | "descending",
  indent: JsonSortIndent = "2",
  priority: string[] = [],
  depth = Infinity,
): string {
  return sortJsoncKeys(input, direction, indent, priority, depth);
}
