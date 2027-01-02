import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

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

// A rename can occur anywhere, including long before the final message.
// Read one transcript at a time after the initial list is available.
export async function latestSessionTitle(
  filePath: string,
  signal: AbortSignal,
) {
  if (signal.aborted) return;
  const stream = createReadStream(filePath, { signal });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    let latest: string | undefined;
    for await (const line of lines) {
      if (signal.aborted) return;
      latest = readCustomTitle(line) ?? latest;
    }
    return latest;
  } finally {
    lines.close();
    stream.destroy();
  }
}
