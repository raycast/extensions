import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "./use-chat";
import { type Profile, DEFAULT_PROFILE_ID } from "../lib/model";
import { raycastSelection } from "../lib/raycast-selection";
import {
  type ChatStart,
  type ReplacementOutcome,
  requiresEndpointConfirmation,
  replacementAfterRegeneration,
} from "../lib/workflow";

export function useWorkflowSession(profiles: Profile[], start: ChatStart) {
  const chat = useChat();
  const [intent, setIntent] = useState<
    Pick<ChatStart, "title" | "notice" | "instructions">
  >(() => ({
    title: start.title,
    notice: start.notice,
    instructions: start.instructions,
  }));
  const [profileId, setProfileId] = useState(
    start.profileId ?? DEFAULT_PROFILE_ID,
  );
  const profile = profiles.find((item) => item.id === profileId) ?? profiles[0];
  const [draft, setDraft] = useState(start.initialDraft ?? "");
  const [context, setContext] = useState(start.context);
  const [replacing, setReplacing] = useState(Boolean(start.replaceTarget));
  const [replacementOutcome, setReplacementOutcome] =
    useState<ReplacementOutcome>();
  const started = useRef(false);
  const alive = useRef(true);
  const cancelReplacement = useRef(false);
  const locked = chat.running || replacing;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const { session } = chat;
  const sendQuestion = useCallback(
    (text: string, selectedText?: string) => {
      setDraft("");
      setContext(undefined);
      return session.send(text, {
        profile,
        context: selectedText,
        instructions: session.hasCompletedTurn
          ? undefined
          : intent.instructions,
      });
    },
    [session, profile, intent.instructions],
  );

  function sendText(text: string) {
    if (!text.trim() || locked || session.getSnapshot().running) return;
    started.current = true;
    return sendQuestion(text, context);
  }

  // Only a launch query or explicitly invoked quick action starts a request automatically.
  useEffect(() => {
    const initialQuestion = start.question;
    if (!initialQuestion?.trim() || started.current) return;
    const timeout = setTimeout(async () => {
      if (started.current || !alive.current) return;
      started.current = true;
      if (start.replaceTarget) setReplacing(true);
      try {
        const turn = await sendQuestion(initialQuestion, start.context);
        if (start.replaceTarget && turn && alive.current) {
          if (turn.status !== "complete") {
            setReplacementOutcome({
              turnId: turn.id,
              status: "not-replaced",
              reason: "Generation did not complete. Original text unchanged.",
            });
          } else {
            let outcome: ReplacementOutcome;
            try {
              await raycastSelection.replace(
                start.replaceTarget,
                turn.answer,
                () => alive.current && !cancelReplacement.current,
              );
              outcome = { turnId: turn.id, status: "replaced" };
            } catch (e) {
              outcome = {
                turnId: turn.id,
                status: "not-replaced",
                reason: e instanceof Error ? e.message : String(e),
              };
            }
            if (alive.current) {
              setReplacementOutcome(outcome);
              // The paste outcome must not depend on toast delivery.
              await (
                outcome.status === "replaced"
                  ? showToast(Toast.Style.Success, "Selected text replaced")
                  : showFailureToast(outcome.reason, {
                      title: "Could not replace selected text",
                    })
              ).catch(() => undefined);
            }
          }
        }
      } catch (e) {
        if (alive.current)
          await showFailureToast(e, { title: "Could not start request" });
      } finally {
        if (alive.current) setReplacing(false);
      }
    }, 0);
    return () => clearTimeout(timeout);
  }, [sendQuestion, start.question, start.context, start.replaceTarget]);

  async function selectProfile(next: Profile) {
    if (locked || session.getSnapshot().running) return false;
    if (
      requiresEndpointConfirmation(
        session.getSnapshot().turns,
        profile.endpoint,
        next.endpoint,
      )
    ) {
      const confirmed = await confirmAlert({
        title: "Switch API Endpoint?",
        message: `Continuing or retrying may send saved questions, selected text, and conversation context to ${new URL(next.endpoint).host}.`,
        primaryAction: {
          title: "Switch Endpoint",
          style: Alert.ActionStyle.Default,
        },
      });
      if (!confirmed) return false;
    }
    setProfileId(next.id);
    return true;
  }

  async function regenerateLatest(expectedId: string) {
    if (locked) return;
    const result = await session.regenerateLast(expectedId, profile);
    if (result && alive.current) {
      const visibleId = session.getSnapshot().turns.at(-1)?.id;
      setReplacementOutcome((previous) =>
        replacementAfterRegeneration(previous, expectedId, result, visibleId),
      );
    }
  }

  function newChat() {
    if (locked || !session.reset()) return;
    started.current = true;
    setIntent({});
    setDraft("");
    setContext(undefined);
    setReplacementOutcome(undefined);
  }

  return {
    chat,
    intent,
    replacementOutcome,
    profile,
    draft,
    setDraft,
    context,
    replacing,
    locked,
    sendText,
    regenerateLatest,
    selectProfile,
    newChat,
    cancelAutomaticReplacement: () => {
      cancelReplacement.current = true;
    },
  };
}
