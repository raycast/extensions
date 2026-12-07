import { useEffect, useState } from "react";
import { getSessionVersion, subscribeSessionChanges } from "./cookies";

/** React hook that increments whenever encrypted LocalStorage session cookies are updated or cleared. */
export function useSessionVersion(): number {
  const [version, setVersion] = useState(() => getSessionVersion());

  useEffect(() => {
    return subscribeSessionChanges(() => {
      setVersion(getSessionVersion());
    });
  }, []);

  return version;
}
