import { useCallback, useEffect, useState } from "react";
import { showError } from "./sonora";

/**
 * Loads when the view opens, and again on `reload`. `load` must be defined outside the component. It can show part of the
 * data before the rest is there.
 */
export function useLoad<T>(load: (show: (data: T) => void) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [isLoading, setIsLoading] = useState(true);
  const [turn, setTurn] = useState(0);
  const reload = useCallback(() => setTurn((before) => before + 1), []);
  useEffect(() => {
    load(setData)
      .then(setData, showError)
      .finally(() => setIsLoading(false));
  }, [load, turn]);
  return { data, isLoading, reload };
}
