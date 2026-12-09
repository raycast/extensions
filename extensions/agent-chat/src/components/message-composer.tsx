import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  useNavigation,
  type Keyboard,
} from "@raycast/api";
import { useState, type ReactNode } from "react";

export const multilineShortcut: Keyboard.Shortcut = {
  modifiers: ["cmd", "shift"],
  key: "e",
};

type ComposerProps = {
  title?: string;
  placeholder: string;
  heading: string;
  description: string;
  draft: string;
  onDraftChange: (text: string) => void;
  onSubmit: (text: string) => boolean;
  initialMultiline?: boolean;
  extraActions?: ReactNode;
};

/** Native search input for quick messages, with an optional larger editor. */
export function MessageComposer({
  title,
  heading,
  description,
  placeholder,
  draft,
  onDraftChange,
  onSubmit,
  initialMultiline = false,
  extraActions,
}: ComposerProps) {
  const [multiline, setMultiline] = useState(
    initialMultiline || /[\r\n]/.test(draft),
  );
  const hasDraft = Boolean(draft.trim());
  const submit = (text: string) => (text.trim() ? onSubmit(text) : false);

  if (multiline) {
    return (
      <Form
        navigationTitle={title}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Send Message"
              icon={Icon.ArrowRight}
              onSubmit={(values: { message: string }) => {
                if (!submit(values.message)) return false;
              }}
            />
            {!/[\r\n]/.test(draft) && (
              <Action
                title="Use Single-Line Input"
                icon={Icon.Text}
                onAction={() => setMultiline(false)}
              />
            )}
            {extraActions}
          </ActionPanel>
        }
      >
        <Form.TextArea
          id="message"
          title="Message"
          value={draft}
          onChange={onDraftChange}
          placeholder={placeholder}
          autoFocus
        />
      </Form>
    );
  }

  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder={placeholder}
      searchText={draft}
      onSearchTextChange={onDraftChange}
      filtering={false}
    >
      <List.EmptyView
        icon={{ source: Icon.SpeechBubble, tintColor: Color.SecondaryText }}
        title={heading}
        description={description}
        actions={
          <ActionPanel>
            {hasDraft && (
              <Action
                title="Send Message"
                icon={Icon.ArrowRight}
                onAction={() => {
                  submit(draft);
                }}
              />
            )}
            <Action
              title={
                hasDraft ? "Edit Multiline Message" : "Write Multiline Message"
              }
              icon={Icon.Pencil}
              shortcut={multilineShortcut}
              onAction={() => setMultiline(true)}
            />
            {extraActions}
          </ActionPanel>
        }
      />
    </List>
  );
}

/** Keep the previous conversation mounted while entering a follow-up. */
export function FollowUpComposer({
  initialText,
  onDraftChange,
  onSubmit,
  multiline,
}: {
  initialText: string;
  onDraftChange: (text: string) => void;
  onSubmit: (text: string) => boolean;
  multiline?: boolean;
}) {
  const { pop } = useNavigation();
  const [draft, setDraft] = useState(initialText);
  return (
    <MessageComposer
      title="Follow-up"
      heading="Continue the conversation"
      description="Type your next question and press Return."
      placeholder="Ask a follow-up…"
      draft={draft}
      onDraftChange={(text) => {
        setDraft(text);
        onDraftChange(text);
      }}
      onSubmit={(text) => {
        if (!onSubmit(text)) return false;
        pop();
        return true;
      }}
      initialMultiline={multiline}
    />
  );
}
