import { basename } from "node:path";
import type { Backend } from "./backend";
import { assertToolAvailable, runTool, type ToolResult } from "./client";
import { RequestError } from "./errors";
import type { ToolRequest } from "./tools";

export interface BatchOutcome {
  total: number;
  results: ToolResult[];
  failures: Array<{ name?: string; error: unknown }>;
  /** False when the run was refused before any file was sent */
  started: boolean;
}

export interface BatchSummary {
  success: boolean;
  title: string;
  message?: string;
  needsPreferences: boolean;
}

/** Runs the requests one after the other. Stops early only on errors that would also hit the next files. */
export async function runBatch(
  backend: Backend,
  requests: ToolRequest[],
  options: {
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
    fallbackFolder?: string;
    outputFolder?: string;
  } = {},
): Promise<BatchOutcome> {
  const outcome: BatchOutcome = { total: requests.length, results: [], failures: [], started: false };
  try {
    for (const endpoint of new Set(requests.map((request) => request.endpoint))) {
      await assertToolAvailable(backend, endpoint, options.signal);
    }
  } catch (error) {
    outcome.failures.push({ error });
    return outcome;
  }

  outcome.started = true;
  for (const [index, request] of requests.entries()) {
    const name = request.files.length === 1 ? basename(request.files[0]) : undefined;
    options.onProgress?.([requests.length > 1 && `${index + 1}/${requests.length}`, name].filter(Boolean).join(" "));
    try {
      outcome.results.push(await runTool(backend, request, options));
    } catch (error) {
      outcome.failures.push({ name, error });
      if (!(error instanceof RequestError && error.isFileSpecific)) break;
    }
  }
  return outcome;
}

export function summarize({ total, results, failures, started }: BatchOutcome): BatchSummary {
  const last = failures.at(-1)?.error;
  const cancelled = isCancellation(last);
  const needsPreferences = failures.some(
    ({ error }) => error instanceof RequestError && error.options.needsPreferences === true,
  );
  const unmatched = results.filter((result) => result.redactionMatches === 0).map((result) => basename(result.path));
  const warning = unmatched.length > 0 ? `No match, text not redacted: ${unmatched.join(", ")}` : undefined;

  if (failures.length === 0 && !warning) {
    return {
      success: true,
      title: results.length === 1 ? "Saved" : `Saved ${results.length} files`,
      message: results.length === 1 ? basename(results[0].path) : undefined,
      needsPreferences,
    };
  }

  const skipped = total - results.length - failures.length;
  const reasons = failures
    .filter(({ error }) => !isCancellation(error))
    .map(({ name, error }) => describe(error, total > 1 ? name : undefined));
  const message = [warning, ...reasons, started && skipped > 0 && !cancelled && `${skipped} not processed`]
    .filter(Boolean)
    .join(" · ");
  return { success: false, title: failureTitle(), message: message || undefined, needsPreferences };

  function failureTitle(): string {
    if (failures.length === 0) return "Text was not redacted";
    if (total > 1 && results.length > 0) return `${cancelled ? "Cancelled: " : ""}${results.length} of ${total} saved`;
    return cancelled ? "Cancelled" : "Failed";
  }
}

function isCancellation(error: unknown): boolean {
  return error instanceof RequestError && error.options.cancelled === true;
}

function describe(error: unknown, name: string | undefined): string {
  const message = error instanceof Error ? error.message : String(error);
  return name ? `${name}: ${message}` : message;
}
