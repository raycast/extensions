import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { findUrl, Link, LinkUpdate, listTags, updateLink } from "../api";
import { runLockedChange } from "../locks";
import { mergeTags, parseTags, tagProblem } from "../tags";

interface Values {
  url: string;
  key: string;
  note: string;
  tags: string[];
  newTags: string;
}

const KEY_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** Same tags, ignoring order and case, as Fupi does. */
const sameTags = (a: string[], b: string[]) => {
  const key = (l: string[]) =>
    l
      .map((t) => t.toLowerCase())
      .sort()
      .join("\n");
  return key(a) === key(b);
};

export default function EditLink({
  link,
  onSaved,
}: {
  link: Link;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const { data: tagList, isLoading } = useCachedPromise(listTags, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could not load your tags" },
  });

  const { handleSubmit, itemProps, values } = useForm<Values>({
    initialValues: {
      url: link.url,
      key: link.key,
      note: link.note ?? "",
      tags: link.tags ?? [],
      newTags: "",
    },
    async onSubmit(values) {
      // Send only what changed: a new destination or ending is a paid feature, and is checked again.
      const changes: LinkUpdate = {};
      if (values.url.trim() !== link.url) changes.url = values.url.trim();
      if (values.key.trim() !== link.key) changes.key = values.key.trim();
      if (values.note.trim() !== (link.note ?? ""))
        changes.note = values.note.trim();
      const tags = mergeTags(values.tags, parseTags(values.newTags));
      if (!sameTags(tags, link.tags ?? [])) changes.tags = tags;
      if (Object.keys(changes).length === 0) return pop();

      async function save(confirmLocked: boolean) {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Saving...",
        });
        await updateLink(link.id, changes, confirmLocked);
        toast.style = Toast.Style.Success;
        toast.title = "Link saved";
      }

      try {
        // A locked link needs confirming for a new destination or ending; a
        // new note or tags never do.
        const newUrl = changes.url !== undefined;
        const newKey = changes.key !== undefined;
        if (newUrl || newKey) {
          const what =
            newUrl && newKey
              ? "its destination and ending"
              : newUrl
                ? "its destination"
                : "its ending";
          const saved = await runLockedChange(
            link,
            {
              question: `Change ${what} anyway?`,
              button: "Change",
              warning: newKey
                ? "The old address stops working at once."
                : undefined,
            },
            save,
          );
          if (!saved) return;
        } else {
          await save(false);
        }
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
      newTags: (v): string | undefined =>
        tagProblem(mergeTags(values.tags, parseTags(v))),
    },
  });

  // The workspace's tags, plus the link's own while the list loads.
  const tagNames = mergeTags(
    (tagList ?? []).map((t) => t.name),
    link.tags ?? [],
  );

  return (
    <Form
      navigationTitle={`Edit ${link.domain}/${link.key}`}
      isLoading={isLoading}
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
      {link.locked ? (
        <Form.Description
          title="Locked"
          text="Changing the destination or ending asks first. The note and tags change freely."
        />
      ) : null}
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
      <Form.TagPicker
        title="Tags"
        placeholder="Private labels"
        {...itemProps.tags}
      >
        {tagNames.map((name) => (
          <Form.TagPicker.Item
            key={name.toLowerCase()}
            value={name}
            title={name}
            icon={Icon.Tag}
          />
        ))}
      </Form.TagPicker>
      <Form.TextField
        title="New Tags"
        placeholder="Separate with commas"
        info="Tags this workspace does not have yet. Up to 10 tags a link."
        {...itemProps.newTags}
      />
      <Form.TextArea
        title="Note"
        placeholder="Only you see this"
        {...itemProps.note}
      />
    </Form>
  );
}
