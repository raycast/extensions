import { Action, ActionPanel, Form, showToast, Toast, useNavigation, type Navigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { Reply } from "./reply";
import { createClientMessageId, type OpenBotClient } from "../lib/client";
import { showIssueToast } from "../lib/feedback";
import { sentMessageHud, statusLabel } from "../lib/messages";
import { runAgentSend } from "../lib/send-message-flow";
import { raycastHistoryStore } from "../lib/runtime";
import type { Agent } from "../lib/types";

export function SendMessage(props: { agent: Agent; draft: string; client: OpenBotClient; waitForReply: boolean }) {
  const { pop, push } = useNavigation();
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  async function handleSubmit(values: { message: string }) {
    const text = values.message.trim();
    if (!text) {
      setFieldError("Enter a message.");
      return;
    }

    setFieldError(undefined);
    setIsLoading(true);
    try {
      await sendAndPresent({
        agent: props.agent,
        text,
        client: props.client,
        waitForReply: props.waitForReply,
        popOnFinish: true,
        push,
        pop,
        shouldContinue: () => !cancelled.current,
      });
    } finally {
      if (!cancelled.current) setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Send Message to ${props.agent.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Agent" text={props.agent.name} />
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Message"
        defaultValue={props.draft}
        error={fieldError}
        autoFocus
      />
    </Form>
  );
}

/** Shows the same success, failure, and reply feedback the compose form uses after a send. */
export async function sendAndPresent(input: {
  agent: Agent;
  text: string;
  client: OpenBotClient;
  waitForReply: boolean;
  popOnFinish: boolean;
  push: Navigation["push"];
  pop: Navigation["pop"];
  shouldContinue?: () => boolean;
}): Promise<void> {
  const shouldContinue = input.shouldContinue ?? (() => true);
  let toast: Toast | undefined;

  try {
    const result = await runAgentSend({
      agentId: input.agent.id,
      agentName: input.agent.name,
      text: input.text,
      client: input.client,
      waitForReply: input.waitForReply,
      store: raycastHistoryStore(),
      createClientMessageId,
      now: () => new Date().toISOString(),
      shouldContinue,
      onWaiting: async () => {
        toast = await showToast({
          style: Toast.Style.Animated,
          title: "Waiting for a reply",
          message: input.agent.name,
        });
      },
      onStatus: (label) => {
        if (toast && shouldContinue()) toast.message = label;
      },
    });

    if (!shouldContinue() || result.type === "cancelled") return;

    switch (result.type) {
      case "issue":
        await showIssueToast(result.issue);
        return;
      case "accepted":
        await showToast({
          style: Toast.Style.Success,
          title: sentMessageHud(input.agent.name),
          message: result.tracked ? undefined : "OpenBot did not return a delivery to track.",
        });
        if (input.popOnFinish) input.pop();
        return;
      case "pending":
        if (toast) {
          toast.style = Toast.Style.Success;
          toast.title = sentMessageHud(input.agent.name);
          toast.message = `The reply is still ${statusLabel(result.status).toLowerCase()}. Open Show Sent Messages to read it.`;
        }
        if (input.popOnFinish) input.pop();
        return;
      case "reply":
        if (toast) {
          if (result.delivery.status === "completed") {
            toast.style = Toast.Style.Success;
            toast.title = `Reply from ${input.agent.name}`;
            toast.message = result.delivery.answer ?? "The agent finished without an answer.";
          } else {
            toast.style = Toast.Style.Failure;
            toast.title = statusLabel(result.delivery.status);
            toast.message = result.delivery.error ?? "OpenBot did not include an error.";
          }
        }
        input.push(<Reply agentName={input.agent.name} text={result.text} delivery={result.delivery} />);
        return;
    }
  } catch {
    if (shouldContinue()) await showIssueToast("invalid-response");
  }
}
