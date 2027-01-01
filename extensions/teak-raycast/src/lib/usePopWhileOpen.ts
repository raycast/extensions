import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@raycast/api";
import { useCallback, useEffect, useRef } from "react";
import { accountSwitchesAtom } from "./atoms";

/**
 * `pop` for after Teak answers: once the person has left the view, it does
 * nothing, because it would close another one.
 */
export const usePopWhileOpen = () => {
  const { pop } = useNavigation();
  const isOpen = useRef<boolean>(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return useCallback(() => {
    if (isOpen.current) {
      pop();
    }
  }, [pop]);
};

/**
 * Closes a view about something known by name, like a tag, when another
 * account signs in: that account can have one with the same name.
 */
export const usePopOnAccountSwitch = () => {
  const pop = usePopWhileOpen();
  const account = useAtomValue(accountSwitchesAtom);
  const openedIn = useRef(account);
  useEffect(() => {
    if (account !== openedIn.current) {
      openedIn.current = account;
      pop();
    }
  }, [account, pop]);
};
