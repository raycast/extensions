import { describeError, isKnownCause } from "./presentation";
import { t } from "./text";
import type { TimeEntry } from "./types";

export interface MenuTimerData {
  entry: TimeEntry | null;
  name?: string;
}

export interface MenuState {
  /** The timer to show; always null while Folnaro is unreachable, so no stale clock keeps running. */
  entry: TimeEntry | null;
  name?: string;
  /** Why nothing can be shown, as the single line of the menu; undefined while Folnaro answers. */
  problem?: string;
}

/**
 * What the "Running Timer" menu bar shows. A cached timer is only good while the last refresh
 * worked: after an error the cached value is dropped instead of drawn with a clock that goes on
 * counting for a timer nobody can confirm any more.
 */
export function menuState(data: MenuTimerData | undefined, error: unknown): MenuState {
  if (error) {
    return { entry: null, problem: isKnownCause(error) ? describeError(error).title : t("menu.unavailable") };
  }
  return { entry: data?.entry ?? null, name: data?.name };
}
