import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Cause, type Effect, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import type { TeakClient } from "teak-sdk/effect";
import { getUserFacingErrorMessage } from "./apiErrors";
import { accountSwitches, type AuthMode, onAccountSwitch } from "./oauth";
import { teakLayer } from "./teak";

// Views read Teak through Atoms (`@effect/atom-react`), as the web app does:
// a read is an Atom of the Teak call, run on the client for its sign-in
// mode, and a view renders its AsyncResult. Raycast's own callbacks
// (actions, AI tools, no-view commands) still use `runTeak`.

const runtimes = {
  interactive: Atom.runtime(teakLayer("interactive", { oneAccount: false })),
  silent: Atom.runtime(teakLayer("silent", { oneAccount: false })),
} satisfies Record<AuthMode, unknown>;

/** Changes when another account signs in. */
export const accountSwitchesAtom = Atom.make((get) => {
  get.addFinalizer(
    onAccountSwitch(() => {
      get.setSelf(accountSwitches());
    }),
  );
  return accountSwitches();
});

/**
 * An Atom of a Teak call. Each account has an answer of its own, so one never
 * shows the last one's while it loads. `auth` is how a missing sign-in is
 * handled: `interactive` may open sign-in, `silent` fails instead.
 */
export const teakAtom = <A, E>(
  effect: Effect.Effect<A, E, TeakClient>,
  auth: AuthMode = "interactive",
) => {
  const forAccount = Atom.family((switches: number) =>
    Atom.withLabel(runtimes[auth].atom(effect), `account ${switches}`),
  );
  return Atom.readable(
    (get) => get(forAccount(get(accountSwitchesAtom))),
    (refresh) => refresh(forAccount(accountSwitches())),
  );
};

export const teakAtomFamily = <Arg, A, E>(
  read: (arg: Arg) => Effect.Effect<A, E, TeakClient>,
  auth: AuthMode = "interactive",
) => Atom.family((arg: Arg) => teakAtom(read(arg), auth));

export interface TeakRead<A> {
  readonly data: A | undefined;
  readonly error: string | null;
  readonly isLoading: boolean;
  readonly reload: () => void;
}

export const useTeakRead = <A, E>(
  atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>,
): TeakRead<A> => {
  const result = useAtomValue(atom);
  const reload = useAtomRefresh(atom);
  const failure = AsyncResult.isFailure(result)
    ? getUserFacingErrorMessage(Cause.squash(result.cause))
    : null;
  return {
    data: Option.getOrUndefined(AsyncResult.value(result)),
    error: failure,
    isLoading: AsyncResult.isInitial(result) || result.waiting,
    reload,
  };
};
