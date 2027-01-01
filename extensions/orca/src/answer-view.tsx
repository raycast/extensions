import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  getPreferenceValues,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";

import { Bot, botLaunchArgs, extractSessionId } from "./bots.ts";
import {
  Conversation,
  isAnswered,
  latestError,
  latestReply,
  mergeFragments,
  parseConversation,
} from "./conversation.ts";
import { quote } from "./markdown.ts";
import { openOrcaAndClose } from "./open-orca.ts";
import { OrcaTimeoutError, SLOW_CALL, callOrca } from "./orca.ts";

const POLL_INTERVAL_MS = 1_500;
const MAX_WAIT_MS = 10 * 60 * 1_000;
/** A hiccup of the CLI must not end the wait, so a few failed reads in a row are tolerated. */
const MAX_READ_FAILURES = 3;

type Phase =
  "waiting" | "answered" | "ended" | "terminal" | "timeout" | "error";

type PollState = {
  phase: "waiting" | "answered" | "ended" | "timeout" | "error";
  reply: string | null;
  botError: string | null;
  errorMessage: string | null;
};

type Props = {
  bot: Bot;
  prompt: string;
  /** Only for a view pushed on the stack, never for a root view. */
  navigationTitle?: string;
  /** Opens a new form for the same bot. Without it the action is not offered. */
  onAskAgain?: () => void;
};

/**
 * Sends the prompt without ever bringing Orca to the front, and returns the
 * session id. Null means the launch worked but there is no chat to read: the
 * bot came up in a terminal.
 */
async function launchPrompt(
  orcaPath: string,
  bot: Bot,
  prompt: string,
): Promise<string | null> {
  return extractSessionId(
    await callOrca<unknown>(orcaPath, botLaunchArgs(bot, prompt), SLOW_CALL),
  );
}

async function readMergedConversation(
  orcaPath: string,
  sessionId: string,
): Promise<Conversation> {
  const conversation = parseConversation(
    await callOrca<unknown>(
      orcaPath,
      ["agent", "read", sessionId, "--limit", "50", "--json"],
      SLOW_CALL,
    ),
  );
  return { ...conversation, entries: mergeFragments(conversation.entries) };
}

