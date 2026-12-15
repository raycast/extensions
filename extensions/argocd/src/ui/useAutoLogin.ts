/**
 * Starts the browser sign-in again by itself when a session expired, instead of leaving the
 * operator on an empty view with a "Sign in" action to find. Which instance qualifies is
 * decided in `lib/auth/reauth.ts`; this hook only runs the logins one after the other.
 */

import { useEffect, useRef, useState } from "react";
import { nextAutoLogin, type InstanceFailure } from "../lib/auth/reauth";
import { loginToInstance } from "./loginToInstance";

export function useAutoLogin(states: readonly InstanceFailure[], refresh: (instanceId: string) => void): void {
  const attempted = useRef(new Set<string>());
  const running = useRef(false);
  // Bumped when a login ends, so the next expired instance is picked up even when the failed
  // login left the states unchanged.
  const [done, setDone] = useState(0);

  useEffect(() => {
    if (running.current) {
      return;
    }
    const instance = nextAutoLogin(states, attempted.current);
    if (!instance) {
      return;
    }

    attempted.current.add(instance.id);
    running.current = true;
    void loginToInstance(instance)
      .then((signedIn) => {
        if (signedIn) {
          refresh(instance.id);
        }
      })
      .finally(() => {
        running.current = false;
        setDone((value) => value + 1);
      });
  }, [states, refresh, done]);
}
