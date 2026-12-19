import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  Icon,
  LaunchProps,
  open,
  openExtensionPreferences,
  Form,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { askNotri, NotriloError, type Answer } from "./lib/api";
import { formatTime, noteLink } from "./lib/links";

export function answerMarkdown(question: string, a: Answer): string {
  if (a.noAnswer) {
    return `# ${question}\n\nNotri found nothing about this in your meetings. Ask it another way, or record the conversation so it is there next time.`;
  }
  const quotes = a.citations
    .filter((c) => c.quote)
    .slice(0, 5)
    .map((c) => `> ${c.quote}\n>\n> at ${formatTime(c.startMs)}`)
    .join("\n\n");
  const sources = (a.sources ?? [])
    .slice(0, 5)
    .map((x) => `> ${x.quote ?? x.title}\n>\n> from ${x.title}`)
    .join("\n\n");
  const cited = [quotes, sources].filter(Boolean).join("\n\n");
  return `# ${question}\n\n${a.answer}${cited ? `\n\n---\n\n${cited}` : ""}`;
}

function Answered({ question }: { question: string }) {
  const prefs = getPreferenceValues<Preferences>();
  const { data, isLoading, error } = usePromise((q: string) => askNotri(prefs, q), [question]);
  if (error) {
    return (
      <Detail
        markdown={`# Notri could not answer\n\n${error instanceof NotriloError ? error.message : "Something went wrong. Try again."}`}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  }
  const first =
    data?.citations.find((c) => c.meetingId)?.meetingId ?? data?.sources?.find((c) => c.meetingId)?.meetingId;
  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? answerMarkdown(question, data) : `# ${question}\n\nNotri is reading your meetings.`}
      actions={
        <ActionPanel>
          {first && (
            <Action title="Open Meeting in Notrilo" icon={Icon.AppWindow} onAction={() => open(noteLink(first))} />
          )}
          {data && <Action.CopyToClipboard title="Copy Answer" content={data.answer} />}
          <Action.OpenInBrowser title="Ask More in Notrilo" url="notrilo://ask" />
        </ActionPanel>
      }
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.AskNotri }>) {
  const initial = props.arguments.question?.trim() ?? "";
  const [question, setQuestion] = useState(initial);
  if (question) return <Answered question={question} />;
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Ask Notri"
            onSubmit={(v: { question: string }) => {
              if (v.question.trim()) setQuestion(v.question);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea id="question" title="Ask Notri" placeholder="What did we decide about the launch?" />
    </Form>
  );
}
