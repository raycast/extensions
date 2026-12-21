import { homedir } from "node:os";

/**
 * Raycast preference values are NOT shell-expanded: a user typing "~/bin/x"
 * gets the literal string (works in fish/bash because the SHELL expands ~
 * before exec). Adapters must normalize configured paths themselves.
 */
export function expandHome(p: string | undefined): string | undefined {
  const t = p?.trim();
  if (!t) return undefined;
  if (t === "~") return homedir();
  if (t.startsWith("~/") || t.startsWith("~\\")) return `${homedir()}/${t.slice(2)}`;
  return t;
}
