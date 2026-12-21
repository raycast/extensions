import { showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { showFailure, soundbar } from "./soundbar";
import { Done } from "./types";

/**
 * Asks `soundbar <args> --json` at once and then every `everyMs` while the view or card is open, so
 * a level that changes in the notch changes here too. Raycast's own hook runs the reads: an answer
 * that arrives after a newer one is dropped, so a slow poll never puts back a volume just changed.
 * A poll is skipped while a read is still out. The last answer is kept between launches and shown
 * at once, but `isLoading` stays true until this launch's first answer (or failure) is in, so a card
 * Raycast saves in the background is never one made from an old answer.
 * `revalidate` asks again at once, after a change.
 */
export function useSoundBar<T>(args: string[], everyMs = 2_000) {
  const [answered, setAnswered] = useState(false);
  const { data, error, isLoading, revalidate } = useCachedPromise((words: string[]) => soundbar<T>(words), [args], {
    keepPreviousData: true,
    // Each view shows what went wrong in its own words; no toast on top of it.
    onError: () => setAnswered(true),
    onData: () => setAnswered(true),
  });
  const busy = useRef(isLoading);
  busy.current = isLoading;
  const again = useRef(revalidate);
  again.current = revalidate;
  const key = args.join(" ");

  useEffect(() => {
    const timer = setInterval(() => {
      if (!busy.current) again.current();
    }, everyMs);
    return () => clearInterval(timer);
  }, [key, everyMs]);

  return { data: data as T | undefined, error, isLoading: !answered, revalidate: () => again.current() };
}

/**
 * For a view's actions: asks SoundBar for a change, says what it did in SoundBar's own sentence,
 * and reads the view again at once, so the row shows the change without waiting for the next
 * reading. Answers whether SoundBar did it.
 */
export function changer(revalidate: () => void, working = "Changing…") {
  return async (args: string[], failed: string): Promise<boolean> => {
    const toast = await showToast({ style: Toast.Style.Animated, title: working });
    try {
      const done = await soundbar<Done>(args);
      toast.style = Toast.Style.Success;
      toast.title = done.message ?? "Done";
      return true;
    } catch (caught) {
      await toast.hide();
      await showFailure(caught, failed);
      return false;
    } finally {
      revalidate();
    }
  };
}
