import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { createItem } from "../lib/corsair";
import { showError } from "../lib/format";
import { shortcut } from "../lib/shortcuts";

type Values = { title: string };

/** A to-do about a record, with the record linked so the item opens it later. */
export function AddItemForm({
  title,
  recordId,
  onCreated,
}: {
  title?: string;
  recordId?: string;
  onCreated?: () => void;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { title: title ? `Follow up: ${title}`.slice(0, 200) : "" },
    validation: {
      title: (value) => {
        if (!value?.trim()) return "Say what needs doing";
        if (value.length > 200) return "Keep it under 200 characters";
      },
    },
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Adding item" });
      try {
        await createItem(values.title.trim(), recordId ? [recordId] : undefined);
        toast.style = Toast.Style.Success;
        toast.title = "Added to your items";
        onCreated?.();
        pop();
      } catch (err) {
        toast.hide();
        await showError(err, "Couldn't add the item");
      }
    },
  });

  return (
    <Form
      navigationTitle="Add Item"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Item" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="To-Do" placeholder="What needs doing" {...itemProps.title} />
      {recordId && <Form.Description title="Linked" text="The record you came from is linked to this item." />}
    </Form>
  );
}

export function AddItemAction({
  title,
  recordId,
  onCreated,
}: {
  title?: string;
  recordId?: string;
  onCreated?: () => void;
}) {
  return (
    <Action.Push
      title="Add as Item"
      icon={Icon.PlusCircle}
      shortcut={shortcut(["cmd", "shift"], "i")}
      target={<AddItemForm title={title} recordId={recordId} onCreated={onCreated} />}
    />
  );
}
