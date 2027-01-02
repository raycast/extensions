import { isAbsolute, normalize } from "node:path";
import { isRecord } from "../storage/versioned";

/** What a deep link to Run Workflow may carry. */
export interface RunLaunchContext {
  workflowId: string;
  /** Input values; missing ones use the workflow's defaults. */
  inputs?: Record<string, string>;
  /** Files to run on instead of the Finder selection (absolute paths). */
  paths?: string[];
}

/** Validates launch context from a deep link, Quicklink, script or Shortcut. Unsafe parts are dropped. */
export function parseLaunchContext(value: unknown): RunLaunchContext | undefined {
  if (!isRecord(value) || typeof value.workflowId !== "string" || !/^workflow-[a-f0-9-]{36}$/.test(value.workflowId))
    return undefined;
  const inputs: Record<string, string> = {};
  if (isRecord(value.inputs)) {
    for (const [k, v] of Object.entries(value.inputs)) {
      if (/^[A-Za-z0-9_-]{1,30}$/.test(k) && (typeof v === "string" || typeof v === "number"))
        inputs[k] = String(v).slice(0, 200);
    }
  }
  const paths = Array.isArray(value.paths)
    ? value.paths
        .filter((p): p is string => typeof p === "string" && isAbsolute(p) && !p.split("/").includes(".."))
        .map((p) => normalize(p))
        .slice(0, 5000)
    : [];
  return {
    workflowId: value.workflowId,
    ...(Object.keys(inputs).length ? { inputs } : {}),
    ...(paths.length ? { paths } : {}),
  };
}

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * A double-clickable .command script (or something to call from Terminal, cron, Hazel or Shortcuts'
 * "Run Shell Script") that runs the workflow in FileKit on the files passed to it, or the Finder
 * selection when there are none. `link` is the deep link without context.
 */
export function workflowScript(
  name: string,
  workflowId: string,
  link: string,
  inputs: Record<string, string> = {},
): string {
  const builder = `ObjC.import("Foundation");
function run(argv) {
  const cwd = $.NSFileManager.defaultManager.currentDirectoryPath.js;
  const ctx = { workflowId: ${JSON.stringify(workflowId)}${Object.keys(inputs).length ? `, inputs: ${JSON.stringify(inputs)}` : ""} };
  if (argv.length) ctx.paths = argv.map((p) => $(p.startsWith("/") ? p : cwd + "/" + p).stringByStandardizingPath.js);
  const link = ${JSON.stringify(link)};
  return link + (link.includes("?") ? "&" : "?") + "context=" + encodeURIComponent(JSON.stringify(ctx));
}`;
  return `#!/bin/sh
# FileKit workflow: ${name.replace(/\n/g, " ")}
# Runs it in Raycast on the files given as arguments, or on the Finder selection when there are none.
# Usage: ./script.command [file ...]   (set FILEKIT_PRINT=1 to print the link instead of opening it)
URL=$(/usr/bin/osascript -l JavaScript -e ${sh(builder)} "$@") || exit 1
if [ -n "$FILEKIT_PRINT" ]; then echo "$URL"; else /usr/bin/open "$URL"; fi
`;
}

/** Deep link with a context, the way Raycast expects it (context is URL-encoded JSON). */
export function linkWithContext(link: string, context: RunLaunchContext): string {
  return `${link}${link.includes("?") ? "&" : "?"}context=${encodeURIComponent(JSON.stringify(context))}`;
}
