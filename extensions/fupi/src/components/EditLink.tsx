import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { findUrl, Link, LinkUpdate, updateLink } from "../api";

interface Values {
  url: string;
  key: string;
  note: string;
}

const KEY_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export default function EditLink({
  link,
  onSaved,
}: {
  link: Link;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { url: link.url, key: link.key, note: link.note ?? "" },
    async onSubmit(values) {
      // Send only what changed: a new destination or ending is a paid feature, and is checked again.
      const changes: LinkUpdate = {};
      if (values.url.trim() !== link.url) changes.url = values.url.trim();
      if (values.key.trim() !== link.key) changes.key = values.key.trim();
      if (values.note.trim() !== (link.note ?? ""))
        changes.note = values.note.trim();
      if (Object.keys(changes).length === 0) return pop();

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Saving...",
      });
      try {
        await updateLink(link.id, changes);
        toast.style = Toast.Style.Success;
        toast.title = "Link saved";
        onSaved();
        pop();
      } catch (e) {
        await showFailureToast(e, { title: "Could not save the link" });
      }
    },
    validation: {
      url: (v) =>
        findUrl(v) === v?.trim()
          ? undefined
          : "Enter a full http or https address",
      key: (v) =>
        v && KEY_RE.test(v.trim())
          ? undefined
          : "Lowercase letters, numbers and dashes, not starting or ending with a dash",
    },
  });

  return (
    <Form
      navigationTitle={`Edit ${link.domain}/${link.key}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Link"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={link.short_url} />
      <Form.TextField
        title="Destination"
        placeholder="https://example.com"
        info="Changing it is part of the paid plan."
        {...itemProps.url}
      />
      <Form.TextField
        title="Ending"
        placeholder="spring-sale"
        info="The part after the slash. Changing it stops the old address working."
        {...itemProps.key}
      />
      <Form.TextArea
        title="Note"
        placeholder="Only you see this"
        {...itemProps.note}
      />
    </Form>
  );
}
