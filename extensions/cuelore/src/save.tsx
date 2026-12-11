import { Action, ActionPanel, Clipboard, Form, popToRoot } from "@raycast/api";
import { useCachedPromise, useForm, usePromise } from "@raycast/utils";
import { boards, isUrl, save } from "./api";
import { currentTab } from "./browser";
import { saving } from "./notify";

type Values = { url: string; note: string; board: string };

/** A link with a note and a board, prefilled from the clipboard or the open tab. */
export default function Command() {
  const { handleSubmit, itemProps, setValue } = useForm<Values>({
    initialValues: { url: "", note: "", board: "" },
    validation: {
      url: (value) => (isUrl(value) ? undefined : "Enter a link that starts with https://"),
    },
    async onSubmit(values) {
      const saved = await saving(() => save({ url: values.url.trim(), note: values.note, board: values.board }));
      if (saved) await popToRoot();
      return saved;
    },
  });

  const { isLoading } = usePromise(
    async () => {
      const text = (await Clipboard.readText())?.trim();
      if (isUrl(text)) return text;
      return (await currentTab())?.url ?? "";
    },
    [],
    {
      onData: (url) => {
        if (url) setValue("url", url);
      },
    },
  );
  const { data: names = [] } = useCachedPromise(boards, [], { keepPreviousData: true });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Cuelore" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Link" placeholder="https://…" autoFocus {...itemProps.url} />
      <Form.TextArea title="Note" placeholder="Why it is worth keeping (optional)" {...itemProps.note} />
      <Form.Dropdown title="Board" {...itemProps.board}>
        <Form.Dropdown.Item value="" title="No board" />
        {names.map((name) => (
          <Form.Dropdown.Item key={name} value={name} title={name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
