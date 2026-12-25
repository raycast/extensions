import path from "node:path";
import { lstat, realpath } from "node:fs/promises";

type Result =
  | { kind: "empty" | "cancelled" | "protected" | "busy" }
  | { kind: "selectionError"; error: unknown }
  | { kind: "done"; moved: number; failed: number };

type PathIdentity = {
  resolved: string;
  entryDev: bigint;
  entryIno: bigint;
  targetDev: bigint;
  targetIno: bigint;
};

type Dependencies = {
  getSelection: () => Promise<{ path: string }[]>;
  confirm: (paths: string[]) => Promise<boolean>;
  trash: (path: string) => Promise<void>;
  inspectPath: (path: string) => Promise<PathIdentity>;
};

export async function inspectTrashPath(source: string): Promise<PathIdentity> {
  const entry = await lstat(source, { bigint: true });
  const resolved = await realpath(source);
  const target = await lstat(resolved, { bigint: true });
  const after = await lstat(source, { bigint: true });
  if (entry.dev !== after.dev || entry.ino !== after.ino) throw new Error("Path changed during inspection");
  return { resolved, entryDev: entry.dev, entryIno: entry.ino, targetDev: target.dev, targetIno: target.ino };
}

function sameIdentity(a: PathIdentity, b: PathIdentity): boolean {
  return (
    a.resolved === b.resolved &&
    a.entryDev === b.entryDev &&
    a.entryIno === b.entryIno &&
    a.targetDev === b.targetDev &&
    a.targetIno === b.targetIno
  );
}

function containsDestination(source: string, target: string): boolean {
  if (!path.isAbsolute(source) || !path.isAbsolute(target)) return true;
  // Conservatively protect case-insensitive macOS volumes as well.
  const relative = path.relative(source.toLowerCase(), target.toLowerCase());
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep));
}

// Capture the selection once, before confirmation; never substitute a search result.
export function createTrashFinderSelection(deps: Dependencies) {
  let running = false;
  return async (destination: string): Promise<Result> => {
    if (running) return { kind: "busy" };
    running = true;
    try {
      let selection: { path: string }[];
      try {
        selection = await deps.getSelection();
      } catch (error) {
        return { kind: "selectionError", error };
      }
      if (!selection.length) return { kind: "empty" };
      const paths = [...new Set(selection.map((item) => item.path))];
      if (paths.some((source) => containsDestination(source, destination))) return { kind: "protected" };

      let originalDestination: PathIdentity;
      const originalPaths = new Map<string, PathIdentity>();
      try {
        originalDestination = await deps.inspectPath(destination);
        for (const source of paths) {
          const identity = await deps.inspectPath(source);
          if (containsDestination(identity.resolved, originalDestination.resolved)) return { kind: "protected" };
          originalPaths.set(source, identity);
        }
      } catch {
        return { kind: "protected" };
      }

      // Reject an unsafe selection as a whole rather than deleting an unexpected subset.
      if (!(await deps.confirm(paths))) return { kind: "cancelled" };

      const stillSafe = async (sources: string[]) => {
        try {
          const target = await deps.inspectPath(destination);
          if (!sameIdentity(originalDestination, target)) return false;
          for (const source of sources) {
            const current = await deps.inspectPath(source);
            if (
              !sameIdentity(originalPaths.get(source)!, current) ||
              containsDestination(current.resolved, target.resolved)
            )
              return false;
          }
          return true;
        } catch {
          return false;
        }
      };
      if (!(await stillSafe(paths))) return { kind: "protected" };

      let moved = 0;
      let failed = 0;
      for (const source of paths) {
        // Recheck immediately before each native trash call. The path-based API still has
        // an unavoidable check/use window; this prevents observed replacements, not every race.
        if (!(await stillSafe([source]))) {
          // Stop the remainder after a changed path; the already confirmed moves are not retried.
          return { kind: "done", moved, failed: paths.length - moved };
        }
        try {
          await deps.trash(source);
          moved++;
        } catch {
          failed++;
        }
      }
      return { kind: "done", moved, failed };
    } finally {
      running = false;
    }
  };
}

type TrashReport = { title: string; message: string; failed: boolean };

// The mutation has already completed. Report its actual counts before any window/navigation
// operations; a presentation failure must never be reported as a failed or retryable mutation.
export async function presentTrashResult(
  outcome: { moved: number; failed: number },
  deps: {
    showReport: (report: TrashReport) => Promise<void>;
    showFallback: (report: TrashReport) => Promise<void>;
    cleanup: () => Promise<void>;
  },
): Promise<{ reported: boolean; cleanedUp: boolean }> {
  const report: TrashReport = {
    title:
      outcome.moved === 0
        ? "No items could be moved to Trash"
        : outcome.failed
          ? "Some items could not be moved to Trash"
          : "Moved to Trash",
    message: `${outcome.moved} moved${outcome.failed ? `, ${outcome.failed} failed` : ""}`,
    failed: outcome.failed > 0,
  };

  let reported = false;
  let cleanedUp = true;
  try {
    await deps.showReport(report);
    reported = true;
  } catch {
    try {
      await deps.showFallback(report);
      reported = true;
    } catch {
      // No trustworthy UI transport is available; never emit a contradictory failure receipt.
    }
  }
  if (outcome.moved > 0 && !reported) return { reported, cleanedUp: false };
  if (outcome.moved > 0) {
    try {
      await deps.cleanup();
    } catch {
      cleanedUp = false;
    }
  }
  return { reported, cleanedUp };
}
