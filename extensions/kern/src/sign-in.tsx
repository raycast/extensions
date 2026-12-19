import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Icon,
  LaunchProps,
  LaunchType,
  launchCommand,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";

import { PartialAdd, addTask, addedMessage } from "./filing";
import { account, check, signOut } from "./kern";

type State =
  | { step: "working" }
  | { step: "in"; email: string | null; added?: string }
  | { step: "out" }
  | { step: "failed"; error: string };

/** Sign in to Kern: signs in when Raycast isn't (Raycast's Connect overlay opens Kern's sign-in in the browser), then
 *  says which account Raycast uses, with Sign Out. Add Task opens it when it finds no sign-in, with its words, and
 *  adds them once you're in. Raycast's own extension settings have only Log Out (Joost, 21 Oct; task 1596). */
export default function Command(props: LaunchProps<{ launchContext?: { text?: string } }>) {
  const [state, setState] = useState<State>({ step: "working" });
  const text = props.launchContext?.text?.trim();

  const go = async () => {
    setState({ step: "working" });
    let signedIn = false;
    try {
      // the token on this Mac may be one Kern no longer takes (switched off in its Settings): ask Kern itself, and only
      // then read the account, since that check may have signed in again, perhaps as someone else
      await check();
      const { email } = await account();
      signedIn = true;
      const added = text ? addedMessage(await addTask(text)) : undefined;
      setState({ step: "in", email, added });
    } catch (e) {
      const message = e instanceof PartialAdd ? e.summary : e instanceof Error ? e.message : String(e);
      // the words Add Task handed over are never lost: on the clipboard, as Add Task does
      if (text) await Clipboard.copy(text);
      setState({
        step: "failed",
        error: text
          ? `${message}\n\nYour words are on the clipboard${signedIn ? ": add only what's missing" : ""}.`
          : message,
      });
    }
  };
  useEffect(() => {
    void go();
  }, []);

  const markdown =
    state.step === "working"
      ? "Signing in to Kern…"
      : state.step === "in"
        ? `## Raycast is signed in to Kern\n\n${state.email ? `As **${state.email}**. ` : ""}Add Task, Today, your lists and Raycast AI now use this account.${state.added ? `\n\n${state.added}` : ""}\n\nKern lists Raycast in its Settings › Connected apps, where you choose the spaces it can see.`
        : state.step === "out"
          ? "## Signed out of Kern\n\nRaycast forgot its Kern sign-in on this Mac. Sign in again to use Kern from Raycast."
          : `## Couldn't sign in to Kern\n\n${state.error}`;

  return (
    <Detail
      isLoading={state.step === "working"}
      markdown={markdown}
      actions={
        <ActionPanel>
          {state.step === "in" ? (
            <>
              <Action
                title="Open Today"
                icon={Icon.Sun}
                onAction={async () => {
                  try {
                    await launchCommand({ name: "today", type: LaunchType.UserInitiated });
                  } catch (e) {
                    await showFailureToast(e, { title: "Couldn't open Today" });
                  }
                }}
              />
              <Action
                title="Sign out"
                icon={Icon.Logout}
                style={Action.Style.Destructive}
                onAction={async () => {
                  try {
                    await signOut();
                    setState({ step: "out" });
                    await showHUD("Signed out of Kern");
                  } catch (e) {
                    await showFailureToast(e, { title: "Couldn't sign out of Kern" });
                  }
                }}
              />
            </>
          ) : state.step !== "working" ? (
            <Action title="Sign in" icon={Icon.Key} onAction={() => void go()} />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
