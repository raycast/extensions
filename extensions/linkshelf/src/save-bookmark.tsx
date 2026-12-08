import {
  Action,
  ActionPanel,
  BrowserExtension,
  Clipboard,
  environment,
  Form,
  Icon,
  Keyboard,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { useAccessDenied, accountKey, reportError, saveBookmark } from "./services/api";
import { webUrl } from "./services/validation";
import { PreferencesList, useCollections, WebAction } from "./components/library";

type Fields = {
  url: string;
  title: string;
  description: string;
  collectionId: string;
  tags: string[];
  newTags: string;
};
type Options = { onSaved?: () => void; collectionId?: string };

async function suggestedLink() {
  if (process.platform === "darwin" && environment.canAccess(BrowserExtension)) {
    const tabs = await BrowserExtension.getTabs().catch(() => []);
    const active = tabs.filter((tab) => tab.active);
    const tab = active.length === 1 ? active[0] : undefined;
    const url = webUrl(tab?.url);
    if (url) return { url, title: tab?.title?.slice(0, 300) ?? "" };
  }
  return { url: webUrl(await Clipboard.readText().catch(() => undefined)), title: "" };
}

function SaveForm({ account, onSaved, collectionId }: Options & { account: string }) {
  const collections = useCollections(account, true);
  const { pop } = useNavigation();
  const busy = useRef(false);
  const edited = useRef({ url: false, title: false });
  const [saving, setSaving] = useState(false);
  const { handleSubmit, itemProps, setValue } = useForm<Fields>({
    initialValues: {
      url: "",
      title: "",
      description: "",
      collectionId: collectionId && collectionId !== "all" ? collectionId : "",
      tags: [],
      newTags: "",
    },
    validation: {
      url: (value) => (!webUrl(value) ? "Enter a complete HTTP or HTTPS URL without credentials." : undefined),
      title: (value) => ((value?.length ?? 0) > 300 ? "Use 300 characters or fewer." : undefined),
      description: (value) => ((value?.length ?? 0) > 5000 ? "Use 5,000 characters or fewer." : undefined),
      newTags: (value) =>
        value && value.split(",").some((tag) => tag.trim().length > 50 || /\p{Cc}/u.test(tag))
          ? "Use up to 50 characters per tag."
          : undefined,
      tags: (value) => (value && value.length > 20 ? "Choose up to 20 tags." : undefined),
    },
    async onSubmit(fields) {
      if (busy.current) return false;
      const { newTags, ...input } = fields;
      const tags = [
        ...new Set([
          ...(input.tags ?? []),
          ...(newTags ?? "")
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        ]),
      ];
      if (tags.length > 20) {
        await showToast({ style: Toast.Style.Failure, title: "Choose up to 20 tags" });
        return false;
      }
      busy.current = true;
      setSaving(true);
      try {
        const duplicate = await saveBookmark(account, {
          ...input,
          tags,
          collectionId: fields.collectionId || undefined,
        });
        await showToast({ style: Toast.Style.Success, title: duplicate ? "Bookmark Already Saved" : "Bookmark Saved" });
        if (onSaved) {
          onSaved();
          pop();
        } else await popToRoot();
      } catch (error) {
        await reportError(error);
        return false;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
  });
  // One lookup per form. A late tab/clipboard response must never replace an edit.
  const applySuggestion = useRef(setValue);
  useEffect(() => {
    let active = true;
    void suggestedLink()
      .then((link) => {
        if (!active || !link.url || edited.current.url) return;
        applySuggestion.current("url", link.url);
        if (!edited.current.title) applySuggestion.current("title", link.title);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  if (useAccessDenied(account)) return <PreferencesList />;
  return (
    <Form
      isLoading={saving || collections.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Bookmark" icon={Icon.Bookmark} onSubmit={handleSubmit} />
          <WebAction />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.url}
        title="URL"
        placeholder="https://example.com"
        onChange={(value) => {
          edited.current.url = true;
          itemProps.url.onChange?.(value);
        }}
      />
      <Form.TextField
        {...itemProps.title}
        title="Title"
        placeholder="Optional"
        onChange={(value) => {
          edited.current.title = true;
          itemProps.title.onChange?.(value);
        }}
      />
      <Form.TextArea {...itemProps.description} title="Description" placeholder="Optional" />
      <Form.Separator />
      <Form.Dropdown {...itemProps.collectionId} title="Collection">
        <Form.Dropdown.Item value="" title="No Collection" />
        {collections.data?.collections.map((c) => (
          <Form.Dropdown.Item key={c.id} value={c.id} title={c.name} icon={Icon.Folder} />
        ))}
      </Form.Dropdown>
      {!!collections.data?.tags.length && (
        <Form.TagPicker {...itemProps.tags} title="Tags" placeholder="Select existing tags">
          {collections.data.tags.map((tag) => (
            <Form.TagPicker.Item key={tag} value={tag} title={tag} icon={Icon.Tag} />
          ))}
        </Form.TagPicker>
      )}
      <Form.TextField {...itemProps.newTags} title="New Tags" placeholder="Separate tags with commas" />
    </Form>
  );
}
export function QuickSaveAction(props: Options) {
  return (
    <Action.Push
      title="Quick Save Bookmark"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<SaveBookmark {...props} />}
    />
  );
}
export default function SaveBookmark({ onSaved, collectionId }: Options) {
  const account = accountKey();
  return account ? (
    <SaveForm key={account} account={account} onSaved={onSaved} collectionId={collectionId} />
  ) : (
    <PreferencesList />
  );
}
