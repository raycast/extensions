import { useEffect, useState } from "react";
import { errorMessage } from "./errors";

export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  delay = 0,
) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setValue(undefined);
    setError(undefined);
    setLoading(true);
    const timer = setTimeout(() => {
      load(controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setValue(result);
        })
        .catch((failure: unknown) => {
          if (!controller.signal.aborted) setError(errorMessage(failure));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load, delay, revision]);
  return {
    value,
    error,
    loading,
    reload: () => setRevision((current) => current + 1),
  };
}
