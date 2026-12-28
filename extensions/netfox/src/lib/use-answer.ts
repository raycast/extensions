import { usePromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { mayPass } from "./failure";
import { Outcome } from "./remembered";
import { nowSeconds } from "./text";

/** While Netfox does not answer, how often an open view asks again. */
const RETRY = 5000;

/**
 * An answer for a view. While Netfox is closed, silent or its switch is off, the view asks again
 * after five seconds, so it fills in by itself once the person has seen to it. Each try is one
 * short process on this Mac, and nothing on the network.
 */
export function useAnswer<Body, Extra extends object = object>(load: () => Promise<Outcome<Body> & Extra>) {
  // `load` resolves with its failure, so nothing here raises usePromise's toast
  const { data, isLoading, revalidate } = usePromise(load, []);
  const failure = data?.failure ?? null;
  const waiting = failure !== null && mayPass(failure);

  useEffect(() => {
    // counted from the end of the last try: a Netfox that hangs is not asked twice at once
    if (!waiting || isLoading) return;
    const timer = setTimeout(revalidate, RETRY);
    return () => clearTimeout(timer);
  }, [waiting, isLoading, revalidate]);

  const answer = data?.answer ?? null;
  // seen "just now" five hours ago is seen five hours ago
  const now = useMemo(() => (answer && !failure ? answer.asOf : nowSeconds()), [answer, failure]);

  return {
    data,
    answer,
    failure,
    /** What the ages are counted to: the answer's own time, or the present when the answer is an old one. */
    now,
    // the retries are not worth a loading bar that comes and goes
    isLoading: isLoading && !waiting,
    reload: revalidate,
  };
}
