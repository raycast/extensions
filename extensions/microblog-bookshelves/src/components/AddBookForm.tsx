import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { addBook, type Bookshelf } from "../api/microblog";
import { coverUrlFor, looksLikeIsbn, normalizeIsbn } from "../api/openlibrary";

export interface BookDraft {
  title?: string;
  author?: string;
  isbn?: string;
  coverUrl?: string;
}

interface Props {
  shelves: Bookshelf[];
  defaultShelfId?: number;
  draft?: BookDraft;
  onDone: () => void;
}

type AddBookValues = {
  title: string;
  author: string;
  isbn: string;
  coverUrl: string;
  shelfId: string;
};

export function AddBookForm({ shelves, defaultShelfId, draft, onDone }: Props): React.JSX.Element {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<AddBookValues>({
    initialValues: {
      title: draft?.title ?? "",
      author: draft?.author ?? "",
      isbn: draft?.isbn ?? "",
      coverUrl: draft?.coverUrl ?? "",
      shelfId: String(defaultShelfId ?? shelves[0]?.id ?? ""),
    },
    onSubmit: submit,
    validation: {
      title: (title) => (title?.trim() ? undefined : "Title is required"),
      isbn: (isbn) =>
        isbn?.trim() && !looksLikeIsbn(isbn) ? "Enter a 10 or 13 digit ISBN, or leave blank" : undefined,
      shelfId: FormValidation.Required,
    },
  });

  async function submit({ title, author, isbn, coverUrl, shelfId }: AddBookValues): Promise<void> {
    const shelf = shelves.find((s) => String(s.id) === shelfId);
    const cleanIsbn = isbn.trim() ? normalizeIsbn(isbn) : undefined;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Adding to ${shelf?.title ?? "shelf"}…`,
    });
    try {
      await addBook({
        title: title.trim(),
        author: author.trim() || undefined,
        isbn: cleanIsbn,
        coverUrl: coverUrl.trim() || coverUrlFor(cleanIsbn, "L"),
        bookshelfId: Number(shelfId),
      });
      toast.style = Toast.Style.Success;
      toast.title = `Added “${title.trim()}”`;
      toast.message = shelf?.title;
      onDone();
      pop();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: "Add failed" });
    }
  }

  return (
    <Form
      navigationTitle="Add Book"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Book" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Title" placeholder="Project Hail Mary" autoFocus />
      <Form.TextField {...itemProps.author} title="Author" placeholder="Andy Weir" />
      <Form.TextField {...itemProps.isbn} title="ISBN" placeholder="9780593395561 (optional, used to find the cover)" />
      <Form.TextField
        {...itemProps.coverUrl}
        title="Cover URL"
        placeholder="Optional. Defaults to the Open Library cover for the ISBN"
      />
      <Form.Dropdown {...itemProps.shelfId} title="Bookshelf">
        {shelves.map((shelf) => (
          <Form.Dropdown.Item key={shelf.id} value={String(shelf.id)} title={shelf.title} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
