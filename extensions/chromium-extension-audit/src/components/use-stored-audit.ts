import { useCallback, useEffect, useState } from "react";
import { AuditStore } from "../lib/model";
import { repository } from "./use-audit";

// Widgets only read the saved audit: scanning would record events and baselines without the user asking.
export function useStoredAudit() {
  const [state, setState] = useState<AuditStore>();
  const [error, setError] = useState<Error>();
  const [isLoading, setIsLoading] = useState(true);
  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      setState(await repository.read());
      setError(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Could not read the saved audit"));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const initialized = !!state && Object.keys(state.baselines).length > 0;
  const empty = error
    ? { title: "Could not read audit", subtitle: error.message }
    : initialized
      ? undefined
      : { title: "No baseline yet", subtitle: "Open Browser Extensions to scan" };
  return { state, isLoading, reload, empty };
}
