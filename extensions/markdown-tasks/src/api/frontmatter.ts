import YAML from "yaml";

const FRONTMATTER_REGEX = /^---\s*\n([\s\S]*?)\n---/m;

/** Parses a note's YAML frontmatter; undefined when there is none or it doesn't parse. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parsedYAMLFrontmatter(str: string): any {
  const frontmatter = str.match(FRONTMATTER_REGEX);
  if (!frontmatter) return undefined;
  try {
    return YAML.parse(frontmatter[1], { logLevel: "error" });
  } catch {
    return undefined;
  }
}

/** A frontmatter value as a list: arrays as is, text split on commas. */
export function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") return value.split(",").map((v) => v.trim());
  if (value === undefined || value === null) return [];
  return [String(value)];
}
