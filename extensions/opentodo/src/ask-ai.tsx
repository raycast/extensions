import {
  Action,
  ActionPanel,
  AI,
  Detail,
  environment,
  Form,
  Icon,
  LaunchProps,
  List,
  useNavigation,
} from "@raycast/api";
import { useAI } from "@raycast/utils";
import { useState } from "react";
import { askPrompt, taskContext, type AISelection } from "./ai-context";
import { message, useTasks } from "./runtime";
import { ConnectionActions } from "./components/actions";
import type { Filter } from "./tasks";

function Answer({ prompt, question }: { prompt: string; question: string }) {
  const { data, isLoading, error, revalidate } = useAI(prompt, {
    creativity: "low",
    onError: () => {},
  });
  return (
    <Detail
      navigationTitle={question}
      isLoading={isLoading}
      markdown={error ? message(error) : data || "Asking Raycast AI…"}
      actions={
        <ActionPanel>
          {error ? (
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
          ) : (
            data && (
              <Action.CopyToClipboard title="Copy Answer" content={data} />
            )
          )}
        </ActionPanel>
      }
    />
  );
}

export function AskForm({ selection = {} }: { selection?: AISelection }) {
  const { push } = useNavigation();
  const [filter, setFilter] = useState<Filter>(
    selection.taskId ? "all" : (selection.filter ?? "due"),
  );
  const [query, setQuery] = useState(selection.query ?? "");
  const [questionError, setQuestionError] = useState<string>();
  const { data, error, isLoading, revalidate } = useTasks();
  let context: ReturnType<typeof taskContext> | undefined;
  let failure: unknown = error;
  if (data && !error) {
    try {
      context = taskContext(data.tasks, data.projects, data.account, {
        ...selection,
        query,
        filter,
      });
    } catch (e) {
      failure = e;
    }
  }
  if (!environment.canAccess(AI) || failure) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Stars}
          title={
            !environment.canAccess(AI)
              ? "Raycast AI is unavailable"
              : "Cannot load task context"
          }
          description={
            !environment.canAccess(AI)
              ? "Enable Raycast AI for this account to ask about tasks."
              : message(failure)
          }
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <ConnectionActions />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return (
    <Form
      navigationTitle="Ask AI · OpenTodo"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Ask Raycast AI"
            icon={Icon.Stars}
            onSubmit={({ question }: { question: string }) => {
              if (!question.trim()) {
                setQuestionError("Enter a question.");
                return;
              }
              if (!context) return;
              if (selection.taskId && !context.total) {
                setQuestionError("This task is unavailable for AI.");
                return;
              }
              push(
                <Answer
                  question={question.trim()}
                  prompt={askPrompt(question, context)}
                />,
              );
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="question"
        title="Question"
        autoFocus
        error={questionError}
        onChange={() => setQuestionError(undefined)}
        placeholder={
          selection.taskId
            ? "What would be a good first step?"
            : "What should I work on first, and why?"
        }
      />
      {selection.taskId ? (
        <Form.Description
          title="Task"
          text={
            context?.tasks[0]?.title ??
            (isLoading ? "Loading…" : "Unavailable for AI")
          }
        />
      ) : (
        <Form.Dropdown
          id="view"
          title="Task View"
          value={filter}
          onChange={(v) => {
            setFilter(v as Filter);
            setQuestionError(undefined);
          }}
        >
          <Form.Dropdown.Item
            value="due"
            title="Today & Overdue"
            icon={Icon.Sunrise}
          />
          <Form.Dropdown.Item
            value="upcoming"
            title="Upcoming"
            icon={Icon.Calendar}
          />
          <Form.Dropdown.Item value="inbox" title="Inbox" icon={Icon.Tray} />
          <Form.Dropdown.Item
            value="all"
            title="All Open Tasks"
            icon={Icon.List}
          />
          <Form.Dropdown.Section title="Projects">
            {data?.projects
              .filter(
                (p) =>
                  !p.archived &&
                  !p.deleted_at &&
                  !p.name.startsWith("enc:") &&
                  !data.account.excludedProjects?.includes(p.id),
              )
              .map((p) => (
                <Form.Dropdown.Item
                  key={p.id}
                  value={"project:" + p.id}
                  title={p.name}
                  icon={Icon.Folder}
                />
              ))}
          </Form.Dropdown.Section>
        </Form.Dropdown>
      )}
      {!selection.taskId && (
        <Form.TextField
          id="query"
          title="Filter"
          value={query}
          onChange={setQuery}
          placeholder="Task or project name (optional)"
        />
      )}
      {context && (
        <Form.Description
          title="Shared with Raycast AI"
          text={
            context.total
              ? `${context.tasks.length === context.total ? context.total : context.tasks.length + " of " + context.total} ${context.total === 1 ? "task" : "tasks"} · Title, project, priority and due date`
              : "This selection contains no tasks available to AI."
          }
        />
      )}
    </Form>
  );
}

export default function AskAI({
  launchContext,
}: LaunchProps<{ launchContext: AISelection }>) {
  return <AskForm selection={launchContext} />;
}
