import { Action, ActionPanel, Clipboard, Form, Icon, Keyboard, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { AI_TASKS, REWRITE_TASKS } from "../lib/ai";
import { canUseAI, errorMessage } from "../lib/raycast";
import { AIResult } from "./AIResult";
import { Preview } from "./Preview";

type Props = {
  /**
   * Text to edit instead of the saved draft, e.g. a selection opened from a preview.
   * It is kept apart from the draft so opening it never overwrites what you were writing.
   */
  initialText?: string;
};

const EMPTY_ERROR = "Write or paste some Markdown to preview";

export function Editor({ initialText }: Props) {
  const { push } = useNavigation();
  const [draft, setDraft] = useCachedState("draft", "");
  const [text, setText] = useState(initialText ?? "");
  const [error, setError] = useState<string>();
  // One Recent Previews entry per editing session, updated on each preview instead of piling up versions.
  const [historyId] = useState(randomUUID);
  const usesDraft = initialText === undefined;
  const markdown = usesDraft ? draft : text;
  const setMarkdown = usesDraft ? setDraft : setText;
  const hasContent = markdown.trim().length > 0;

  const update = (value: string) => {
    setMarkdown(value);
    if (error && value.trim()) setError(undefined);
  };

  const preview = () => {
    if (!hasContent) {
      setError(EMPTY_ERROR);
      return;
    }
    push(<Preview markdown={markdown} fromEditor historyId={historyId} />);
  };

  const pasteFromClipboard = async () => {
    try {
      const clipboard = await Clipboard.readText();
      if (!clipboard?.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "The clipboard has no text" });
        return;
      }
      update(hasContent ? `${markdown.replace(/\n+$/, "")}\n\n${clipboard}` : clipboard);
    } catch (pasteError) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not read the clipboard",
        message: errorMessage(pasteError),
      });
    }
  };

  const runAI = (task: (typeof REWRITE_TASKS)[number] | "fix") =>
    push(<AIResult task={task} markdown={markdown} onReplace={update} />);

  return (
    <Form
      navigationTitle="Markdown Editor"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Preview Markdown" icon={Icon.Eye} onSubmit={preview} />
          <Action
            title="Paste from Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={pasteFromClipboard}
          />
          <Action
            title="New Document"
            icon={Icon.NewDocument}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => {
              setMarkdown("");
              setError(undefined);
            }}
          />
          {canUseAI() && hasContent && (
            <ActionPanel.Section title="Raycast AI">
              <Action
                title={AI_TASKS.fix.title}
                icon={Icon.Wand}
                shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                onAction={() => runAI("fix")}
              />
              <ActionPanel.Submenu
                title="Rewrite"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd", "shift"], key: "w" }}
              >
                {REWRITE_TASKS.map((task) => (
                  <Action key={task} title={AI_TASKS[task].title} onAction={() => runAI(task)} />
                ))}
              </ActionPanel.Submenu>
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="markdown"
        title="Markdown"
        info={`${usesDraft ? "Your draft is kept when you close Raycast." : "This copy is not saved as your draft."} Examples: # Heading, **bold**, *italic*, - list, [link](url), \`code\``}
        placeholder="Write or paste Markdown here…"
        value={markdown}
        error={error}
        onChange={update}
        enableMarkdown
      />
    </Form>
  );
}
