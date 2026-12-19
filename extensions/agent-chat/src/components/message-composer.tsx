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
import { Fragment, useState, type ReactNode } from "react";
import { previewText, rowStatus } from "../lib/chat-presentation";
import type { Turn } from "../lib/conversation";
import type { ReplacementOutcome } from "../lib/workflow";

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
  history?: readonly Turn[];
  replacement?: ReplacementOutcome;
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
  history,
  replacement,
}: ComposerProps) {
  const [multiline, setMultiline] = useState(
    initialMultiline || /[\r\n]/.test(draft),
  );
  const hasDraft = Boolean(draft.trim());
  const submit = (text: string) => (text.trim() ? onSubmit(text) : false);

  if (multiline || history?.length) {
    const Input = multiline ? Form.TextArea : Form.TextField;
    return (
      <Form
        navigationTitle={title}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Send Message"
              icon={Icon.ArrowRight}
              shortcut={
                multiline ? undefined : { modifiers: [], key: "return" }
              }
              onSubmit={(values: { message: string }) => {
                if (!submit(values.message)) return false;
              }}
            />
            {multiline ? (
              !/[\r\n]/.test(draft) && (
                <Action
                  title="Use Single-Line Input"
                  icon={Icon.Text}
                  onAction={() => setMultiline(false)}
                />
              )
            ) : (
              <Action
                title="Write Multiline Message"
                icon={Icon.Pencil}
                shortcut={multilineShortcut}
                onAction={() => setMultiline(true)}
              />
            )}
            {extraActions}
          </ActionPanel>
        }
      >
        <Input
          id="message"
          title={history?.length ? "Follow-up" : "Message"}
          value={draft}
          onChange={onDraftChange}
          placeholder={placeholder}
          autoFocus
        />
        {history &&
          [...history].reverse().map((turn) => {
            const status = rowStatus(turn, replacement);
            return (
              <Fragment key={turn.id}>
                <Form.Separator />
                <Form.Description
                  title="You"
                  text={
                    turn.instructions
                      ? previewText(turn.question, 200)
                      : turn.question
                  }
                />
                <Form.Description
                  title="AI"
                  text={[
                    turn.answer,
                    status,
                    turn.error,
                    turn.regenerationNotice,
                  ]
                    .filter(Boolean)
                    .join("\n\n")}
                />
              </Fragment>
            );
          })}
      </Form>
    );
  }

  const actions = (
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
        title={hasDraft ? "Edit Multiline Message" : "Write Multiline Message"}
        icon={Icon.Pencil}
        shortcut={multilineShortcut}
        onAction={() => setMultiline(true)}
      />
      {extraActions}
    </ActionPanel>
  );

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
        actions={actions}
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
  history,
  replacement,
}: {
  history: readonly Turn[];
  replacement?: ReplacementOutcome;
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
      history={history}
      replacement={replacement}
    />
  );
}
