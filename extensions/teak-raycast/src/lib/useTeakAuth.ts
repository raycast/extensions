import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { getUserFacingErrorMessage } from "./apiErrors";
import { teakAccessToken } from "./oauth";

export interface TeakAuthState {
  error: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  refresh: () => void;
}

export const signedInAtom = Atom.make(Effect.map(teakAccessToken, Boolean));

export function useTeakAuth(): TeakAuthState {
  const result = useAtomValue(signedInAtom);
  const refresh = useAtomRefresh(signedInAtom);
  const isLoading = AsyncResult.isInitial(result) || result.waiting;
  return {
    error:
      AsyncResult.isFailure(result) && !isLoading
        ? getUserFacingErrorMessage(Cause.squash(result.cause))
        : null,
    isAuthenticated: AsyncResult.isSuccess(result) && result.value,
    isLoading,
    refresh,
  };
}
