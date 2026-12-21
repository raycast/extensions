import { showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { showFailure, soundbar } from "./soundbar";
import { Done } from "./types";

/**
 * Asks `soundbar <args> --json` at once and then every `everyMs` while the view is open, so a
 * level that changes in the notch changes here too. `revalidate` asks again at once, after a change.
 */
export function useSoundBar<T>(args: string[], everyMs = 2_000) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [isLoading, setLoading] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = useRef(true);
  const key = args.join(" ");

  const ask = async () => {
    if (timer.current) clearTimeout(timer.current);
    try {
      const value = await soundbar<T>(args);
      if (!alive.current) return;
      setData(value);
      setError(undefined);
    } catch (caught) {
      if (!alive.current) return;
      setError(caught as Error);
    } finally {
      if (alive.current) {
        setLoading(false);
        timer.current = setTimeout(ask, everyMs);
      }
    }
  };

  useEffect(() => {
    alive.current = true;
    ask();
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [key, everyMs]);

  return { data, error, isLoading, revalidate: ask };
}

/**
 * For a view's actions: asks SoundBar for a change, says what it did in SoundBar's own sentence,
 * and reads the view again at once, so the row shows the change without waiting for the next reading.
 */
export function changer(revalidate: () => void, working = "Changing…") {
  return async (args: string[], failed: string) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: working });
    try {
      const done = await soundbar<Done>(args);
      toast.style = Toast.Style.Success;
      toast.title = done.message ?? "Done";
    } catch (caught) {
      await toast.hide();
      await showFailure(caught, failed);
    }
    revalidate();
  };
}
