import { Action, ActionPanel, AI, Detail, environment, Icon } from "@raycast/api";
import { useAI } from "@raycast/utils";

export const canAskAi = () => environment.canAccess(AI);

/** Streams Raycast AI's answer to a question about the readings. Only shown with Raycast Pro. */
export function AskAi({ question, context }: { question: string; context: string }) {
  const prompt = `You help someone on a Mac understand their Wi-Fi and internet connection. Use only the measurements below; never invent numbers. Lead with the answer in one sentence, then explain the readings that matter, then give numbered steps.

Measurements (Markdown, colors: green good, orange degraded, red bad, blue context, gray not measured):

${context}

Question: ${question}`;
  const { data, isLoading } = useAI(prompt, { creativity: "low" });
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Raycast AI"
      markdown={`**${question}**\n\n${data || "_Thinking…_"}`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Answer" content={data} icon={Icon.Clipboard} />
        </ActionPanel>
      }
    />
  );
}
