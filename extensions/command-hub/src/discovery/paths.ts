import { homedir } from "node:os";
import { join } from "node:path";

export function raycastConfigDirectory(): string {
  const raw = process.env.RAYCAST_SCHEME?.trim().toLocaleLowerCase() || "raycast";
  const safe = /^raycast(-[a-z0-9]+)?$/.test(raw) ? raw : "raycast";
  return join(homedir(), ".config", safe);
}

export function defaultExtensionsRoot(): string {
  return join(raycastConfigDirectory(), "extensions");
}

export function defaultScriptsRoot(): string {
  return join(raycastConfigDirectory(), "scripts");
}
