import { Action, ActionPanel, Detail, Form, Icon, useNavigation, Keyboard } from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import { client, perform } from "../lib/runtime";
import { outputMarkdown, terminalTitle, type TerminalRow } from "../lib/model";

export function Output({ row }: { row: TerminalRow }) {
  const { data, isLoading, error, revalidate } = usePromise(
    async (address: string) => client().read(address),
    [row.address],
  );
  return (
    <Detail
      navigationTitle={`${terminalTitle(row)} · ${row.address}`}
      isLoading={isLoading}
      markdown={
        error
          ? `Could not read terminal: ${error.message}`
          : data === undefined
            ? "Loading terminal…"
            : outputMarkdown(data)
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh Output"
            icon={Icon.ArrowClockwise}
            onAction={() => void revalidate()}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
          <Action
            title="Focus in Herdr App"
            icon={Icon.AppWindow}
            onAction={() => void perform("Focusing terminal", () => client().focus(row))}
          />
          <Action.Push title="Send Message" icon={Icon.Message} target={<Message row={row} />} />
          {data !== undefined && <Action.CopyToClipboard title="Copy Output" content={data} />}
        </ActionPanel>
      }
    />
  );
}

export function Message({ row }: { row: TerminalRow }) {
  const { pop } = useNavigation();
  const [sending, setSending] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ message: string }>({
    validation: { message: FormValidation.Required },
    async onSubmit(values) {
      if (sending) return;
      setSending(true);
      const ok = await perform("Sending message", () => client().send(row.address, values.message));
      setSending(false);
      if (ok) pop();
    },
  });
  return (
    <Form
      navigationTitle={`Message · ${terminalTitle(row)}`}
      isLoading={sending}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Terminal" text={`${row.space.name} / ${row.tab.name} · ${row.address}`} />
      <Form.TextArea title="Message" placeholder="Ask the agent to…" {...itemProps.message} />
      <Form.Description text="Submits the text with Enter. For a shell, this runs it as a command. Herdr Core waits for unfinished drafts and refuses agents waiting at a dialog." />
    </Form>
  );
}
