import { useEffect, useState } from "react";
import { NotConnectedError } from "../lib/cli-errors";
import { type ErrorDetails, getErrorDetails } from "../lib/errors";
import { getStatusSync } from "../lib/tailscale";
import type { StatusResponse } from "../lib/types";

export type WidgetStatus<T> =
  { data: T; error?: undefined } | { data?: undefined; error: ErrorDetails; offline: boolean };

function read<T>(select: (status: StatusResponse) => T): WidgetStatus<T> {
  try {
    // a hung tailscaled would block the card until the widget's 30 s run limit
    return { data: select(getStatusSync(5_000)) };
  } catch (err) {
    return {
      error: getErrorDetails(err, "Couldn't read Tailscale status."),
      offline: err instanceof NotConnectedError,
    };
  }
}

// polls `tailscale status` while the card is visible, keeping only what `select` picks
// a new render expires the previous card's actions, so state changes only when the selection does
export function useWidgetStatus<T>(select: (status: StatusResponse) => T) {
  const [state, setState] = useState<WidgetStatus<T>>();

  function refresh() {
    const next = read(select);
    setState((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }

  useEffect(() => {
    refresh();
    // matches the menu bar command's 10s interval
    const id = setInterval(refresh, 10_000);
    return () => clearInterval(id);
  }, []);

  return { state, refresh };
}
