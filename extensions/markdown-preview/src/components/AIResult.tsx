import { Action, ActionPanel, Detail, Icon, Keyboard, useNavigation } from "@raycast/api";
import { useAI } from "@raycast/utils";
import { AI_TASKS, AITaskId, buildPrompt, stripCodeFence } from "../lib/ai";
import { canUseAI, errorMessage } from "../lib/raycast";
import { Preview } from "./Preview";

type Props = {
  task: AITaskId;
  markdown: string;
  /** Target language of the translate task. */
  language?: string;
  /** When set, offers to put the answer back into the editor. */
  onReplace?: (markdown: string) => void;
  /** Set when this is the command's first view, whose title Raycast takes from the command. */
  isRoot?: boolean;
};

export const AI_UNAVAILABLE_MARKDOWN =
  "# Raycast AI is not available\n\nThis action needs Raycast Pro. Previewing, copying and exporting Markdown keep working without it.";

export function AIResult({ task, markdown, language, onReplace, isRoot = false }: Props) {
  const { pop, push } = useNavigation();
  const aiAvailable = canUseAI();
  const { title, creativity, rewritesDocument } = AI_TASKS[task];
  // useAI streams the answer and aborts the request when this view closes.
  const answer = useAI(buildPrompt(task, markdown, language), {
    creativity,
    execute: aiAvailable && markdown.trim().length > 0,
    failureToastOptions: { title: `${title} failed` },
  });

  const navigationTitle = isRoot ? undefined : language ? `${title} to ${language}` : title;
  if (!aiAvailable) return <Detail navigationTitle={navigationTitle} markdown={AI_UNAVAILABLE_MARKDOWN} />;

  const result = answer.data ? stripCodeFence(answer.data) : "";
  // A stream that fails midway keeps its partial text: only a finished, error-free answer can be used.
  const failed = Boolean(answer.error) && !answer.isLoading;
  const done = Boolean(result) && !answer.isLoading && !answer.error;
  const body = failed ? `# ${title} failed\n\n${errorMessage(answer.error)}` : result || "_Thinking…_";

  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={answer.isLoading}
      markdown={body}
      actions={
        <ActionPanel>
          {done && onReplace && rewritesDocument && (
            <Action
              title="Replace in Editor"
              icon={Icon.Checkmark}
              onAction={() => {
                onReplace(result);
                pop();
              }}
            />
          )}
          {done && <Action.CopyToClipboard title="Copy Result" content={result} />}
          {done && (
            <Action
              title="Preview Result"
              icon={Icon.Eye}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              onAction={() => push(<Preview markdown={result} />)}
            />
          )}
          {done && <Action.Paste title="Paste Result" content={result} />}
          <Action
            title="Regenerate"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={answer.revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
