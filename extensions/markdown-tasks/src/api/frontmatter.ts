import YAML from "yaml";

const FRONTMATTER_REGEX = /^---\s*\n([\s\S]*?)\n---/m;

/** Parses a note's YAML frontmatter; undefined when there is none or it doesn't parse. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parsedYAMLFrontmatter(str: string): any {
  const frontmatter = str.match(FRONTMATTER_REGEX);
  if (!frontmatter) return undefined;
  try {
    return YAML.parse(frontmatter[0].replaceAll("---", ""), { logLevel: "error" });
  } catch {
    return undefined;
  }
}
