// Whether the user is scrolling right now. Neither launcher says so, but the helper can tell.
import { useEffect, useRef } from "react";
import { streamLines } from "../sources/lines";
import type { Connection } from "../sources/live";
import { HELPER } from "./helper";

/** Short, like every stream: Tinycast does not stop them when a command closes. */
const WATCH_S = 20;

let active = false;
export const isScrolling = () => active;

/** Watches for as long as the component is on screen. One screen at a time may use it. */
export function useScrollWatch(wanted: boolean, onChange?: (scrolling: boolean) => void): void {
  const tell = useRef(onChange);
  tell.current = onChange;
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    let job: Connection | undefined;
    const set = (scrolling: boolean) => {
      if (scrolling === active) return;
      active = scrolling;
      tell.current?.(scrolling);
    };
    const watch = () => {
      let heard = false;
      job = streamLines(HELPER, ["watchScroll", String(WATCH_S)], undefined, {
        line: (line) => {
          // The helper ends every command by printing its result.
          if (!on || (line !== "1" && line !== "0")) return;
          heard = true;
          set(line === "1");
        },
        end: () => {
          if (!on) return;
          // It cannot run on this Mac. Everything works without it.
          if (!heard) return set(false);
          watch();
        },
      });
    };
    watch();
    return () => {
      on = false;
      job?.stop();
      set(false);
    };
  }, [wanted]);
}
