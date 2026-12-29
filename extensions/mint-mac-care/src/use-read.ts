import { useEffect, useRef, useState } from "react";
import { reader } from "./reader";
import type { ReadState } from "./reader";

/** `reader` in a view: read when it opens if `onOpen`, stopped when it closes. */
export function useRead<T>(run: (signal: AbortSignal) => Promise<T>, onOpen: boolean) {
  const [state, setState] = useState<ReadState<T>>({ loading: onOpen, at: 0 });
  const latest = useRef(run);
  latest.current = run;
  const [mine] = useState(() => reader<T>((signal) => latest.current(signal), setState));
  useEffect(() => {
    if (onOpen) mine.read();
    return mine.close;
  }, []);
  return { ...state, read: mine.read, next: mine.next };
}
