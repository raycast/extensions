import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { getUserFacingErrorMessage } from "./apiErrors";
import { accountSwitchesAtom } from "./atoms";
import { teakAccessToken } from "./oauth";

export interface TeakAuthState {
  /** Changes with the account, as the `key` of a view that is for one. */
  account: number;
  error: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  refresh: () => void;
}

export const signedInAtom = Atom.make(Effect.map(teakAccessToken, Boolean));

export function useTeakAuth(): TeakAuthState {
  const account = useAtomValue(accountSwitchesAtom);
  const result = useAtomValue(signedInAtom);
  const refresh = useAtomRefresh(signedInAtom);
  const isLoading = AsyncResult.isInitial(result) || result.waiting;
  return {
    account,
    error:
      AsyncResult.isFailure(result) && !isLoading
        ? getUserFacingErrorMessage(Cause.squash(result.cause))
        : null,
    isAuthenticated: AsyncResult.isSuccess(result) && result.value,
    isLoading,
    refresh,
  };
}
