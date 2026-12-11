import type { ScaffoldFile } from "./types";
import { safeRelativePath } from "./engine";

/**
 * A plain-text way to write a project template:
 *
 *   --- package.json
 *   { "name": "{{slug}}" }
 *   --- bin/run.sh +x
 *   #!/bin/sh
 *   --- assets/
 *
 * "--- path" starts a file, "+x" makes it executable, and a path ending in "/" is an empty folder.
 * A content line that itself starts with "--- " is written with a leading backslash.
 */
export interface ParsedScaffoldText {
  files: ScaffoldFile[];
  folders: string[];
}

const MARKER = /^--- (.+?)(\s+\+x)?\s*$/;

export function parseScaffoldText(text: string): ParsedScaffoldText {
  const files: ScaffoldFile[] = [];
  const folders: string[] = [];
  let current: { path: string; executable: boolean; lines: string[] } | undefined;
  const flush = () => {
    if (!current) return;
    const body = current.lines.join("\n").replace(/\n+$/, "");
    files.push({
      path: current.path,
      content: body ? `${body}\n` : "",
      ...(current.executable ? { executable: true } : {}),
    });
    current = undefined;
  };
  for (const [index, raw] of text.replace(/\r\n/g, "\n").split("\n").entries()) {
    const marker = MARKER.exec(raw);
    if (marker) {
      flush();
      const path = marker[1].trim();
      if (path.endsWith("/")) {
        const folder = safeRelativePath(path.replace(/\/+$/, ""));
        if (!folder) throw new Error(`Line ${index + 1}: "${path}" isn't a valid folder path`);
        folders.push(folder);
        continue;
      }
      if (!safeRelativePath(path)) throw new Error(`Line ${index + 1}: "${path}" isn't a valid file path`);
      if (files.some((f) => f.path === path)) throw new Error(`Line ${index + 1}: "${path}" appears twice`);
      current = { path, executable: Boolean(marker[2]), lines: [] };
      continue;
    }
    if (!current) {
      if (raw.trim()) throw new Error(`Line ${index + 1}: start each file with "--- path/to/file"`);
      continue;
    }
    current.lines.push(raw.startsWith("\\--- ") ? raw.slice(1) : raw);
  }
  flush();
  if (files.length === 0 && folders.length === 0) throw new Error('Add at least one file, like "--- README.md"');
  return { files, folders };
}

export function formatScaffoldText(files: readonly ScaffoldFile[], folders: readonly string[] = []): string {
  const parts = files.map((f) => {
    const body = f.content
      .replace(/\n$/, "")
      .split("\n")
      .map((l) => (l.startsWith("--- ") || l.startsWith("\\--- ") ? `\\${l}` : l))
      .join("\n");
    return `--- ${f.path}${f.executable ? " +x" : ""}\n${body}`;
  });
  return [...parts, ...folders.map((f) => `--- ${f}/`)].join("\n") + "\n";
}

export const SCAFFOLD_TEXT_EXAMPLE = `--- README.md
# {{project}}

Created {{date}}.
--- src/main.ts
console.log("Hello from {{project}}");
--- scripts/setup.sh +x
#!/usr/bin/env bash
set -euo pipefail
--- assets/
`;
