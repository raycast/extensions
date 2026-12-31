import { Action, ActionPanel, Alert, Form, Icon, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import path from "path";
import type { ContinueMode } from "@/lib/cli";
import { RunDetail } from "@/lib/components/RunDetail";
import { ThinkingDropdown } from "@/lib/components/ThinkingDropdown";
import { ALERT_TEXT_MAX, formatTokens, oneLine } from "@/lib/format";
import { displayPath } from "@/lib/platform";
import { type ThinkingLevel, getSettings, parsePositiveInteger } from "@/lib/preferences";
import {
  type ContinueChoice,
  type ContinueTarget,
  continueSession,
  modeFor,
  previewMessages,
  restartBudget,
  targetForRun,
  targetForSession,
} from "@/lib/runs/continue";
import { readRun } from "@/lib/runs/store";
import type { RunView } from "@/lib/runs/types";
import type { SessionInfo } from "@/lib/sessions";

interface Values {
  message: string;
  tokenBudget: string;
  thinking: string;
}

const MESSAGE_TITLE: Record<ContinueMode, string> = {
  reply: "Your Answer",
  resume: "Message",
  restart: "Message",
  continue: "Message",
  followUp: "Message",
};

const MESSAGE_PLACEHOLDER: Record<ContinueMode, string> = {
  reply: "Answer the agent's question or tell it what to do",
  resume: "Optional: a note before the goal resumes",
  restart: "Optional: a note before the goal starts again",
  continue: "Continue.",
  followUp: "What should Unharnessed do next in this session?",
};

function explanation(target: ContinueTarget, mode: ContinueMode): string {
  const goal = target.goal;
  switch (mode) {
    case "reply":
      return `The goal is blocked${goal?.lastReason ? `: ${goal.lastReason}` : "."} Your answer is sent, then the goal resumes.`;
    case "resume":
      return "The goal is paused. It resumes with /goal resume.";
    case "restart":
      return goal?.status === "budget_limited"
        ? "The goal used its whole budget. It starts again in the same session, with the history kept, under a new budget."
        : `The goal ended in error${goal?.lastError ? ` (${goal.lastError})` : ""}. /goal resume cannot revive it, so it starts again in the same session, with the history kept.`;
    case "continue":
      return target.run?.meta.kind === "autonomous"
        ? "The autonomous run goes on with the same gates and limits, which count again from zero."
        : "The goal is still active but its process stopped. The session picks up where it left off.";
    case "followUp":
      return "There is no goal to continue: the message is sent to the session as a new question.";
  }
}

interface FormProps {
  onContinued?: () => void;
  /** The form is the command's root view (opened from a widget): Raycast shows the command title there. */
  isRoot?: boolean;
}

function TargetForm({ target, onContinued, isRoot }: FormProps & { target: ContinueTarget }) {
  const { push } = useNavigation();
  const settings = getSettings();
  const mode = modeFor(target);
  const needsMessage = mode === "reply" || mode === "followUp";
  const thinking = (target.run?.meta.thinking as ThinkingLevel | undefined) ?? settings.defaultThinking;

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: {
      message: "",
      tokenBudget: String(restartBudget(target.goal, settings)),
      thinking: thinking ?? "default",
    },
    validation: {
      message: (value) => {
        const text = value?.trim() ?? "";
        if (needsMessage && !text) return mode === "reply" ? "The goal waits for your answer" : "Write a message";
        if (text.startsWith("/")) return 'Cannot start with "/": it would run as a session command';
      },
      tokenBudget: (value) =>
        mode !== "restart" || parsePositiveInteger(value) ? undefined : "A whole number of tokens, at least 1",
    },
    async onSubmit(values) {
      const choice: ContinueChoice = {
        message: values.message,
        tokenBudget: mode === "restart" ? parsePositiveInteger(values.tokenBudget) : undefined,
        thinking: values.thinking as ThinkingLevel | "default",
      };
      try {
        const lines = [
          `Folder: ${target.cwd}`,
          `Session: ${target.sessionId}`,
          ...previewMessages(target, choice, settings).map(
            (message, index) => `Message ${index + 1}: ${oneLine(message, ALERT_TEXT_MAX)}`,
          ),
        ];
        const confirmed = await confirmAlert({
          title: "Continue in the background?",
          message: `${lines.join("\n")}\n\nUnharnessed runs commands in this folder without asking.`,
          primaryAction: { title: "Continue", style: Alert.ActionStyle.Default },
        });
        if (!confirmed) return;
        const run = await continueSession(target, choice);
        await showToast({ style: Toast.Style.Success, title: "Continuing in the background" });
        onContinued?.();
        push(<RunDetail runId={run.meta.id} />);
      } catch (error) {
        await showFailureToast(error, { title: "Could not continue" });
      }
    },
  });

  const goal = target.goal;
  return (
    <Form
      navigationTitle={isRoot ? undefined : "Continue Run"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Continue in Background" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title={path.basename(target.cwd) || "Session"} text={target.title} />
      <Form.Description title="What Happens" text={explanation(target, mode)} />
      {goal?.tokenBudget !== undefined && (
        <Form.Description
          title="Goal Budget"
          text={`${formatTokens(goal.tokensUsed ?? 0)} of ${formatTokens(goal.tokenBudget)} tokens used`}
        />
      )}
      <Form.TextArea {...itemProps.message} title={MESSAGE_TITLE[mode]} placeholder={MESSAGE_PLACEHOLDER[mode]} />
      {mode === "restart" && (
        <Form.TextField
          {...itemProps.tokenBudget}
          title="Token Budget"
          placeholder={String(settings.goalTokenBudget)}
          info="The restarted goal's budget, counted from zero. After an error it defaults to what the goal had left."
        />
      )}
      <Form.Separator />
      <ThinkingDropdown {...itemProps.thinking} />
      <Form.Description title="Folder" text={displayPath(target.cwd)} />
    </Form>
  );
}

/** Loads what to continue, then shows the form; a failure to read the session is shown in place. */
function LoadingForm({ load, onContinued, isRoot }: FormProps & { load: () => Promise<ContinueTarget> }) {
  const { data, isLoading, error } = usePromise(load, [], { onError: () => undefined });
  if (data) return <TargetForm target={data} onContinued={onContinued} isRoot={isRoot} />;
  return (
    <Form isLoading={isLoading} navigationTitle={isRoot ? undefined : "Continue Run"}>
      {error && <Form.Description title="Cannot Continue" text={error.message} />}
    </Form>
  );
}

export function ContinueRunForm({ run, onContinued }: { run: RunView; onContinued?: () => void }) {
  return <LoadingForm load={() => targetForRun(run)} onContinued={onContinued} />;
}

/** For a widget, which opens the Unharnessed Runs command with the run's id. */
export function ContinueRunById({ runId }: { runId: string }) {
  return (
    <LoadingForm
      isRoot
      load={async () => {
        const run = await readRun(runId);
        if (!run) throw new Error("This run no longer exists.");
        if (run.isActive) throw new Error("This run is still working.");
        if (run.continuedBy) throw new Error("Another run already continues this one.");
        return targetForRun(run);
      }}
    />
  );
}

export function ContinueSessionForm({ session, onContinued }: { session: SessionInfo; onContinued?: () => void }) {
  return <LoadingForm load={async () => targetForSession(session)} onContinued={onContinued} />;
}
