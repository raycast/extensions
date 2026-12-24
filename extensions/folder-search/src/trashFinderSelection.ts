import path from "node:path";

type Result = { kind: "empty" | "cancelled" | "protected" | "busy" } | { kind: "done"; moved: number; failed: number };

type Dependencies = {
  getSelection: () => Promise<{ path: string }[]>;
  confirm: (paths: string[]) => Promise<boolean>;
  trash: (path: string) => Promise<void>;
  resolvePath?: (path: string) => Promise<string>;
};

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
      } catch {
        return { kind: "empty" };
      }
      if (!selection.length) return { kind: "empty" };
      const paths = [...new Set(selection.map((item) => item.path))];
      // Reject an unsafe selection as a whole, rather than deleting an unexpected subset.
      const containsDestination = (source: string, target: string) => {
        if (!path.isAbsolute(source) || !path.isAbsolute(target)) return true;
        // Conservatively protect case-insensitive macOS volumes as well.
        const relative = path.relative(source.toLowerCase(), target.toLowerCase());
        return (
          relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep))
        );
      };
      if (paths.some((source) => containsDestination(source, destination))) return { kind: "protected" };
      if (deps.resolvePath) {
        try {
          const resolvedDestination = await deps.resolvePath(destination);
          for (const source of paths) {
            if (containsDestination(await deps.resolvePath(source), resolvedDestination)) return { kind: "protected" };
          }
        } catch {
          return { kind: "protected" };
        }
      }
      if (!(await deps.confirm(paths))) return { kind: "cancelled" };

      let moved = 0;
      let failed = 0;
      for (const source of paths) {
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
