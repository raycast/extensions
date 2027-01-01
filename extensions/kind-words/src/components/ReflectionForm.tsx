import { Action, ActionPanel, Form, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { FormSendActions } from "../lib/actions";
import { PROMPT_KIND_LABEL } from "../lib/reflection";
import { savedText, useSaved, type NewSaved } from "../lib/saved";
import { markRecent } from "../lib/storage";
import { cleanName } from "../lib/text";
import type { Prompt } from "../types";
import { KindNoteForm } from "./KindNoteForm";

/** Answer a question, then paste the answer wherever you keep notes or save it in Kind Words. */
export function ReflectionForm({ prompt }: { prompt: Prompt }) {
  const [text, setText] = useState("");
  const [person, setPerson] = useState("");
  const saved = useSaved();

  const reflection: NewSaved = {
    kind: "reflection",
    text: text.trim(),
    question: prompt.text,
    to: prompt.kind === "person" ? cleanName(person) || undefined : undefined,
    sourceId: prompt.id,
  };
  const blockedReason = reflection.text ? undefined : "Write your answer first.";

  const markAnswered = () => markRecent("prompts", prompt.id).catch(() => undefined);

  async function save() {
    if (blockedReason) {
      await showToast({ style: Toast.Style.Failure, title: "Not ready to save", message: blockedReason });
      return;
    }
    if (await saved.save(reflection)) await markAnswered();
  }

  return (
    <Form
      navigationTitle="Write an Answer"
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <FormSendActions text={savedText(reflection)} onSent={markAnswered} blockedReason={blockedReason} />
            <Action title="Save Answer" icon={Icon.Bookmark} shortcut={Keyboard.Shortcut.Common.Save} onAction={save} />
          </ActionPanel.Section>
          {prompt.kind === "person" && (
            <ActionPanel.Section>
              <Action.Push
                title="Write Them a Note"
                icon={Icon.Envelope}
                target={<KindNoteForm name={cleanName(person)} occasion="thanks" returnAfterSend />}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    >
      <Form.Description title={PROMPT_KIND_LABEL[prompt.kind]} text={prompt.text} />
      {prompt.context && <Form.Description text={prompt.context} />}
      <Form.TextArea
        id="text"
        title="Answer"
        placeholder="What do you remember?"
        value={text}
        onChange={setText}
        autoFocus
      />
      {prompt.kind === "person" && (
        <Form.TextField
          id="person"
          title="Who"
          placeholder="Their name (optional)"
          value={person}
          onChange={setPerson}
          info="Used when you write them a note."
        />
      )}
      <Form.Description text="Paste and Copy include the question. Nothing is kept unless you save it." />
    </Form>
  );
}
