/** Comma separated preference value → unique, trimmed directory list. */
export function parseScanDirectories(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  return [
    ...new Set(
      value
        .split(",")
        .map((directory) => directory.trim())
        .filter(Boolean),
    ),
  ];
}
