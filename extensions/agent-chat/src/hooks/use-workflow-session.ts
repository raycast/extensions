import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "./use-chat";
import { type Profile, DEFAULT_PROFILE_ID, missingApiKey } from "../lib/model";
import { raycastSelection } from "../lib/raycast-selection";
import {
  type ChatStart,
  type ReplacementOutcome,
  requiresEndpointConfirmation,
  replacementAfterRegeneration,
  prepareChatStart,
  reviewedTurn,
} from "../lib/workflow";

export function useWorkflowSession(profiles: Profile[], launch: ChatStart) {
  const chat = useChat();
  const [profileId, setProfileId] = useState(
    launch.profileId ?? DEFAULT_PROFILE_ID,
  );
  const profile = profiles.find((item) => item.id === profileId) ?? profiles[0];
  const [start] = useState(() => prepareChatStart(launch, profile));
  const [intent, setIntent] = useState<
    Pick<ChatStart, "title" | "notice" | "instructions">
  >(() => ({
    title: start.title,
    notice: start.notice,
    instructions: start.instructions,
  }));
  const [draft, setDraft] = useState(start.initialDraft ?? "");
  const [context, setContext] = useState(start.context);
  const [replacing, setReplacing] = useState(Boolean(start.replaceTarget));
  const [replacementOutcome, setReplacementOutcome] =
    useState<ReplacementOutcome>();
  const previewTarget = useRef(start.previewTarget);
  const applying = useRef(false);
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
    if (!alive.current || session.getSnapshot().running) return false;
    setProfileId(next.id);
    return true;
  }

  async function retryWithModel(expectedId: string, next: Profile) {
    if (
      session.getSnapshot().turns.at(-1)?.id !== expectedId ||
      !(await selectProfile(next))
    )
      return false;
    // Do not wait for React to apply setProfileId or for the response to finish before popping the picker.
    if (!missingApiKey(next)) void regenerateLatest(expectedId, next);
    return true;
  }

  async function regenerateLatest(
    expectedId: string,
    requestProfile = profile,
  ) {
    if (locked) return;
    const result = await session.regenerateLast(expectedId, requestProfile);
    if (result && alive.current) {
      const visibleId = session.getSnapshot().turns.at(-1)?.id;
      setReplacementOutcome((previous) =>
        replacementAfterRegeneration(previous, expectedId, result, visibleId),
      );
    }
  }

  async function applyPreview(expectedId: string, previewOpen: () => boolean) {
    const target = previewTarget.current;
    const isCurrent = () =>
      previewOpen() &&
      alive.current &&
      !session.getSnapshot().running &&
      reviewedTurn(previewTarget.current, session.getSnapshot().turns)?.id ===
        expectedId;
    if (!target || applying.current || !isCurrent()) return false;
    applying.current = true;
    const turn = session.getSnapshot().turns[0];
    try {
      await raycastSelection.replace(target, turn.answer, isCurrent);
      previewTarget.current = undefined;
      if (alive.current)
        setReplacementOutcome({ turnId: expectedId, status: "replaced" });
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (alive.current) {
        setReplacementOutcome({
          turnId: expectedId,
          status: "not-replaced",
          reason,
        });
        await showFailureToast(error, {
          title: "Original selection not replaced",
        });
      }
      return false;
    } finally {
      applying.current = false;
    }
  }

  function newChat() {
    if (locked || !session.reset()) return;
    started.current = true;
    previewTarget.current = undefined;
    setIntent({});
    setDraft("");
    setContext(undefined);
    setReplacementOutcome(undefined);
  }

  return {
    chat,
    intent,
    replacementOutcome,
    preview: reviewedTurn(previewTarget.current, chat.turns),
    applyPreview,
    profile,
    draft,
    setDraft,
    context,
    replacing,
    locked,
    sendText,
    regenerateLatest,
    retryWithModel,
    selectProfile,
    newChat,
    cancelAutomaticReplacement: () => {
      cancelReplacement.current = true;
    },
  };
}
