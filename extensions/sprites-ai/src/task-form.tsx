import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { callTool, CHANNELS, INTENTS, TaskResult } from "./sprites";

interface Values {
  title: string;
  goal: string;
  channel: string;
  intent?: string;
}

export function ResultView({
  result,
  heading,
  isLoading,
}: {
  result: TaskResult;
  heading: string;
  isLoading?: boolean;
}) {
  const meta = [
    result.taskId ? `**Task ID:** \`${result.taskId}\`` : "",
    result.status ? `**Status:** ${result.status}` : "",
  ]
    .filter(Boolean)
    .join("  \n");
  const markdown = `# ${heading}\n\n${meta}\n\n${result.summary}`;
  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {result.link ? <Action.OpenInBrowser title="Open in Sprites" url={result.link} /> : null}
          <Action.OpenInBrowser title="Open Sprites" url="https://sprites.ai/threads" icon={Icon.Globe} />
          {result.taskId ? <Action.CopyToClipboard title="Copy Task ID" content={result.taskId} /> : null}
          <Action.CopyToClipboard title="Copy Result" content={result.summary} />
        </ActionPanel>
      }
    />
  );
}

export function TaskForm({
  tool,
  heading,
  goalLabel,
  goalPlaceholder,
  showIntent,
}: {
  tool: "run_task" | "research" | "analyze";
  heading: string;
  goalLabel: string;
  goalPlaceholder: string;
  showIntent?: boolean;
}) {
  const { push } = useNavigation();
  const [loading, setLoading] = useState(false);

  async function submit(values: Values) {
    if (!values.goal.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Tell Sprites what to do" });
      return;
    }
    const title = (values.title.trim() || values.goal.trim()).slice(0, 60);
    const args: Record<string, unknown> = { title, goal: values.goal.trim() };
    if (values.channel && values.channel !== "unknown") args.channel = values.channel;
    if (showIntent && values.intent) args.intent = values.intent;

    setLoading(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Sending to Sprites" });
    try {
      const result = await callTool(tool, args);
      toast.style = Toast.Style.Success;
      toast.title = "Sprites is on it";
      push(<ResultView result={result} heading={heading} />);
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Sprites could not start the task" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send to Sprites" icon={Icon.Rocket} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="goal" title={goalLabel} placeholder={goalPlaceholder} />
      <Form.TextField id="title" title="Title" placeholder="Short label (optional, 60 characters)" />
      <Form.Dropdown id="channel" title="Channel" defaultValue="unknown">
        {CHANNELS.map((c) => (
          <Form.Dropdown.Item key={c.value} value={c.value} title={c.title} />
        ))}
      </Form.Dropdown>
      {showIntent ? (
        <Form.Dropdown id="intent" title="Intent" defaultValue="">
          <Form.Dropdown.Item value="" title="Let Sprites decide" />
          {INTENTS.map((i) => (
            <Form.Dropdown.Item key={i} value={i} title={i[0].toUpperCase() + i.slice(1)} />
          ))}
        </Form.Dropdown>
      ) : null}
    </Form>
  );
}
