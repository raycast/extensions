import { useEffect, useRef } from "react";
import { usePromise } from "@raycast/utils";
import { getPlayerState, PlayerState, setPlayerPaused } from "../api/getPlayerState";

// Check again while the view is open, so a pause, resume or new song from another app or device shows up.
const REFRESH_MS = 5000;

// The state only decides how the playing item looks, so a failed lookup shows nothing instead of an error.
const loadPlayerState = () => getPlayerState().catch(() => undefined);

export function usePlayerState() {
  const { data, revalidate, mutate } = usePromise(loadPlayerState);
  const latestRevalidate = useRef(revalidate);
  latestRevalidate.current = revalidate;
  // A refresh during a pause or resume could briefly show the old state, so skip refreshes until it's done.
  const changing = useRef(0);
  // Pause and resume commands go to Spotify one at a time, in the order they were pressed, so a slow one can't land
  // after a later one and leave playback the opposite of the last choice.
  const commands = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    const timer = setInterval(() => {
      if (changing.current === 0) latestRevalidate.current();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  // Shows the new state right away and goes back if the change fails. Reloads once every pending command is done, so
  // a reload between two quick presses can't show the state in between.
  const setPaused = async (isPaused: boolean) => {
    changing.current++;
    const command = commands.current.then(() => setPlayerPaused(isPaused));
    commands.current = command.catch(() => undefined);
    try {
      await mutate(command, {
        optimisticUpdate: (state: PlayerState | undefined) => ({ ...state, isPaused }),
        shouldRevalidateAfter: false,
      });
    } finally {
      changing.current--;
      if (changing.current === 0) latestRevalidate.current();
    }
  };

  return { playerState: data, playerRevalidate: revalidate, setPaused };
}
