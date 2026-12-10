import { Action, ActionPanel, Clipboard, Form, popToRoot } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { boards, isUrl, save } from "./api";
import { currentTab } from "./browser";
import { saving } from "./notify";

type Values = { url: string; note: string; board: string };

/** A link with a note and a board, prefilled from the clipboard or the open tab. */
export default function Command() {
  const { data: suggested, isLoading } = usePromise(async () => {
    const text = (await Clipboard.readText())?.trim();
    if (isUrl(text)) return text;
    return (await currentTab())?.url ?? "";
  });
  const { data: names = [] } = useCachedPromise(boards, [], { keepPreviousData: true });

  async function submit(values: Values) {
    const saved = await saving(() => save({ url: values.url.trim(), note: values.note, board: values.board }));
    if (saved) await popToRoot();
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Cuelore" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="url"
        title="Link"
        placeholder="https://…"
        defaultValue={suggested}
        key={suggested ?? "loading"}
        autoFocus
      />
      <Form.TextArea id="note" title="Note" placeholder="Why it is worth keeping (optional)" />
      <Form.Dropdown id="board" title="Board" defaultValue="">
        <Form.Dropdown.Item value="" title="No board" />
        {names.map((name) => (
          <Form.Dropdown.Item key={name} value={name} title={name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
