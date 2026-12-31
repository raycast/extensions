import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { containerPath, containersById, loadContainers, loadTags, openContainers } from "../data";

export type NoteValues = {
  title: string;
  body: string;
  parentId: string;
  tags: string[];
};

type Props = {
  navigationTitle: string;
  submitTitle: string;
  initial?: Partial<NoteValues>;
  /** A note's places are changed in the app; the form only sets the first one. */
  showProject?: boolean;
  onSubmit: (values: NoteValues) => Promise<boolean>;
};

export default function NoteForm({ navigationTitle, submitTitle, initial, showProject = true, onSubmit }: Props) {
  const { data: containers, isLoading: loadingContainers } = useCachedPromise(loadContainers);
  const { data: tags, isLoading: loadingTags } = useCachedPromise(loadTags);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const map = containersById(containers);
  const tagNames = new Set([...(tags ?? []).map((t) => t.name), ...(initial?.tags ?? [])]);

  return (
    <Form
      navigationTitle={navigationTitle}
      isLoading={busy || loadingContainers || loadingTags}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={submitTitle}
            icon={Icon.CheckCircle}
            onSubmit={async (values: NoteValues) => {
              if (!values.title?.trim() && !values.body?.trim()) {
                setError("A note needs a title or some text");
                return false;
              }
              setBusy(true);
              try {
                return await onSubmit({ ...values, title: values.title.trim() });
              } finally {
                setBusy(false);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Optional"
        defaultValue={initial?.title}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.TextArea
        id="body"
        title="Note"
        placeholder="Write in Markdown"
        enableMarkdown
        defaultValue={initial?.body}
        onChange={() => setError(undefined)}
      />
      {showProject ? (
        <Form.Dropdown id="parentId" title="Project" defaultValue={initial?.parentId ?? ""}>
          <Form.Dropdown.Item value="" title="None" icon={Icon.Minus} />
          {openContainers(containers).map((c) => (
            <Form.Dropdown.Item
              key={c.id}
              value={c.id}
              title={containerPath(c.id, map) ?? c.name}
              icon={{ source: c.kind === "area" ? Icon.Box : Icon.Circle, tintColor: c.colorHex ?? undefined }}
            />
          ))}
        </Form.Dropdown>
      ) : null}
      <Form.TagPicker id="tags" title="Tags" defaultValue={initial?.tags ?? []}>
        {[...tagNames].sort().map((name) => (
          <Form.TagPicker.Item key={name} value={name} title={name} icon={Icon.Tag} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
