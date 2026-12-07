import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedState, useForm } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { AI_TASKS, REWRITE_TASKS } from "../lib/ai";
import { canUseAI } from "../lib/raycast";
import { AIResult } from "./AIResult";
import { Preview } from "./Preview";

type Props = {
  /**
   * Text to edit instead of the saved draft, e.g. a selection opened from a preview.
   * It is kept apart from the draft so opening it never overwrites what you were writing.
   */
  initialText?: string;
};

type Values = { markdown: string };

const EMPTY_ERROR = "Write or paste some Markdown to preview";

export function Editor({ initialText }: Props) {
  const { push } = useNavigation();
  const usesDraft = initialText === undefined;
  const [draft, setDraft] = useCachedState("draft", "");
  // One Recent Previews entry per document, updated on each preview instead of piling up versions.
  const [historyId, setHistoryId] = useState(randomUUID);
  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<Values>({
    initialValues: { markdown: usesDraft ? draft : initialText },
    validation: { markdown: (value) => (value?.trim() ? undefined : EMPTY_ERROR) },
    onSubmit: ({ markdown }) => push(<Preview markdown={markdown} fromEditor historyId={historyId} />),
  });
  const markdown = values.markdown;
  const hasContent = markdown.trim().length > 0;

  const update = (value: string) => {
    setValue("markdown", value);
    if (usesDraft) setDraft(value);
    if (value.trim()) setValidationError("markdown", undefined);
  };

  const pasteFromClipboard = async () => {
    try {
      const clipboard = await Clipboard.readText();
      if (!clipboard?.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "The clipboard has no text" });
        return;
      }
      update(hasContent ? `${markdown.replace(/\n+$/, "")}\n\n${clipboard}` : clipboard);
    } catch (error) {
      await showFailureToast(error, { title: "Could not read the clipboard" });
    }
  };

  const newDocument = async () => {
    if (hasContent) {
      const confirmed = await confirmAlert({
        title: "Start a New Document?",
        message: "The current text is cleared. Documents you already previewed stay in Recent Previews.",
        primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
    }
    update("");
    setValidationError("markdown", undefined);
    // A new document gets its own Recent Previews entry instead of replacing the previous one.
    setHistoryId(randomUUID());
  };

  const runAI = (task: (typeof REWRITE_TASKS)[number] | "fix") =>
    push(<AIResult task={task} markdown={markdown} onReplace={update} />);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Preview Markdown" icon={Icon.Eye} onSubmit={handleSubmit} />
          <Action
            title="Paste from Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "opt"], key: "v" }}
            onAction={pasteFromClipboard}
          />
          <Action
            title="New Document"
            icon={Icon.NewDocument}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={newDocument}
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
        {...itemProps.markdown}
        title="Markdown"
        info={`${usesDraft ? "Your draft is kept when you close Raycast." : "This copy is not saved as your draft."} Examples: # Heading, **bold**, *italic*, - list, [link](url), \`code\``}
        placeholder="Write or paste Markdown here…"
        onChange={(value) => {
          itemProps.markdown.onChange?.(value);
          if (usesDraft) setDraft(value);
        }}
        enableMarkdown
      />
    </Form>
  );
}
