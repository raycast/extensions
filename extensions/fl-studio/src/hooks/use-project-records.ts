import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectRecord } from "../models/project-record.js";
import { loadProjectRecords, saveProjectRecords } from "../repositories/project-records.js";

export function useProjectRecords() {
  const [records, setRecords] = useState<ProjectRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error>();
  const currentRecords = useRef<ProjectRecord[] | undefined>(undefined);
  const pending = useRef(Promise.resolve());

  // A relink and an edit can arrive together. Apply each to the last successful write.
  const enqueue = useCallback((action: () => Promise<void>) => {
    const operation = pending.current.then(action);
    pending.current = operation.catch(() => undefined);
    return operation;
  }, []);

  const reload = useCallback(
    () =>
      enqueue(async () => {
        setIsLoading(true);
        setLoadError(undefined);
        try {
          const loaded = await loadProjectRecords();
          currentRecords.current = loaded;
          setRecords(loaded);
        } catch (error) {
          currentRecords.current = undefined;
          setRecords([]);
          setLoadError(error instanceof Error ? error : new Error("Could not load project records"));
        } finally {
          setIsLoading(false);
        }
      }),
    [enqueue],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const saveRecords = useCallback(
    (next: ProjectRecord[] | ((current: ProjectRecord[]) => ProjectRecord[])) =>
      enqueue(async () => {
        const current = currentRecords.current;
        if (!current) throw new Error("Project records are not ready to be changed");
        const updated = typeof next === "function" ? next(current) : next;
        if (updated === current) return;

        await saveProjectRecords(updated);
        currentRecords.current = updated;
        setRecords(updated);
      }),
    [enqueue],
  );

  return { records, isReady: !isLoading && !loadError, isLoading, loadError, reload, saveRecords };
}
