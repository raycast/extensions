// Every command that needs a key renders through <Gate>: a Detail while it
// looks for the key, <Connect> when there is none, the command once there is.
// A 401 forgets a paired key and goes back to <Connect>; a rejected key from
// preferences shows <BadPreferenceKey>, since pairing can't replace it.

import { Detail } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Env, KansoError } from "./client";
import { BadPreferenceKey, Connect } from "./connect-view";
import { StoredKey, afterRejection, currentKey, env, port } from "./session";

export type Session = {
  key: string;
  port: number;
  reconnect: (e: unknown) => Promise<boolean>;
  /**
   * What the user typed, kept by the Gate: a 401 swaps the form for setup and
   * back, and the form picks its text up again from here.
   */
  drafts: Map<string, string>;
};

type GateState =
  { step: "checking" } | { step: "needs-key" } | { step: "bad-preference" } | { step: "ready"; stored: StoredKey };

export function Gate(props: { children: (session: Session) => ReactNode }) {
  const [state, setState] = useState<GateState>({ step: "checking" });
  const drafts = useRef(new Map<string, string>()).current;

  const load = useCallback(async () => {
    const stored = await currentKey();
    setState(stored ? { step: "ready", stored } : { step: "needs-key" });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stored = state.step === "ready" ? state.stored : undefined;

  /** For a failed call: on a 401, leaves the command for setup. Returns whether it did. */
  const reconnect = useCallback(
    async (e: unknown) => {
      if (!(e instanceof KansoError && e.kind === "unauthorized") || !stored) return false;
      setState(await afterRejection(stored));
      return true;
    },
    [stored],
  );

  if (state.step === "checking") return <Detail isLoading markdown="" />;
  if (state.step === "needs-key") return <Connect onConnected={() => void load()} />;
  if (state.step === "bad-preference") return <BadPreferenceKey />;
  let portNumber: number;
  try {
    portNumber = port();
  } catch (e) {
    return <Detail markdown={`# ${(e as Error).message}`} />;
  }
  return <>{props.children({ key: state.stored.key, port: portNumber, reconnect, drafts })}</>;
}

/**
 * A read from Kanso for a view: loading state from `usePromise`, a 401 sends
 * the command back to setup, and any other failure is shown as a toast.
 */
export function useKansoRead<T>(
  session: Session,
  failureTitle: string,
  read: (env: Env, port: number, key: string) => Promise<T>,
) {
  return usePromise((p: number, k: string) => read(env, p, k), [session.port, session.key], {
    onError: async (e) => {
      if (!(await session.reconnect(e))) await showFailureToast(e, { title: failureTitle });
    },
  });
}
