import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { accountSwitchesAtom } from "./atoms";
import { currentAccount } from "./oauth";

/**
 * Every view opened from another uses this (`pushedViews.test.tsx`). It is
 * about one account's cards, tags or folders, so it closes when another
 * account signs in, and its changes are sent only for `openedIn`.
 *
 * `pop` closes the view once: after the person has left it, as while Teak
 * answers, another `pop` would close a different one.
 */
export const usePushedView = () => {
  const { pop: popView } = useNavigation();
  const [openedIn] = useState(currentAccount);
  const isOpen = useRef<boolean>(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  const pop = useCallback(() => {
    if (isOpen.current) {
      isOpen.current = false;
      popView();
    }
  }, [popView]);

  const switches = useAtomValue(accountSwitchesAtom);
  const [openedAt] = useState(switches);
  useEffect(() => {
    if (switches !== openedAt) {
      pop();
    }
  }, [openedAt, pop, switches]);
  return { openedIn, pop };
};
