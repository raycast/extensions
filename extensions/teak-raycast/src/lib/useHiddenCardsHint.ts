import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { hasHiddenCards } from "./api";
import { teakAtom } from "./atoms";

const hiddenCardsAtom = teakAtom(hasHiddenCards, "silent");
const notChecked = Atom.make(AsyncResult.success<boolean>(false));

export const useHiddenCardsHint = (shouldCheck: boolean): boolean =>
  AsyncResult.getOrElse(
    useAtomValue(shouldCheck ? hiddenCardsAtom : notChecked),
    () => false,
  );
