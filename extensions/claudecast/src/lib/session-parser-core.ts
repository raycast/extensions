export const METADATA_SOFT_LINE_LIMIT = 50;

export function shouldStopMetadataScan(
  lineCount: number,
  sawUserEntry: boolean,
): boolean {
  return sawUserEntry && lineCount >= METADATA_SOFT_LINE_LIMIT;
}

export function isMissingPathError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

export function readCustomTitle(line: string): string | undefined {
  if (!line.includes('"customTitle"')) return;
  try {
    const entry = JSON.parse(line);
    if (
      entry?.type === "custom-title" &&
      typeof entry.customTitle === "string"
    ) {
      return entry.customTitle.trim() || undefined;
    }
  } catch {
    // An actively written transcript may end with a partial record.
  }
  return undefined;
}
