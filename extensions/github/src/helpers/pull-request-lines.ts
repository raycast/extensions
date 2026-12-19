import { patchCoordinates } from "@mattbusel/throng-review/coordinates";

function ranges(lines: number[]): string {
  const ranges: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const start = lines[i];
    while (lines[i + 1] === lines[i] + 1) i++;
    ranges.push(start === lines[i] ? String(start) : `${start}-${lines[i]}`);
  }

  return ranges.join(", ");
}

export function visibleChangedLines(patch: string) {
  const added: number[] = [];
  const removed: number[] = [];

  for (const row of patchCoordinates(patch)) {
    if (row.type === "added") added.push(row.newLine);
    if (row.type === "removed") removed.push(row.oldLine);
  }

  if (!added.length && !removed.length) return undefined;
  return { added: ranges(added), removed: ranges(removed) };
}
