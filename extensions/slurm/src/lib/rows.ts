// Splitting `squeue -o "a|b|…"` rows. Job names are free text and may contain
// the `|` separator itself; a plain split then shifts every later column (state,
// times, GPUs) by one. Every other column is Slurm-controlled and can't contain
// `|`, so when a row has extra fields they all belong to the name column.
export function splitRow(row: string, fieldCount: number, nameIndex: number): string[] {
  const p = row.split("|");
  const extra = p.length - fieldCount;
  if (extra <= 0) return p;
  return [
    ...p.slice(0, nameIndex),
    p.slice(nameIndex, nameIndex + extra + 1).join("|"),
    ...p.slice(nameIndex + extra + 1),
  ];
}
