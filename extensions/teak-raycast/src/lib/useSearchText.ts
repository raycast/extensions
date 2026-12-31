import { useAtomValue } from "@effect/atom-react";
import { type SetStateAction, useCallback, useState } from "react";
import { accountSwitchesAtom } from "./atoms";

/** A search bar's text, which another account signing in starts empty. */
export const useSearchText = () => {
  const account = useAtomValue(accountSwitchesAtom);
  const [typed, setTyped] = useState({ account, text: "" });
  const setText = useCallback(
    (update: SetStateAction<string>) =>
      setTyped((previous) => {
        const text = previous.account === account ? previous.text : "";
        return {
          account,
          text: typeof update === "function" ? update(text) : update,
        };
      }),
    [account],
  );
  return [typed.account === account ? typed.text : "", setText] as const;
};
