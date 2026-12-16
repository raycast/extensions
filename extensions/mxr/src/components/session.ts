import { useEffect, useRef } from "react";
import { resetSessionTarget } from "../bridge/client";

let activeSessions = 0;

export function useCommandSession(): void {
  const initialized = useRef(false);
  if (!initialized.current) {
    initialized.current = true;
    if (activeSessions === 0) {
      resetSessionTarget();
    }
  }
  useEffect(() => {
    activeSessions += 1;
    return () => {
      activeSessions = Math.max(0, activeSessions - 1);
      if (activeSessions === 0) {
        resetSessionTarget();
      }
    };
  }, []);
}
