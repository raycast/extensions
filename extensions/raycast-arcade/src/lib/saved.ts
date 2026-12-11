import { Cache } from "@raycast/api";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";

const cache = new Cache({ namespace: "widget-games" });
/** How often a running game is written while it plays. A change of status is written at once. */
const SAVE_EVERY_MS = 1000;

/**
 * Game state that outlives the widget's worker, which Raycast stops a few seconds after the card hides. The game is
 * written to the cache as it changes, and read back, paused, when the widget next starts.
 */
export function useSavedGame<T extends { status: string }>(
  name: string,
  create: () => T,
  pause: (game: T) => T,
  revive: (raw: unknown) => T = (raw) => raw as T,
  replace?: (key: string, value: unknown) => unknown,
): [T, Dispatch<SetStateAction<T>>] {
  const key = `${name}-game`;
  const [game, setGame] = useState<T>(() => {
    const raw = cache.get(key);
    if (!raw) return create();
    try {
      const saved = revive(JSON.parse(raw));
      return saved.status === "playing" ? pause(saved) : saved;
    } catch {
      return create();
    }
  });
  const savedAt = useRef(0);
  const savedStatus = useRef(game.status);
  useEffect(() => {
    const now = Date.now();
    if (game.status === savedStatus.current && now - savedAt.current < SAVE_EVERY_MS) return;
    savedStatus.current = game.status;
    savedAt.current = now;
    cache.set(key, JSON.stringify(game, replace));
  }, [key, game, replace]);
  return [game, setGame];
}
