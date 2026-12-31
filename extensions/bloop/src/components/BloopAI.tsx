import { Action, ActionPanel, Detail, Form, Icon, Keyboard, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import * as bloop from "../lib/bloop";
import { inline, parseAddress } from "../lib/format";
import type { Email } from "../lib/types";
import { ComposeForm } from "./ComposeForm";

/**
 * What Bloop's AI wrote, shown as Markdown, but never with an image or raw HTML: an email it read could
 * have asked it to add a picture that tells the sender the email was read. Every "![", inline or by
 * reference, is shown as text, and so is every "<".
 */
export function safeAnswer(text: string): string {
  return text.replace(/!\[/g, "!\\[").replace(/</g, "\\<");
}

/** The note under every answer: which AI wrote it, and that it can be wrong. */
const footnote = "\n\n---\n\n_From Bloop's AI, the one chosen in Bloop.email → Settings → AI. It can make mistakes._";

/** An email's summary from Bloop's AI, or its whole conversation's. */
export function SummaryView({ email }: { email: Email }) {
  const [conversation, setConversation] = useState(false);
  const { data, isLoading, error } = usePromise(bloop.summarize, [email.id, conversation]);
  const subject = email.subject || "(No Subject)";
  const body = error ? `**Couldn't summarize:** ${inline(error.message)}` : data ? safeAnswer(data) + footnote : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={conversation ? "Conversation Summary" : "Summary"}
      markdown={`## ${inline(subject)}\n\n_${conversation ? "The whole conversation" : `From ${inline(parseAddress(email.from).name)}`}_\n\n${body}`}
      actions={
        <ActionPanel>
          <Action.Push
            title="Reply"
            icon={Icon.Reply}
            target={<ComposeForm mode="reply" email={email} onSent={() => undefined} />}
          />
          <Action
            title={conversation ? "Summarize Only This Email" : "Summarize Whole Conversation"}
            icon={Icon.SpeechBubble}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={() => setConversation(!conversation)}
          />
          {data && <Action.CopyToClipboard title="Copy Summary" content={data} />}
          <Action.Push
            title="Ask About This Email"
            icon={Icon.QuestionMarkCircle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
            target={<AskForm email={email} />}
          />
        </ActionPanel>
      }
    />
  );
}

/** Three replies Bloop's AI suggests, each opening the reply form already written. */
export function SuggestRepliesMenu({ email, onSent }: { email: Email; onSent: () => void }) {
  const [opened, setOpened] = useState(false);
  const { data, isLoading } = useCachedPromise(bloop.suggestReplies, [email.id], {
    execute: opened,
    failureToastOptions: { title: "Couldn't suggest replies" },
  });
  return (
    <ActionPanel.Submenu
      title="Suggest Replies…"
      icon={Icon.Stars}
      shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
      isLoading={isLoading}
      onOpen={() => setOpened(true)}
    >
      {(data ?? []).map((reply) => (
        <Action.Push
          key={reply}
          title={reply}
          icon={Icon.Reply}
          target={<ComposeForm mode="reply" email={email} initial={{ body: reply }} onSent={onSent} />}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

/** A question for Bloop's AI: about the person's mail, or about one email. */
export function AskForm({ email, isRoot = false }: { email?: Email; isRoot?: boolean }) {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ question: string }>({
    validation: { question: (value) => (value?.trim() ? undefined : "What would you like to know?") },
    onSubmit: ({ question }) => push(<AnswerView question={question.trim()} email={email} />),
  });
  return (
    <Form
      // The command's own name shows at the root; a title only when this is opened from an email.
      navigationTitle={isRoot ? undefined : email ? "Ask About This Email" : "Ask Bloop AI"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ask" icon={Icon.Stars} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {email && (
        <Form.Description
          title="About"
          text={`${email.subject || "(No Subject)"} — ${parseAddress(email.from).name}`}
        />
      )}
      <Form.TextArea
        title="Question"
        placeholder={email ? "When is this due? What do they want from me?" : "What do I need to reply to today?"}
        {...itemProps.question}
      />
      <Form.Description text="Bloop's AI looks through your mail to answer, and only looks: it never sends or changes anything." />
    </Form>
  );
}

/** Bloop's AI's answer to a question. */
export function AnswerView({ question, email, isRoot = false }: { question: string; email?: Email; isRoot?: boolean }) {
  const { data, isLoading, error, revalidate } = usePromise(bloop.askAI, [question, email?.id]);
  const about = email ? `\n\n_About: ${inline(email.subject || "(No Subject)")}_` : "";
  const answer = error
    ? `**Couldn't answer:** ${inline(error.message)}`
    : data
      ? safeAnswer(data) + footnote
      : "_Bloop's AI is looking through your mail…_";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={isRoot ? undefined : "Bloop AI"}
      markdown={`## ${inline(question)}${about}\n\n${answer}`}
      actions={
        <ActionPanel>
          <Action.Push title="Ask Another Question" icon={Icon.Stars} target={<AskForm email={email} />} />
          {data && <Action.CopyToClipboard title="Copy Answer" content={data} />}
          <Action
            title="Ask Again"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "opt"], key: "r" }}
            onAction={revalidate}
          />
          <Action
            title="Open Bloop"
            icon={Icon.AppWindow}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={bloop.openBloop}
          />
        </ActionPanel>
      }
    />
  );
}
