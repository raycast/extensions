import { useAtomValue } from "@effect/atom-react";
import { type SetStateAction, useCallback, useState } from "react";
import { accountSwitchesAtom } from "./atoms";

/**
 * Text a person types, like a search or a draft, for the account signed in
 * then: another account signing in starts with none of it.
 */
export const useAccountText = () => {
  const account = useAtomValue(accountSwitchesAtom);
  const [typed, setTyped] = useState({ account, text: "" });
  const setText = useCallback(
    (update: SetStateAction<string>) =>
      setTyped((previous) => {
        // A late answer for an earlier account leaves this one's text alone.
        if (previous.account > account) {
          return previous;
        }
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
