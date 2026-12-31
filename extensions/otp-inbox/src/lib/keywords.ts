export function parseFilterKeywords(custom: string | undefined, defaults: string[]): string[] {
  const keywords = (custom ?? "")
    .split(",")
    .map((keyword) => keyword.trim().toLowerCase())
    .filter((keyword) => keyword.length > 0);
  return keywords.length > 0 ? keywords : defaults;
}
