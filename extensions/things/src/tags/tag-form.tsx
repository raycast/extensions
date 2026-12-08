import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from '@raycast/api';
import { showFailureToast, useForm } from '@raycast/utils';
import { createTag, updateTag } from './api';
import { descendantIds, pathOf, sortRows, withAncestors, type Tag } from './model';

type Values = { name: string; parentId: string };

export function TagForm({
  tags,
  tag,
  parentId,
  popOnSave,
  isLoading,
  onSaved,
}: {
  tags: Tag[];
  tag?: Tag;
  parentId?: string;
  popOnSave?: boolean;
  isLoading?: boolean;
  onSaved: (name: string) => void;
}) {
  const { pop } = useNavigation();
  const excluded = tag ? new Set([tag.id, ...descendantIds(tags, tag.id)]) : new Set<string>();
  const parents = sortRows(withAncestors(tags), 'path').filter((t) => !excluded.has(t.id));

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { name: tag?.name ?? '', parentId: tag?.parentId ?? parentId ?? '' },
    validation: {
      name: (value) => {
        const name = value?.trim() ?? '';
        if (!name) return 'Name is required';
        // Items store tags as a comma-separated string, so a comma would split the tag in two.
        if (name.includes(',')) return "Commas aren't allowed";
        const clash = tags.find((t) => t.id !== tag?.id && t.name.toLowerCase() === name.toLowerCase());
        if (clash) return `"${clash.name}" already exists`;
      },
    },
    async onSubmit({ name, parentId }) {
      const toast = await showToast({ style: Toast.Style.Animated, title: tag ? 'Saving tag' : 'Creating tag' });
      try {
        if (tag) await updateTag(tag.id, name.trim(), parentId || null);
        else await createTag(name.trim(), parentId || null);
        toast.style = Toast.Style.Success;
        toast.title = tag ? 'Tag saved' : 'Tag created';
        onSaved(name.trim());
        if (tag || popOnSave) pop(); // The standalone Create command stays open for another tag.
      } catch (error) {
        await showFailureToast(error, { title: tag ? "Couldn't save tag" : "Couldn't create tag" });
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={tag ? `Edit ${tag.name}` : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={tag ? 'Save Tag' : 'Create Tag'} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Tag name" {...itemProps.name} />
      <Form.Dropdown title="Parent" {...itemProps.parentId}>
        <Form.Dropdown.Item value="" title="None (top level)" />
        {parents.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={pathOf(p).join(' > ')} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
