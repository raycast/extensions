import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { planChatSend } from "../lib/chat-plan";
import { PROMPT_CHARACTER_LIMIT } from "../lib/constants";
import { performChatPlan } from "../lib/perform";
import { loadWebhooks } from "../lib/storage";
import type { Bot, SendMethod } from "../lib/types";

export function SendMessageForm(props: { bot: Bot; initialMessage?: string; defaultMethod: SendMethod }) {
  const { bot, defaultMethod } = props;
  const [message, setMessage] = useState(props.initialMessage ?? "");
  const [method, setMethod] = useState<SendMethod>(bot.hasWebhook ? defaultMethod : "prompt-link");

  async function onSubmit(values: { message?: string; sendVia?: string }) {
    const text = values.message ?? message;
    const selected: SendMethod =
      bot.hasWebhook && (values.sendVia === "webhook" || values.sendVia === "prompt-link")
        ? values.sendVia
        : "prompt-link";
    const webhooks = selected === "webhook" ? await loadWebhooks() : {};
    const plan = planChatSend({
      message: text,
      method: selected,
      botId: bot.id,
      webhook: webhooks[bot.id] ?? null,
    });
    await performChatPlan(plan);
  }

  return (
    <Form
      navigationTitle="Send Message"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" onSubmit={onSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="message" title="Message" placeholder="Write a message" value={message} onChange={setMessage} />
      {bot.hasWebhook ? (
        <Form.Dropdown
          id="sendVia"
          title="Send via"
          value={method}
          onChange={(value) => setMethod(value === "webhook" ? "webhook" : "prompt-link")}
        >
          <Form.Dropdown.Item value="prompt-link" title="Prompt Link" />
          <Form.Dropdown.Item value="webhook" title="Webhook" />
        </Form.Dropdown>
      ) : null}
      <Form.Description title="Length" text={lengthText(message, method)} />
    </Form>
  );
}

function lengthText(message: string, method: SendMethod): string {
  if (method === "webhook") return "Webhook delivery does not use the 1,000 character prompt link limit.";
  const warning =
    message.length > PROMPT_CHARACTER_LIMIT
      ? " This message will be copied, and the chat will open without a shortened link."
      : "";
  return `${message.length} / ${PROMPT_CHARACTER_LIMIT.toLocaleString("en-US")}.${warning}`;
}
