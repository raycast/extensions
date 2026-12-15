import { Color } from "@raycast/api";
import { useEffect, useState } from "react";
import { VitalsMissingError, vitals } from "./vitals";

/**
 * Asks `vitals <args> --json` at once, then every `everyMs` for as long as Raycast keeps the widget
 * running, which it does while the card is on screen. A hidden widget is run once per the manifest's
 * interval instead: the first answer ends that run.
 */
export function useLive<T>(args: string[], everyMs: number, timeoutMs?: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [isLoading, setLoading] = useState(true);
  const key = args.join(" ");
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      try {
        const value = await vitals<T>(args, timeoutMs);
        if (!alive) return;
        setData(value);
        setError(undefined);
      } catch (caught) {
        if (!alive) return;
        setError(caught as Error);
      } finally {
        if (alive) {
          setLoading(false);
          timer = setTimeout(ask, everyMs);
        }
      }
    };
    ask();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, everyMs]);
  return { data, error, isLoading };
}

/** What a card says when Vitals can't answer: not installed, or not answering, with what to do. */
export function emptyFor(error?: Error): { title: string; subtitle?: string } | undefined {
  if (!error) return undefined;
  if (error instanceof VitalsMissingError)
    return { title: "Vitals isn't installed", subtitle: "Get it at vitalsmac.com" };
  return { title: "Vitals isn't answering", subtitle: error.message };
}

/** A temperature's colour: Vitals' own below 85 °C, orange from 85, red from 95. */
export function heatColor(celsius: number | undefined, normal: string): string | Color {
  if (celsius === undefined) return normal;
  if (celsius >= 95) return Color.Red;
  if (celsius >= 85) return Color.Orange;
  return normal;
}

/** Local midnight, where a chart of today starts. */
export function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}