export function AnswerView({
  bot,
  prompt,
  navigationTitle,
  onAskAgain,
}: Props) {
  const { orcaPath } = getPreferenceValues<Preferences>();
  const [pollState, setPollState] = useState<PollState>({
    phase: "waiting",
    reply: null,
    botError: null,
    errorMessage: null,
  });

  // One launch per mount, even if the hook runs again.
  const launchRef = useRef<Promise<string | null> | null>(null);
  const startedAtRef = useRef(Date.now());
  const readFailuresRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pollRevalidateRef = useRef<() => void>(() => {});

  const {
    data: launchResult,
    error: launchError,
    isLoading: isLaunching,
    revalidate: revalidateLaunch,
  } = usePromise(
    async () => {
      launchRef.current ??= launchPrompt(orcaPath, bot, prompt).catch(
        (error) => {
          launchRef.current = null;
          throw error;
        },
      );
      return launchRef.current;
    },
    [],
    {
      onData: () => {
        startedAtRef.current = Date.now();
      },
      onError: (error) => {
        void showFailureToast(error, {
          title:
            error instanceof OrcaTimeoutError
              ? "Launch not confirmed"
              : "Could not send the prompt",
        });
      },
    },
  );

  const sessionId = typeof launchResult === "string" ? launchResult : null;

  // Reads run one after the other, never two in flight: the next is only
  // scheduled once the previous one is done.
  const { revalidate: revalidateRead } = usePromise(
    readMergedConversation,
    [orcaPath, sessionId ?? ""],
    {
      execute: sessionId !== null,
      onData: (conversation) => {
        readFailuresRef.current = 0;
        if (isAnswered(conversation)) {
          setPollState({
            phase: "answered",
            reply: latestReply(conversation),
            botError: null,
            errorMessage: null,
          });
          return;
        }
        const nextBotError = latestError(conversation);
        // A turn that is over with no usable reply will not get one by waiting.
        if (conversation.state === "done") {
          setPollState({
            phase: "ended",
            reply: null,
            botError: nextBotError,
            errorMessage: null,
          });
          return;
        }
        if (Date.now() - startedAtRef.current >= MAX_WAIT_MS) {
          setPollState({
            phase: "timeout",
            reply: null,
            botError: nextBotError,
            errorMessage: null,
          });
          return;
        }
        setPollState((current) =>
          current.botError === nextBotError
            ? current
            : { ...current, botError: nextBotError },
        );
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(
          () => pollRevalidateRef.current(),
          POLL_INTERVAL_MS,
        );
      },
      onError: (error) => {
        readFailuresRef.current += 1;
        if (readFailuresRef.current >= MAX_READ_FAILURES) {
          setPollState({
            phase: "error",
            reply: null,
            botError: null,
            errorMessage: error.message,
          });
          void showFailureToast(error, { title: "Could not read the reply" });
          return;
        }
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(
          () => pollRevalidateRef.current(),
          POLL_INTERVAL_MS,
        );
      },
    },
  );

  useEffect(() => {
    pollRevalidateRef.current = revalidateRead;
  }, [revalidateRead]);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  const reread = () => {
    clearTimeout(timerRef.current);
    startedAtRef.current = Date.now();
    readFailuresRef.current = 0;
    setPollState({
      phase: "waiting",
      reply: null,
      botError: null,
      errorMessage: null,
    });
    revalidateRead();
  };

  let phase: Phase;
  if (isLaunching) {
    phase = "waiting";
  } else if (launchError) {
    phase = "error";
  } else if (launchResult === null) {
    phase = "terminal";
  } else {
    phase = pollState.phase;
  }

  const reply = pollState.reply;
  const botError = pollState.botError;
  // Killing the CLI does not cancel a launch: Orca may still start the bot, so
  // sending the prompt again could start it twice.
  const launchTimedOut =
    !isLaunching && launchError instanceof OrcaTimeoutError;
  const errorMessage =
    !isLaunching && launchError ? launchError.message : pollState.errorMessage;

  let body: string;
  switch (phase) {
    case "answered":
      body = reply ?? "";
      break;
    case "ended":
      body = botError
        ? `**Error**\n\n${quote(botError)}`
        : `*${bot.name} did not reply. Open its chats in Orca to see what happened.*`;
      break;
    case "terminal":
      body = `*Prompt sent, but ${bot.name} is running in a terminal: its reply will appear in Orca.*`;
      break;
    case "timeout":
      body = `*Still working. The reply will arrive in ${bot.name}'s chats in Orca.*`;
      break;
    case "error":
      body = launchTimedOut
        ? `*Orca did not confirm the launch in time. The prompt may still have been sent: check ${bot.name}'s chats in Orca before asking again.*`
        : quote(`Failed: ${errorMessage ?? "unknown error"}`);
      break;
    default:
      body = botError
        ? `**Error**\n\n${quote(botError)}`
        : `*${bot.name} is thinking…*`;
  }

  const canReread =
    sessionId !== null && (phase === "error" || phase === "timeout");

  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={phase === "waiting"}
      markdown={`${quote(prompt)}\n\n${body}`}
      actions={
        <ActionPanel>
          {/* The main action is to go and look in Orca. The CLI cannot target a
              bot's chat (`terminal switch` refuses its handle as stale), so
              Orca is opened without a target. */}
          <Action
            title="Open Orca"
            icon={Icon.AppWindow}
            onAction={openOrcaAndClose}
          />
          {phase === "answered" && reply !== null && (
            <>
              <Action.CopyToClipboard title="Copy Reply" content={reply} />
              <Action.Paste title="Paste Reply" content={reply} />
            </>
          )}
          {!isLaunching && launchError && !launchTimedOut && (
            <Action
              title="Retry Sending Prompt"
              icon={Icon.ArrowClockwise}
              onAction={revalidateLaunch}
            />
          )}
          {canReread && (
            <Action
              title="Retry Reading Reply"
              icon={Icon.ArrowClockwise}
              onAction={reread}
            />
          )}
          {onAskAgain && (
            <Action
              title={`New Question for ${bot.name}`}
              icon={Icon.Message}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={onAskAgain}
            />
          )}
          {sessionId && (
            <Action.CopyToClipboard
              title="Copy Session ID"
              content={sessionId}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
