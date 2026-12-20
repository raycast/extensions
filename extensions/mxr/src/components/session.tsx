import { type ComponentType, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { resetSessionTarget } from "../bridge/client";

let activeSessions = 0;

const RestartSessionContext = createContext<(() => void) | undefined>(undefined);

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

export function useRestartCommandSession(): (() => void) | undefined {
  return useContext(RestartSessionContext);
}

export function withCommandSession<P extends object>(Component: ComponentType<P>): ComponentType<P> {
  function CommandSessionBoundary(props: P) {
    const parentRestart = useContext(RestartSessionContext);
    useCommandSession();
    const [epoch, setEpoch] = useState(0);
    const restart = useCallback(() => {
      resetSessionTarget();
      setEpoch((value) => value + 1);
    }, []);
    if (parentRestart) {
      return <Component {...props} />;
    }
    return (
      <RestartSessionContext.Provider value={restart}>
        <Component key={epoch} {...props} />
      </RestartSessionContext.Provider>
    );
  }
  CommandSessionBoundary.displayName = `withCommandSession(${Component.displayName ?? Component.name ?? "Command"})`;
  return CommandSessionBoundary;
}
