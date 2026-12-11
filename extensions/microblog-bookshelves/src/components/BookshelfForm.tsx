import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { createBookshelf, renameBookshelf, type Bookshelf } from "../api/microblog";

interface Props {
  shelf?: Bookshelf;
  onDone: () => void;
}

export function BookshelfForm({ shelf, onDone }: Props): React.JSX.Element {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    initialValues: { name: shelf?.title ?? "" },
    onSubmit: submit,
    validation: {
      name: (name) => (name?.trim() ? undefined : "Name is required"),
    },
  });

  async function submit({ name }: { name: string }): Promise<void> {
    const trimmed = name.trim();
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: shelf ? "Renaming…" : "Creating…",
    });
    try {
      if (shelf) {
        await renameBookshelf(shelf.id, trimmed);
      } else {
        await createBookshelf(trimmed);
      }
      toast.style = Toast.Style.Success;
      toast.title = shelf ? "Bookshelf renamed" : "Bookshelf created";
      onDone();
      pop();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: shelf ? "Rename failed" : "Create failed" });
    }
  }

  return (
    <Form
      navigationTitle={shelf ? `Rename “${shelf.title}”` : "New Bookshelf"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={shelf ? "Rename Bookshelf" : "Create Bookshelf"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.name} title="Name" placeholder="e.g. Want to read" autoFocus />
    </Form>
  );
}
