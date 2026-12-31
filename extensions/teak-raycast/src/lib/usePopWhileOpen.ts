import { useNavigation } from "@raycast/api";
import { useCallback, useEffect, useRef } from "react";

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
