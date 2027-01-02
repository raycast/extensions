import { ComponentType, ReactElement, useEffect, useState } from "react";
import { clearIfSignedOut } from "../lib/mcp";

/**
 * Hold a command back until it is known whether anyone is signed in, showing
 * `loading` for that moment. The cached hooks inside paint what they last saved
 * on their first render, which after a logout from Raycast's settings would be
 * the previous account's data. The check only reads local storage.
 */
export function withAccountCheck(
  Command: ComponentType,
  loading: ReactElement,
): ComponentType {
  return function CheckedCommand() {
    const [state, setState] = useState<"checking" | "ready" | Error>(
      "checking",
    );
    useEffect(() => {
      clearIfSignedOut().then(
        () => setState("ready"),
        (error) =>
          setState(error instanceof Error ? error : new Error(String(error))),
      );
    }, []);

    // Better a crash screen than someone else's tasks.
    if (state instanceof Error) throw state;
    return state === "ready" ? <Command /> : loading;
  };
}
