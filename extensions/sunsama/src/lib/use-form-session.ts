import { useEffect, useRef, useState } from "react";
import { connectedSession, shownSession } from "./mcp";

/**
 * Keep a form's channel and objective with the sign-in they were picked under.
 * The server matches a channel by its closest name, so one left over from
 * another account would file the new entry in the wrong place.
 *
 * `reset` empties those fields, and runs when another sign-in takes over while
 * the form is open. The returned function is called on submit, with whether any
 * of them is filled in. It returns the sign-in to submit under, and throws if
 * the picks were from another one.
 */
export function useFormSession(reset: () => void) {
  const formSession = useRef(shownSession());

  // Connect while the form is being filled in, so submitting doesn't wait for
  // it, and render again if that signed in, before anything is picked. Failing
  // is fine: submitting connects again and reports it.
  const [, setConnected] = useState(false);
  useEffect(() => {
    connectedSession().then(
      () => setConnected(true),
      () => undefined,
    );
  }, []);

  const shown = shownSession();
  useEffect(() => {
    if (shown === formSession.current) return;
    formSession.current = shown;
    reset();
  }, [shown]);

  return async (picked: boolean): Promise<string | undefined> => {
    const session = await connectedSession();
    if (session !== formSession.current) {
      formSession.current = session;
      reset();
      if (picked) {
        throw new Error("You signed in again. Check the picks and resubmit.");
      }
    }
    return session;
  };
}
