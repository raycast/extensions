import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { setCover, type Book } from "../api/microblog";
import { coverUrlFor } from "../api/openlibrary";

interface Props {
  shelfId: number;
  book: Book;
  onDone: () => void;
}

export function CoverForm({ shelfId, book, onDone }: Props): React.JSX.Element {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ coverUrl: string }>({
    initialValues: { coverUrl: book.image ?? coverUrlFor(book.isbn, "L") ?? "" },
    onSubmit: submit,
    validation: {
      coverUrl: (url) => (/^https?:\/\//.test(url?.trim() ?? "") ? undefined : "Enter an HTTP or HTTPS URL"),
    },
  });

  async function submit({ coverUrl }: { coverUrl: string }): Promise<void> {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating cover…" });
    try {
      await setCover(shelfId, book.id, coverUrl.trim());
      toast.style = Toast.Style.Success;
      toast.title = "Cover updated";
      onDone();
      pop();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: "Cover update failed" });
    }
  }

  return (
    <Form
      navigationTitle={`Cover for “${book.title}”`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Set Cover" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Changes the cover on your copy only. Open Library covers are prefilled when an ISBN is known." />
      <Form.TextField {...itemProps.coverUrl} title="Cover URL" placeholder="https://example.com/cover.jpg" autoFocus />
    </Form>
  );
}
