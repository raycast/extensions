import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  useNavigation,
} from "@raycast/api";
import { useCallback, useState } from "react";
import { api, answerMarkdown } from "./lib/meetings";
import { useLoad } from "./lib/use-load";
import { MeetingDetail } from "./components/meeting";

function AnswerView({ question }: { question: string }) {
  const { value, error, loading, reload } = useLoad(
    useCallback((signal) => api.ask(question, signal), [question]),
  );
  return (
    <Detail
      isLoading={loading}
      navigationTitle={question}
      markdown={error ?? (value ? answerMarkdown(value) : undefined)}
      actions={
        <ActionPanel>
          {value && (
            <Action.CopyToClipboard
              title="Copy Answer"
              content={answerMarkdown(value)}
            />
          )}
          {value?.sources.map((source) => (
            <Action.Push
              key={`${source.n}-${source.meeting_id}`}
              title={`View ${source.title}`}
              icon={Icon.Document}
              target={
                <MeetingDetail
                  row={{
                    id: source.meeting_id,
                    title: source.title,
                    start: source.start,
                  }}
                />
              }
            />
          ))}
          {error && (
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={reload}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

// The command root takes its title from the manifest. Only a pushed form passes one.
export default function AskYogurt({
  initialQuestion = "",
  navigationTitle,
}: {
  initialQuestion?: string;
  navigationTitle?: string;
}) {
  const { push } = useNavigation();
  const [question, setQuestion] = useState(initialQuestion);
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Ask Yogurt"
            icon={Icon.Message}
            onSubmit={() => {
              if (!question.trim() || question.trim().length > 4000) {
                setError("You can enter a question of up to 4000 characters.");
                return;
              }
              push(<AnswerView question={question.trim()} />);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="question"
        title="Question"
        placeholder="What did we decide about the launch?"
        value={question}
        onChange={(value) => {
          setQuestion(value);
          setError(undefined);
        }}
        error={error}
      />
      <Form.Description text="Yogurt answers on this Mac. Nothing is sent to Raycast AI by this command." />
    </Form>
  );
}
