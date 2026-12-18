// Small files in the folder the launcher gives this extension. Raycast and Tinycast each have their own.
import { environment } from "@raycast/api";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "fs";
import { join } from "path";

/** A machine's ID can hold any letter, such as ":" or "/". */
export const fileName = (id: string) => encodeURIComponent(id).replace(/\*/g, "%2A");

function pathTo(name: string): string {
  const folder = environment.supportPath;
  if (!existsSync(folder)) mkdirSync(folder, { recursive: true });
  return join(folder, name);
}

export function readText(name: string): string {
  try {
    return readFileSync(pathTo(name), "utf8");
  } catch {
    return "";
  }
}

export function readJson<T>(name: string): T | undefined {
  try {
    return JSON.parse(readText(name)) as T;
  } catch {
    return undefined;
  }
}

/** Written beside the old one and then moved over it, so a reader never sees half a file. */
export function writeText(name: string, text: string): void {
  try {
    const path = pathTo(name);
    // Several commands can write at once.
    const draft = `${path}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    writeFileSync(draft, text);
    renameSync(draft, path);
  } catch {
    // A full disk must not stop the check that would report it.
  }
}
export const writeJson = (name: string, value: unknown) => writeText(name, JSON.stringify(value));

export function appendLine(name: string, line: string): void {
  try {
    appendFileSync(pathTo(name), `${line}\n`);
  } catch {
    // As above.
  }
}

export function sizeOf(name: string): number {
  try {
    return statSync(pathTo(name)).size;
  } catch {
    return 0;
  }
}

export function remove(name: string): void {
  try {
    rmSync(pathTo(name), { force: true });
  } catch {
    // Nothing to remove.
  }
}
