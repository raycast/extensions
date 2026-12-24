// Sorting, searching and safely ending processes. Pure, apart from `end`, which is handed a way to run commands.
import { memorySize, rate } from "./format";
import type { Process } from "./snapshot";

export type SortKey = "cpu" | "memory" | "gpu" | "disk";
export const SORT_TITLE: Record<SortKey, string> = { cpu: "CPU", memory: "Memory", gpu: "GPU", disk: "Disk" };
export const isSortKey = (v: unknown): v is SortKey => typeof v === "string" && v in SORT_TITLE;

const amount = (p: Process, key: SortKey): number =>
  key === "disk" ? (p.diskRead ?? 0) + (p.diskWrite ?? 0) : (p[key] ?? 0);

export function amountText(p: Process, key: SortKey): string {
  const v = amount(p, key);
  if (key === "memory") return memorySize(v);
  if (key === "disk") return rate(v);
  return `${v.toFixed(1)}%`;
}

export function listProcesses(all: Process[], key: SortKey, search: string, limit: number): Process[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return all
    .filter((p) => {
      const text = `${p.name} ${p.pid} ${p.user ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => amount(b, key) - amount(a, key) || a.pid - b.pid)
    .slice(0, limit);
}

/** "/Applications/Safari.app" for anything inside an app, so its icon can be shown. The outermost app wins. */
export function appBundle(path: string | undefined): string | undefined {
  return /^(\/.*?\.app)(\/|$)/.exec(path ?? "")?.[1];
}

type Run = (
  file: string,
  args: string[],
) => Promise<{ code: number | null; stdout: string; stderr: string; error?: string }>;
export type EndResult = "sent" | "gone" | "changed" | "refused" | "failed";

/**
 * Asks a process to quit, or forces it to. IDs are reused, so it first checks that this one still belongs to the process
 * the user chose.
 */
export async function endProcess(run: Run, p: Pick<Process, "pid" | "name">, force: boolean): Promise<EndResult> {
  if (!Number.isInteger(p.pid) || p.pid <= 1) return "refused";
  const now = await run("/bin/ps", ["-c", "-p", String(p.pid), "-o", "comm="]);
  if (now.error) return "failed";
  const name = now.stdout.trim();
  if (!name) return "gone";
  if (name !== p.name) return "changed";
  const r = await run("/bin/kill", [force ? "-KILL" : "-TERM", String(p.pid)]);
  if (r.code === 0) return "sent";
  if (/not permitted/i.test(r.stderr)) return "refused";
  return /no such process/i.test(r.stderr) ? "gone" : "failed";
}
