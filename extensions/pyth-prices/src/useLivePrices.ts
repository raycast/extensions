import { useEffect, useState } from "react";
import { openStream } from "./openStream";
import type { Timeframe } from "./timeframe";
import type { Feed } from "./watchlistStore";

type Frame = ReturnType<ReturnType<typeof openStream>["snapshot"]>;
export type LiveQuote = Frame["charts"][number];

export function useLivePrices(
  feeds: Feed[],
  attempt: number,
  timeframe: Timeframe = "1m",
) {
  // A new search or storage read can return the same feeds in a new array.
  const key = JSON.stringify([feeds, timeframe, attempt]);
  const [result, setResult] = useState<{ key: string; frame: Frame }>();
  useEffect(() => {
    const [selected, selectedTimeframe]: [Feed[], Timeframe] = JSON.parse(key);
    if (selected.length === 0) {
      return undefined;
    } else {
      const stream = openStream(selected, selectedTimeframe);
      let previous: Frame | undefined;
      // Consume every tick but bound the number of renders sent to Raycast.
      const timer = setInterval(() => {
        const frame = stream.snapshot(Date.now());
        if (!frame.loading && frame !== previous) {
          previous = frame;
          setResult({ frame, key });
        }
        if (frame.error) {
          clearInterval(timer);
        }
      }, 100);
      return () => {
        clearInterval(timer);
        stream.stop();
        // The same selection can come back after this stream has stopped.
        setResult(undefined);
      };
    }
  }, [key]);
  return result?.key === key ? result.frame : undefined;
}
