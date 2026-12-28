import { homedir } from "node:os";

const NUMBER = new Intl.NumberFormat("en-US");

export const formatCount = (n: number) => NUMBER.format(n);

/** `plural(1, "family", "families")` → "1 family"; never "1 families" or "family(s)". */
export function plural(n: number, one: string, many: string): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Paths in logs and the UI, without the home folder: logs get pasted into issues. */
export const tilde = (path: string) => path.replace(homedir(), "~");

/** "Asap Sharp, Caacupe One, and 2 more" */
export function nameSome(names: string[], shown = 3): string {
  if (names.length <= shown) return names.join(", ");
  return `${names.slice(0, shown).join(", ")}, and ${formatCount(names.length - shown)} more`;
}
