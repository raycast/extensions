import { lstat } from "node:fs/promises";
import { FileKitError } from "../errors";

/** "rwxr-xr--" style text for a mode. */
export function modeString(mode: number, isDir = false): string {
  const bits = "rwxrwxrwx";
  let s = isDir ? "d" : "-";
  for (let i = 0; i < 9; i += 1) s += mode & (1 << (8 - i)) ? bits[i] : "-";
  return s;
}

export function octal(mode: number): string {
  return (mode & 0o777).toString(8).padStart(3, "0");
}

/** Plain-language summary: who can read and change it. */
export function describeMode(mode: number, isDir = false): string {
  const can = (shift: number) => {
    const r = mode & (4 << shift);
    const w = mode & (2 << shift);
    return w ? "read and change" : r ? "read" : "not open";
  };
  const exec = !isDir && mode & 0o111 ? " · runs as a program" : "";
  return `You: ${can(6)} · Group: ${can(3)} · Everyone: ${can(0)}${exec}`;
}

export type PermissionPreset = "private" | "read-only" | "shared-read" | "executable" | "not-executable";

export const PERMISSION_PRESETS: { id: PermissionPreset; label: string; detail: string }[] = [
  { id: "private", label: "Only Me", detail: "You can read and change it; nobody else can open it (600, folders 700)" },
  { id: "shared-read", label: "Others Can Read", detail: "You can change it; everyone can read it (644, folders 755)" },
  { id: "read-only", label: "Read-Only", detail: "Nobody can change it, including you (444, folders 555)" },
  { id: "executable", label: "Make Executable", detail: "Adds permission to run it as a program (+x)" },
  { id: "not-executable", label: "Remove Executable", detail: "Removes permission to run it as a program (−x)" },
];

/** The new mode for an item under a preset. Folders keep the x bits they need to be opened. */
export function applyPreset(mode: number, preset: PermissionPreset, isDir: boolean): number {
  const keepSpecial = mode & 0o7000;
  switch (preset) {
    case "private":
      return keepSpecial | (isDir ? 0o700 : mode & 0o100 ? 0o700 : 0o600);
    case "shared-read":
      return keepSpecial | (isDir ? 0o755 : mode & 0o100 ? 0o755 : 0o644);
    case "read-only":
      return keepSpecial | (isDir ? 0o555 : mode & 0o100 ? 0o555 : 0o444);
    case "executable":
      if (isDir) return mode;
      return mode | ((mode & 0o444) >> 2);
    case "not-executable":
      return isDir ? mode : mode & ~0o111;
  }
}

export interface PermissionPlan {
  path: string;
  isDir: boolean;
  from: number;
  to: number;
}

export async function planPermissions(paths: string[], preset: PermissionPreset): Promise<PermissionPlan[]> {
  const out: PermissionPlan[] = [];
  for (const path of paths) {
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new FileKitError("not-supported", "Symbolic links' permissions can't be changed");
    const from = info.mode & 0o7777;
    out.push({ path, isDir: info.isDirectory(), from, to: applyPreset(from, preset, info.isDirectory()) });
  }
  return out;
}
