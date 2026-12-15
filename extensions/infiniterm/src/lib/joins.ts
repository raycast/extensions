import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// A host joined before, as the app's "Join: connect to host..." palette lists it.
export type JoinedHost = {
  folder: string;
  host: string;
  name?: string;
  ssh?: string;
  ift?: string;
  // Unix seconds; 0 for a folder made before join.json existed (infiniterm 0.6.19).
  joined: number;
};

export type NewJoin = { host: string; name?: string; color?: string };

// Each joined host has a viewer folder here, written only after the host passed its checks.
// The app honours INFINITERM_DATA_DIR, which Raycast does not inherit, so this is the default location only.
const JOINS_DIR = join(homedir(), ".infiniterm", "joins");

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

function readHost(folder: string): JoinedHost {
  try {
    const rec = JSON.parse(readFileSync(join(JOINS_DIR, folder, "join.json"), "utf8")) as Record<string, unknown>;
    const host = str(rec.host);
    if (host) {
      return {
        folder,
        host,
        name: str(rec.name),
        ssh: str(rec.ssh),
        ift: str(rec.ift),
        joined: typeof rec.joined === "number" ? rec.joined : 0,
      };
    }
  } catch {
    // No readable join.json: an older folder, named after the host.
  }
  return { folder, host: folder, joined: 0 };
}

export const hostLabel = (h: JoinedHost) => h.name ?? h.host;

// Same order as the app: most recently joined first, then by label.
export function listJoinedHosts(): JoinedHost[] {
  let folders: string[];
  try {
    folders = readdirSync(JOINS_DIR);
  } catch {
    return [];
  }
  return folders
    .filter((f) => !f.startsWith(".") && statSync(join(JOINS_DIR, f), { throwIfNoEntry: false })?.isDirectory())
    .map(readHost)
    .sort((a, b) => b.joined - a.joined || hostLabel(a).toLowerCase().localeCompare(hostLabel(b).toLowerCase()));
}

// What the palette passes again. The colour is not repeated: ift reuses the one saved in the folder.
export function rejoinArgs(h: JoinedHost): string[] {
  return [
    h.host,
    ...(h.name ? ["--name", h.name] : []),
    ...(h.ssh ? ["--ssh-args", h.ssh] : []),
    ...(h.ift ? ["--ift", h.ift] : []),
  ];
}

export function newJoinArgs(j: NewJoin): string[] {
  return [j.host, ...(j.name ? ["--name", j.name] : []), ...(j.color ? ["--color", j.color] : [])];
}

// ift's own rules: one word, not an option. Returns the problem, or undefined when the host is usable.
export function hostProblem(host: string): string | undefined {
  if (!host) return "Enter a host";
  if (host.startsWith("-")) return "A host cannot start with -";
  if (/\s/.test(host)) return "A host cannot contain spaces";
  return undefined;
}

export const colorProblem = (color: string) =>
  !color || /^#?[0-9a-fA-F]{6}$/.test(color) ? undefined : "Six hex digits, like 3b82f6";
