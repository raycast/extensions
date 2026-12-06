import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { addBook, listBookshelves, type Bookshelf } from "./api/microblog";
import { searchBooks, type SearchResult } from "./api/openlibrary";
import { AddBookForm } from "./components/AddBookForm";
import { ListLoadError } from "./components/ListLoadError";

export default function Command(): React.JSX.Element {
  const [query, setQuery] = useState("");
  const shelvesState = useCachedPromise(listBookshelves, [], {
    failureToastOptions: { title: "Could not load bookshelves" },
  });
  const shelves: Bookshelf[] = shelvesState.data ?? [];
  const shelfLoadError = !shelvesState.isLoading && shelves.length === 0 ? shelvesState.error : undefined;

  const hasSearchQuery = query.trim().length > 1;
  const abortable = useRef<AbortController>(null);
  const {
    data,
    error,
    isLoading: isSearching,
    revalidate: retrySearch,
  } = usePromise((q: string) => searchBooks(q, abortable.current?.signal), [query], {
    abortable,
    execute: hasSearchQuery,
    failureToastOptions: {
      title: "Open Library search failed",
    },
  });
  const isLoading = isSearching || shelvesState.isLoading;
  const results = hasSearchQuery ? (data ?? []) : [];

  function manualAddAction(result?: SearchResult): React.JSX.Element {
    return (
      <Action.Push
        title={result ? "Edit and Add…" : "Add Manually…"}
        icon={result ? Icon.Pencil : Icon.Plus}
        shortcut={result ? Keyboard.Shortcut.Common.Edit : Keyboard.Shortcut.Common.New}
        target={
          <AddBookForm
            shelves={shelves}
            draft={
              result
                ? {
                    title: result.title,
                    author: result.authors.join(", "),
                    isbn: result.isbn,
                    coverUrl: result.coverUrl,
                  }
                : { title: query.trim() }
            }
            onDone={shelvesState.revalidate}
          />
        }
      />
    );
  }

  async function add(result: SearchResult, shelf: Bookshelf): Promise<void> {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Adding to ${shelf.title}…`,
    });
    try {
      await addBook({
        title: result.title,
        author: result.authors.join(", ") || undefined,
        isbn: result.isbn,
        coverUrl: result.coverUrl,
        bookshelfId: shelf.id,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Added “${result.title}”`;
      toast.message = shelf.title;
      shelvesState.revalidate();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: "Add failed" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Open Library by title, author, or ISBN…"
      onSearchTextChange={setQuery}
      throttle
      filtering={false}
    >
      {!isLoading &&
        (hasSearchQuery && error ? (
          <ListLoadError
            title="Open Library search failed"
            error={error}
            onRetry={retrySearch}
            actions={manualAddAction()}
          />
        ) : shelfLoadError ? (
          <ListLoadError title="Could not load bookshelves" error={shelfLoadError} onRetry={shelvesState.revalidate} />
        ) : (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={hasSearchQuery ? "No results" : "Search for a book"}
            description="Results come from Open Library. Pick one and choose a shelf, or press ⌘N to add a book by hand."
            actions={
              <ActionPanel>
                {manualAddAction()}
                <Action title="Reload Bookshelves" icon={Icon.ArrowClockwise} onAction={shelvesState.revalidate} />
              </ActionPanel>
            }
          />
        ))}
      {shelfLoadError && results.length > 0 && (
        <List.Item
          icon={Icon.Warning}
          title="Could not load bookshelves"
          subtitle={shelfLoadError.message}
          actions={
            <ActionPanel>
              <Action title="Retry Loading Bookshelves" icon={Icon.ArrowClockwise} onAction={shelvesState.revalidate} />
            </ActionPanel>
          }
        />
      )}
      {results.map((result) => (
        <List.Item
          key={result.key}
          icon={result.coverUrl ?? Icon.Book}
          title={result.title}
          subtitle={result.authors.join(", ")}
          accessories={[
            ...(result.year ? [{ text: String(result.year), tooltip: "First published" }] : []),
            ...(result.isbn
              ? [{ tag: result.isbn, tooltip: "ISBN" }]
              : [{ tag: { value: "no ISBN", color: "#999999" } }]),
          ]}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {shelves.length > 0 ? (
                  <ActionPanel.Submenu title="Add to Shelf" icon={Icon.Plus}>
                    {shelves.map((shelf) => (
                      <Action
                        key={shelf.id}
                        title={shelf.title}
                        icon={Icon.Bookmark}
                        onAction={() => add(result, shelf)}
                      />
                    ))}
                  </ActionPanel.Submenu>
                ) : (
                  <Action title="Reload Bookshelves" icon={Icon.ArrowClockwise} onAction={shelvesState.revalidate} />
                )}
                {manualAddAction(result)}
                <Action.OpenInBrowser title="Open on Open Library" url={result.url} />
              </ActionPanel.Section>
              <ActionPanel.Section>{manualAddAction()}</ActionPanel.Section>
              <ActionPanel.Section>
                {result.isbn && (
                  <Action.CopyToClipboard
                    title="Copy ISBN"
                    content={result.isbn}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                )}
                <Action.CopyToClipboard title="Copy Title" content={result.title} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
